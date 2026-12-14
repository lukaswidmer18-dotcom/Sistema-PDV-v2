import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { missingRequiredCore } from "../src/form-fields-domain";
import { coreFields, type FormField, type FormKind } from "../src/form-fields-model";

/**
 * Campos do sistema que a Empresa pode ajustar: Observação, Concorrente e Preço do concorrente podem ser desativados ou virar
 * obrigatórios. Produto, Data de validade, Quantidade e Preço observado seguem fixos (cadeado).
 */
let h: AppHarness;
let admin: TestUser;
let promoter: TestUser;
const uuid = () => crypto.randomUUID();

const fieldsOf = (kind: FormKind, patch: Record<string, Partial<FormField>> = {}) =>
  coreFields[kind].map((field) => ({ ...field, ...(patch[field.key] ?? {}) }));
const saveFields = (kind: FormKind, fields: unknown[]) => h.request(`/api/form-fields/${kind}`, { method: "PUT", token: admin.token, body: { fields } });
const readConfig = async (kind: FormKind) => (await h.request("/api/form-fields/config", { token: admin.token })).json.forms[kind] as FormField[];
const record = (kind: FormKind, body: Record<string, unknown>) =>
  h.request("/api/visits/v1/form-records", { method: "POST", token: promoter.token, body: { clientId: uuid(), kind, productId: "a", ...body } });

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ role: "admin" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Campos" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Um','1','r1');
    INSERT INTO products(id,company_id,name,sku) VALUES ('a','c1','Prod A','A');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('a','p1')`);
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone)
    VALUES ('v1','c1',?,'p1','IN_PROGRESS','2026-12-14 12:00:00','2026-12-14','America/Sao_Paulo')`).run(promoter.id);
});

describe("regra pura: campo do sistema obrigatório precisa vir preenchido", () => {
  const field = (key: string, patch: Partial<FormField> = {}): FormField => ({ key, label: key, answerType: "text", required: false, active: true, locked: true, adjustable: true, ...patch });

  it("só cobra campo ajustável, ativo e obrigatório", () => {
    const fields = [field("observation", { required: true, label: "Observação" }), field("competitor_name"), field("competitor_price", { required: true, active: false }), field("product_id", { adjustable: false, required: true })];
    expect(missingRequiredCore(fields, {})).toEqual(["Preencha Observação"]);
    expect(missingRequiredCore(fields, { observation: "   " })).toEqual(["Preencha Observação"]);
    expect(missingRequiredCore(fields, { observation: "ok" })).toEqual([]);
  });
});

describe("configuração dos campos", () => {
  it("marca como ajustáveis só Observação, Concorrente e Preço do concorrente", async () => {
    for (const kind of ["validity", "stockout", "price"] as FormKind[]) {
      const adjustable = (await readConfig(kind)).filter((item) => item.adjustable).map((item) => item.key);
      expect(adjustable).toEqual(coreFields[kind].filter((item) => item.adjustable).map((item) => item.key));
    }
    expect((await readConfig("stockout")).find((item) => item.key === "observation")?.adjustable).toBe(true);
    expect((await readConfig("price")).find((item) => item.key === "product_id")?.adjustable).toBeFalsy();
  });

  it("o Admin desativa Concorrente e torna o Preço do concorrente obrigatório, e fica salvo", async () => {
    const saved = await saveFields("price", fieldsOf("price", { competitor_name: { active: false }, competitor_price: { required: true } }));
    expect(saved.status).toBe(200);
    const config = await readConfig("price");
    expect(config.find((item) => item.key === "competitor_name")).toMatchObject({ active: false, locked: true, adjustable: true });
    expect(config.find((item) => item.key === "competitor_price")).toMatchObject({ required: true, active: true, adjustable: true });
  });

  it("campos fixos continuam recusando mudança de obrigatoriedade ou estado", async () => {
    expect((await saveFields("price", fieldsOf("price", { observed_price: { required: false } }))).status).toBe(400);
    expect((await saveFields("price", fieldsOf("price", { product_id: { active: false } }))).status).toBe(400);
    expect((await saveFields("validity", fieldsOf("validity", { expiration_date: { required: false } }))).status).toBe(400);
    expect((await saveFields("validity", fieldsOf("validity", { quantity: { active: false } }))).status).toBe(400);
  });

  it("nenhum campo do sistema muda de tipo, nem os ajustáveis", async () => {
    const response = await saveFields("stockout", fieldsOf("stockout", { observation: { answerType: "number" } }));
    expect(response.status).toBe(400);
  });

  it("só o Admin salva", async () => {
    const response = await h.request("/api/form-fields/stockout", { method: "PUT", token: promoter.token, body: { fields: fieldsOf("stockout") } });
    expect(response.status).toBe(403);
  });
});

describe("registro do Promotor respeita o campo obrigatório", () => {
  it("Observação obrigatória: sem ela o servidor recusa, com ela aceita", async () => {
    await saveFields("stockout", fieldsOf("stockout", { observation: { required: true } }));
    const refused = await record("stockout", {});
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("form_fields_changed");
    expect(refused.json.error).toContain("Preencha Observação");
    expect((await record("stockout", { observation: "Gôndola vazia" })).status).toBe(201);
  });

  it("Concorrente obrigatório na Pesquisa de Preço", async () => {
    await saveFields("price", fieldsOf("price", { competitor_name: { required: true } }));
    expect((await record("price", { observedPrice: 9.9 })).status).toBe(422);
    expect((await record("price", { observedPrice: 9.9, competitorName: "Rival" })).status).toBe(201);
  });

  it("sem mudança de configuração, os campos opcionais seguem opcionais", async () => {
    expect((await record("stockout", {})).status).toBe(201);
    expect((await record("price", { observedPrice: 5 })).status).toBe(201);
  });

  it("campo desativado não é cobrado mesmo marcado como obrigatório", async () => {
    await saveFields("stockout", fieldsOf("stockout", { observation: { required: true, active: false } }));
    expect((await record("stockout", {})).status).toBe(201);
  });
});
