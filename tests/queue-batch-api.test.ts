import { beforeEach, describe, expect, it } from "vitest";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1'),('prod-2','c1','Iogurte','Marca','SKU2'),('prod-x','c1','Sem vínculo','Marca','SKU3');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}'),('prod-2','${world.pdvId}');
  `);
});

const uuid = () => crypto.randomUUID();
type Sent = { id: string; kind: string; visitId: string; payload: Record<string, unknown> };
const record = (visitId: string, kind: string, payload: Record<string, unknown>, id = uuid()): Sent => ({ id, kind, visitId, payload });
const stamp = (entry: Sent) => ({ formatVersion: 1, rawAt: "2026-12-20T12:00:00.000Z", correctedAt: "2026-12-20T12:00:01.000Z", ...entry });
const send = (user: string | null, records: Sent[]) => world.request(user, "POST", "/queue/batch", { records: records.map(stamp) });
type Results = { results: Array<{ id: string; outcome: string; code?: string; message?: string; details?: string[] }> };
const run = async (records: Sent[], user = "p1") => { const response = await send(user, records); expect(response.status).toBe(200); return (await world.json<Results>(response)).results; };

const validity = (productId = "prod-1", extra: Record<string, unknown> = {}) => ({ kind: "validity", productId, expirationDate: "2027-01-10", quantity: 3, extras: {}, ...extra });
const count = (sql: string, ...args: string[]) => (world.sqlite.prepare(sql).get(...args) as { n: number }).n;

describe("POST /queue/batch: quem pode usar e o que é corpo inválido", () => {
  it("exige sessão e perfil de Promotor", async () => {
    expect((await send(null, [])).status).toBe(401);
    expect((await send("a1", [record("v", "finish", {})])).status).toBe(403);
    expect((await send("s1", [record("v", "finish", {})])).status).toBe(403);
  });

  it("recusa o lote inteiro com 400 quando o corpo não é um lote válido", async () => {
    const visit = await world.startVisit("p1");
    for (const body of [{}, { records: [] }, { records: "x" }, { records: [{ id: "nao-uuid", kind: "finish", visitId: visit.id, formatVersion: 1, rawAt: "2026-12-20T12:00:00Z", payload: {} }] }]) {
      expect((await world.request("p1", "POST", "/queue/batch", body)).status).toBe(400);
    }
  });
});

describe("POST /queue/batch: formulários", () => {
  it("aceita o registro com o UUID do aparelho como identificador e, reenviado, devolve duplicado sem duplicar nada", async () => {
    const visit = await world.startVisit("p1");
    const item = record(visit.id, "form-record", validity());
    expect(await run([item])).toEqual([{ id: item.id, outcome: "accepted" }]);
    expect(world.sqlite.prepare("SELECT id,product_id,quantity FROM visit_validities WHERE visit_id=?").all(visit.id)).toEqual([{ id: item.id, product_id: "prod-1", quantity: 3 }]);

    expect(await run([item])).toEqual([{ id: item.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='validity_recorded'", visit.id)).toBe(1);
  });

  it("recusa com código e motivo em português e segue para o registro seguinte do mesmo lote", async () => {
    const visit = await world.startVisit("p1");
    const bad = record(visit.id, "form-record", validity("prod-x"));
    const good = record(visit.id, "form-record", validity("prod-2"));
    const results = await run([bad, good]);
    expect(results[0]).toEqual({ id: bad.id, outcome: "refused", code: "product_not_linked", message: "Produto não vinculado a este PDV" });
    expect(results[1]).toEqual({ id: good.id, outcome: "accepted" });
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(1);
  });

  it("Visita de outro Promotor ou de outra Empresa é recusada como não encontrada, sem tocar nela", async () => {
    const mine = await world.startVisit("p1");
    const results = await run([record(mine.id, "form-record", validity())], "p2");
    expect(results[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
    expect((await run([record(mine.id, "form-record", validity())], "p3"))[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
    expect(count("SELECT COUNT(*) AS n FROM visit_validities")).toBe(0);
  });

  it("o conteúdo não escolhe a Empresa nem o Promotor: o que vale é a sessão", async () => {
    const visit = await world.startVisit("p1");
    const item = record(visit.id, "form-record", { ...validity(), companyId: "c2", promoterId: "p2" });
    expect(await run([item])).toEqual([{ id: item.id, outcome: "accepted" }]);
    expect(world.sqlite.prepare("SELECT company_id FROM visit_validities WHERE id=?").get(item.id)).toEqual({ company_id: "c1" });
  });
});

describe("POST /queue/batch: resposta do Checklist", () => {
  it("aceita a resposta uma vez e devolve duplicado no reenvio", async () => {
    await world.request("a1", "PUT", "/checklist/draft", { items: [{ label: "Preço visível?", required: true, active: true, answerType: "yes_no" }] });
    await world.request("a1", "PATCH", "/checklist/draft/publish", {});
    const visit = await world.startVisit("p1");
    const [itemId] = await world.itemIds(visit.id);
    const item = record(visit.id, "checklist-answer", { itemId, answer: true });
    expect(await run([item])).toEqual([{ id: item.id, outcome: "accepted" }]);
    expect(await run([item])).toEqual([{ id: item.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM visit_checklist_answers WHERE visit_id=?", visit.id)).toBe(1);
  });
});

describe("POST /queue/batch: remoção", () => {
  it("remove o registro pelo UUID do aparelho e, reenviada, a remoção volta como duplicada", async () => {
    const visit = await world.startVisit("p1");
    const added = record(visit.id, "form-record", validity());
    await run([added]);
    const removal = record(visit.id, "remove", { targetId: added.id, targetKind: "form-record" });
    expect(await run([removal])).toEqual([{ id: removal.id, outcome: "accepted" }]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(0);
    expect(await run([removal])).toEqual([{ id: removal.id, outcome: "duplicate" }]);
  });

  it("na ordem do lote: formulário e remoção juntos deixam a Visita sem o registro", async () => {
    const visit = await world.startVisit("p1");
    const added = record(visit.id, "form-record", validity());
    const removal = record(visit.id, "remove", { targetId: added.id, targetKind: "form-record" });
    expect((await run([added, removal])).map((entry) => entry.outcome)).toEqual(["accepted", "accepted"]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(0);
  });
});

describe("POST /queue/batch: encerramento", () => {
  it("encerra a Visita e, no mesmo lote, o registro que vem depois é recusado porque a Visita já fechou", async () => {
    const visit = await world.startVisit("p1");
    const closing = record(visit.id, "finish", { boxesGenerated: 2, noProductsFound: true });
    const late = record(visit.id, "form-record", validity());
    const results = await run([closing, late]);
    expect(results[0]).toEqual({ id: closing.id, outcome: "accepted" });
    expect(results[1]).toMatchObject({ id: late.id, outcome: "refused", code: "visit_closed" });
    expect(world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "COMPLETED" });
  });

  it("recusa de encerramento traz o que falta, em português", async () => {
    const visit = await world.startVisit("p1");
    const closing = record(visit.id, "finish", { boxesGenerated: 2, noProductsFound: false });
    const [result] = await run([closing]);
    expect(result).toMatchObject({ outcome: "refused" });
    expect(result?.message).toMatch(/Validade|produtos/i);
  });

  it("encerramento incompleto fecha a Visita com o motivo", async () => {
    const visit = await world.startVisit("p1");
    const closing = record(visit.id, "incomplete", { reason: "Loja fechada" });
    expect(await run([closing])).toEqual([{ id: closing.id, outcome: "accepted" }]);
    expect(world.sqlite.prepare("SELECT status,incomplete_reason FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "INCOMPLETE", incomplete_reason: "Loja fechada" });
  });
});

describe("POST /queue/batch: reenviar o encerramento não vira recusa", () => {
  it("o mesmo encerramento completo, reenviado, volta como duplicado e guarda quem fechou a Visita", async () => {
    const visit = await world.startVisit("p1");
    const closing = record(visit.id, "finish", { boxesGenerated: 2, noProductsFound: true });
    expect(await run([closing])).toEqual([{ id: closing.id, outcome: "accepted" }]);
    expect(await run([closing])).toEqual([{ id: closing.id, outcome: "duplicate" }]);
    expect(world.sqlite.prepare("SELECT status,closing_record_id FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "COMPLETED", closing_record_id: closing.id });
  });

  it("o mesmo encerramento incompleto, reenviado, volta como duplicado", async () => {
    const visit = await world.startVisit("p1");
    const closing = record(visit.id, "incomplete", { reason: "Loja fechada" });
    expect(await run([closing])).toEqual([{ id: closing.id, outcome: "accepted" }]);
    expect(await run([closing])).toEqual([{ id: closing.id, outcome: "duplicate" }]);
  });

  it("outro registro tentando encerrar uma Visita que já fechou é recusado como Visita encerrada", async () => {
    const visit = await world.startVisit("p1");
    const first = record(visit.id, "finish", { boxesGenerated: 2, noProductsFound: true });
    const second = record(visit.id, "incomplete", { reason: "Loja fechada" });
    await run([first]);
    expect((await run([second]))[0]).toMatchObject({ id: second.id, outcome: "refused", code: "visit_closed" });
    expect(world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "COMPLETED" });
  });

  it("o reenvio só vale para o dono: outro Promotor com o mesmo UUID não descobre nem herda o encerramento", async () => {
    const visit = await world.startVisit("p1");
    const closing = record(visit.id, "finish", { boxesGenerated: 2, noProductsFound: true });
    await run([closing]);
    expect((await run([closing], "p2"))[0]).toMatchObject({ outcome: "refused" });
  });

  it("o encerramento direto pela rota atual continua igual e não grava quem fechou", async () => {
    const visit = await world.startVisit("p1");
    expect((await world.request("p1", "PATCH", `/visits/${visit.id}/finish`, { boxesGenerated: 1, noProductsFound: true })).status).toBe(200);
    expect(world.sqlite.prepare("SELECT closing_record_id FROM visits WHERE id=?").get(visit.id)).toEqual({ closing_record_id: null });
    const again = await world.request("p1", "PATCH", `/visits/${visit.id}/finish`, { boxesGenerated: 1, noProductsFound: true });
    expect(again.status).toBe(404);
  });
});

type Refusal = { id: string; promoterId: string; promoterName: string; visitId: string; kind: string; code: string; reason: string; details: string[]; record: { payload: Record<string, unknown> }; receivedAt: string; rawAt: string; correctedAt: string | null };
type RefusalList = { items: Refusal[]; page: number; hasMore: boolean };
const listRefusals = async (user: string, query = "") => world.request(user, "GET", `/queue/refusals${query}`);

describe("recusas guardadas para o Admin", () => {
  it("guarda a cópia do registro recusado, com o motivo, o Promotor e a Visita", async () => {
    const visit = await world.startVisit("p1");
    const bad = record(visit.id, "form-record", validity("prod-x"));
    await run([bad]);
    const row = world.sqlite.prepare("SELECT company_id,promoter_id,visit_id,kind,code,reason,format_version,raw_at,corrected_at,record_json FROM queue_refusals WHERE id=?").get(bad.id) as Record<string, unknown>;
    expect(row).toMatchObject({ company_id: "c1", promoter_id: "p1", visit_id: visit.id, kind: "form-record", code: "product_not_linked", reason: "Produto não vinculado a este PDV", format_version: 1, raw_at: "2026-12-20T12:00:00.000Z", corrected_at: "2026-12-20T12:00:01.000Z" });
    expect(JSON.parse(String(row.record_json))).toMatchObject({ id: bad.id, kind: "form-record", payload: { productId: "prod-x" } });
  });

  it("reenviar o registro recusado devolve a recusa original, sem nova linha e sem tentar de novo", async () => {
    const visit = await world.startVisit("p1");
    const bad = record(visit.id, "form-record", validity("prod-x"));
    const first = await run([bad]);
    world.sqlite.exec(`INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-x','${world.pdvId}')`);
    expect(await run([bad])).toEqual(first);
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals")).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities")).toBe(0);
  });

  it("uma recusa guardada não impede os registros seguintes do lote nem para a fila", async () => {
    const visit = await world.startVisit("p1");
    const bad = record(visit.id, "form-record", validity("prod-x"));
    await run([bad]);
    const good = record(visit.id, "form-record", validity("prod-1"));
    expect((await run([bad, good])).map((entry) => entry.outcome)).toEqual(["refused", "accepted"]);
  });

  it("não guarda o que foi aceito nem o que já estava recebido", async () => {
    const visit = await world.startVisit("p1");
    const item = record(visit.id, "form-record", validity());
    await run([item]);
    await run([item]);
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals")).toBe(0);
  });

  it("o Admin lista as recusas da própria Empresa com motivo e registro; a outra Empresa não vê nada", async () => {
    const visit = await world.startVisit("p1");
    const bad = record(visit.id, "form-record", validity("prod-x"));
    await run([bad]);
    await run([record(visit.id, "form-record", validity())], "p3");
    const own = await world.json<RefusalList>(await listRefusals("a1"));
    expect(own.items).toHaveLength(1);
    expect(own.items[0]).toMatchObject({ id: bad.id, promoterId: "p1", promoterName: "Promotor Um", visitId: visit.id, kind: "form-record", code: "product_not_linked", reason: "Produto não vinculado a este PDV", details: [], correctedAt: "2026-12-20T12:00:01.000Z" });
    expect(own.items[0]?.record.payload).toMatchObject({ productId: "prod-x" });
    expect(own).toMatchObject({ page: 1, hasMore: false });

    const other = await world.json<RefusalList>(await listRefusals("a2"));
    expect(other.items.map((item) => item.promoterId)).toEqual(["p3"]);
    expect(JSON.stringify(other)).not.toContain(bad.id);
  });

  it("só Admin lista: Promotor, Supervisor e Diretoria recebem 403 e quem não entrou recebe 401", async () => {
    expect((await listRefusals("a1")).status).toBe(200);
    for (const user of ["p1", "s1", "d1"]) expect((await listRefusals(user)).status).toBe(403);
    expect((await world.request(null, "GET", "/queue/refusals")).status).toBe(401);
  });

  it("lista de 50 em 50, da mais recente para a mais antiga, e recusa página inválida", async () => {
    const insert = world.sqlite.prepare("INSERT INTO queue_refusals(id,company_id,promoter_id,visit_id,kind,code,reason,record_json,format_version,raw_at,received_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    for (let index = 0; index < 51; index += 1) {
      insert.run(`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, "c1", "p1", "v", "finish", "invalid_record", "x", "{}", 1, "2026-12-20T12:00:00.000Z", `2026-12-20 12:${String(index).padStart(2, "0")}:00`);
    }
    const first = await world.json<RefusalList>(await listRefusals("a1"));
    expect(first.items).toHaveLength(50);
    expect(first.hasMore).toBe(true);
    expect(first.items[0]?.receivedAt >= first.items[49]!.receivedAt).toBe(true);
    const second = await world.json<RefusalList>(await listRefusals("a1", "?page=2"));
    expect(second).toMatchObject({ page: 2, hasMore: false });
    expect(second.items).toHaveLength(1);
    for (const query of ["?page=0", "?page=x", "?page=-1"]) expect((await listRefusals("a1", query)).status).toBe(400);
  });
});

describe("POST /queue/batch: o que o lote ainda não aceita", () => {
  it("foto é recusada como tipo não aceito, sem derrubar o resto do lote", async () => {
    const visit = await world.startVisit("p1");
    const photo = record(visit.id, "photo", { photoKind: "facade" });
    const good = record(visit.id, "form-record", validity());
    const results = await run([photo, good]);
    expect(results[0]).toMatchObject({ outcome: "refused", code: "unsupported_record" });
    expect(results[1]).toEqual({ id: good.id, outcome: "accepted" });
  });
});
