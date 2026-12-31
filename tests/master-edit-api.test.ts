import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness } from "./app-harness";

let h: AppHarness;
let master: string;
beforeEach(() => {
  h = createAppHarness();
  master = h.addMasterSession();
  h.control.sqlite.exec("UPDATE customers SET contact_name='Ana Souza',contact_email='ana@exemplo.com' WHERE id='cu-c1'");
});

const patchCustomer = (body: unknown) => h.request("/api/master/customers/cu-c1", { method: "PATCH", masterToken: master, body });
const patchCompany = (body: unknown) => h.request("/api/master/companies/c1", { method: "PATCH", masterToken: master, body });
const customer = () => h.control.sqlite.prepare("SELECT name,contact_name,contact_email,phone,plan_name,billing_status,billing_notes,next_billing_at,status FROM customers WHERE id='cu-c1'").get() as Record<string, unknown>;
const mirrorName = () => (h.company.sqlite.prepare("SELECT name FROM companies WHERE id='c1'").get() as { name: string }).name;

describe("Master: corrigir o cadastro do Cliente", () => {
  it.each([
    [{ planName: "Pro" }, { plan_name: "Pro" }],
    [{ nextBillingAt: "2027-01-10", billingNotes: "boleto" }, { next_billing_at: "2027-01-10", billing_notes: "boleto" }],
    [{ billingStatus: "paid" }, { billing_status: "paid" }],
    [{ status: "suspended" }, { status: "suspended" }],
    [{ name: "Cliente Certo" }, { name: "Cliente Certo" }],
  ])("grava %o sem exigir o e-mail junto", async (body, expected) => {
    expect((await patchCustomer(body)).status).toBe(200);
    expect(customer()).toMatchObject({ contact_email: "ana@exemplo.com", ...expected });
  });

  it("corrige nome, contato, e-mail e telefone", async () => {
    expect((await patchCustomer({ name: "Novo", contactName: "  Rafael   Lima ", contactEmail: "Rafael@Exemplo.com", phone: "45 99999-0000" })).status).toBe(200);
    expect(customer()).toMatchObject({ name: "Novo", contact_name: "Rafael Lima", contact_email: "rafael@exemplo.com", phone: "45 99999-0000" });
  });

  it.each([
    [{ contactEmail: "sem-arroba" }, /e-mail/i],
    [{ contactEmail: "" }, /e-mail/i],
    [{ name: "   " }, /nome do Cliente/i],
    [{ contactName: "x" }, /nome do contato/i],
  ])("recusa %o e não grava nada", async (body, message) => {
    const before = customer();
    const result = await patchCustomer(body);
    expect(result.status).toBe(400);
    expect(result.json.error).toMatch(message);
    expect(customer()).toEqual(before);
  });
});

describe("Master: corrigir o nome da Empresa", () => {
  it("muda na Central e no banco da Empresa", async () => {
    expect((await patchCompany({ name: "Nome Certo" })).status).toBe(200);
    expect(h.control.sqlite.prepare("SELECT name FROM companies WHERE id='c1'").get()).toEqual({ name: "Nome Certo" });
    expect(mirrorName()).toBe("Nome Certo");
  });

  it("não muda na Central quando o banco da Empresa falha", async () => {
    h.company.sqlite.exec("CREATE TRIGGER trava BEFORE UPDATE ON companies BEGIN SELECT RAISE(ABORT,'falha de teste'); END");
    expect((await patchCompany({ name: "Nome Certo" })).status).toBe(409);
    expect(h.control.sqlite.prepare("SELECT name FROM companies WHERE id='c1'").get()).toEqual({ name: "Empresa Teste" });
  });

  it("aceita renomear Empresa que ainda não tem banco publicado", async () => {
    delete h.env[h.binding];
    expect((await patchCompany({ name: "Nome Certo" })).status).toBe(200);
  });
});
