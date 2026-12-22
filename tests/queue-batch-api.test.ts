import { beforeEach, describe, expect, it } from "vitest";
import { REFUSAL_FULL_COPIES_PER_DAY } from "../src/queue-refusals";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";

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
/** Só a Visita com a foto da fachada encerra, com ou sem checklist. */
const withFacade = async (visitId: string) => { expect((await world.upload("p1", visitId, { kind: "facade" })).ok).toBe(true); };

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
    await withFacade(visit.id);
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
    await withFacade(visit.id);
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
    await withFacade(visit.id);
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
    await withFacade(visit.id);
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

  it("não guarda localização: a cópia da recusa não passa pela conferência de consentimento da rota, então as coordenadas ficam de fora", async () => {
    const visit = await world.startVisit("p1");
    const closing = record(visit.id, "finish", { boxesGenerated: 2, noProductsFound: false, latitude: -23.5505, longitude: -46.6333, accuracy: 12, observation: "Loja cheia" });
    expect((await run([closing]))[0]).toMatchObject({ outcome: "refused" });
    const row = world.sqlite.prepare("SELECT record_json FROM queue_refusals WHERE id=?").get(closing.id) as { record_json: string };
    expect(row.record_json).not.toMatch(/latitude|longitude|accuracy|23\.5505|46\.6333/);
    expect(JSON.parse(row.record_json).payload).toEqual({ boxesGenerated: 2, noProductsFound: false, observation: "Loja cheia" });
    expect(JSON.stringify(await world.json<RefusalList>(await listRefusals("a1")))).not.toMatch(/latitude|longitude|23\.5505/);
  });

  it("o mesmo UUID recusado por dois Promotores da Empresa guarda uma cópia para cada um", async () => {
    const visit = await world.startVisit("p1");
    const shared = record(visit.id, "form-record", validity("prod-x"));
    expect((await run([shared], "p1"))[0]).toMatchObject({ outcome: "refused" });
    expect((await run([shared], "p2"))[0]).toMatchObject({ outcome: "refused" });
    expect(world.sqlite.prepare("SELECT promoter_id FROM queue_refusals WHERE id=? ORDER BY promoter_id").all(shared.id)).toEqual([{ promoter_id: "p1" }, { promoter_id: "p2" }]);
  });

  it("passada a cota diária de cópias completas, o Promotor continua tendo cópia, mas sem o conteúdo: um aparelho não enche o banco da Empresa", async () => {
    const insert = world.sqlite.prepare("INSERT INTO queue_refusals(id,company_id,promoter_id,visit_id,kind,code,reason,record_json,format_version,raw_at) VALUES (?,?,?,?,?,?,?,?,?,?)");
    for (let index = 0; index < REFUSAL_FULL_COPIES_PER_DAY; index += 1) insert.run(uuid(), "c1", "p1", "v", "finish", "invalid_record", "x", "{}", 1, "2026-12-20T12:00:00.000Z");
    const visit = await world.startVisit("p1");
    const bad = record(visit.id, "form-record", validity("prod-x"));
    expect((await run([bad]))[0]).toMatchObject({ outcome: "refused", code: "product_not_linked" });
    const stored = JSON.parse((world.sqlite.prepare("SELECT record_json FROM queue_refusals WHERE id=?").get(bad.id) as { record_json: string }).record_json);
    expect(stored).toMatchObject({ id: bad.id, kind: "form-record", visitId: visit.id, payload: {}, payloadOmitted: true });
    const other = record(visit.id, "form-record", validity("prod-x"));
    await run([other], "p2");
    expect(JSON.parse((world.sqlite.prepare("SELECT record_json FROM queue_refusals WHERE id=?").get(other.id) as { record_json: string }).record_json)).toMatchObject({ payload: { productId: "prod-x" } });
  });

  it("recusa que não pôde ser guardada vira 'tente depois' e para a fila ali: o registro seguinte não é processado antes dela", async () => {
    const visit = await world.startVisit("p1");
    world.sqlite.exec("CREATE TRIGGER queue_refusals_full BEFORE INSERT ON queue_refusals BEGIN SELECT RAISE(ABORT, 'banco cheio'); END");
    const bad = record(visit.id, "form-record", validity("prod-x"));
    const next = record(visit.id, "form-record", validity("prod-1"));
    const results = await run([bad, next]);
    expect(results[0]).toMatchObject({ id: bad.id, outcome: "retry_later", code: "refusal_not_saved" });
    expect(results[1]).toMatchObject({ id: next.id, outcome: "retry_later", code: "after_failure" });
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(0);
  });
});

describe("POST /queue/batch: foto em duas etapas", () => {
  const photoPayload = (bytes: Uint8Array, extra: Record<string, unknown> = {}) => ({ photoKind: "facade", checklistItemId: null, sha256: sha256(bytes), byteSize: bytes.length, capturedAtClient: "2026-12-20T11:59:00.000Z", ...extra });
  const stateOf = (id: string) => world.sqlite.prepare("SELECT upload_state FROM visit_photos WHERE client_id=?").get(id) as { upload_state: string } | undefined;

  it("registra a foto com o UUID do registro, sem bytes; reenviado, devolve duplicado sem linha nem evento novo", async () => {
    const visit = await world.startVisit("p1");
    const bytes = makeJpeg(4096, 21);
    const photo = record(visit.id, "photo", photoPayload(bytes));
    expect(await run([photo])).toEqual([{ id: photo.id, outcome: "accepted" }]);
    expect(stateOf(photo.id)).toEqual({ upload_state: "WAITING" });
    expect(await run([photo])).toEqual([{ id: photo.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM visit_photos WHERE visit_id=?", visit.id)).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='photo_recorded'", visit.id)).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals")).toBe(0);
  });

  it("a fachada e a foto do item no mesmo lote, em ordem, e o encerramento a seguir não espera os bytes", async () => {
    const visit = await world.startVisit("p1");
    const facade = record(visit.id, "photo", photoPayload(makeJpeg(4096, 22)));
    const finish = record(visit.id, "finish", { boxesGenerated: 1, noProductsFound: true });
    expect((await run([facade, finish])).map((entry) => entry.outcome)).toEqual(["accepted", "accepted"]);
    expect(stateOf(facade.id)).toEqual({ upload_state: "WAITING" });
    expect(world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "COMPLETED" });
  });

  it("registro repetido depois do encerramento da Visita ainda é duplicado, não recusa", async () => {
    const visit = await world.startVisit("p1");
    const facade = record(visit.id, "photo", photoPayload(makeJpeg(4096, 23)));
    await run([facade, record(visit.id, "finish", { boxesGenerated: 1, noProductsFound: true })]);
    expect(await run([facade])).toEqual([{ id: facade.id, outcome: "duplicate" }]);
  });

  it("recusa com código e motivo em português, guarda a cópia sem bytes e os registros seguintes seguem", async () => {
    await world.publishChecklist([{ label: "Exposição", required: false, minPhotos: 0, maxPhotos: 1 }]);
    const visit = await world.startVisit("p1");
    // Foto de item de outro checklist: recusa de regra de negócio (a foto de item antes da fachada, vinda da fila, é aceita e marcada: fila-offline/06).
    const early = record(visit.id, "photo", photoPayload(makeJpeg(4096, 24), { photoKind: "checklist", checklistItemId: crypto.randomUUID() }));
    const good = record(visit.id, "form-record", validity());
    const results = await run([early, good]);
    expect(results[0]).toMatchObject({ id: early.id, outcome: "refused", code: "item_not_found" });
    expect(results[0]?.message).toMatch(/checklist/i);
    expect(results[1]).toEqual({ id: good.id, outcome: "accepted" });
    const copy = world.sqlite.prepare("SELECT kind,record_json FROM queue_refusals WHERE id=?").get(early.id) as { kind: string; record_json: string };
    expect(copy.kind).toBe("photo");
    expect(JSON.parse(copy.record_json).payload).toMatchObject({ photoKind: "checklist", byteSize: 4096 });
    expect(await run([early])).toEqual([results[0]]);
  });

  it("remove a foto registrada pelo UUID do aparelho; repetir ou remover o que não existe é duplicado", async () => {
    const visit = await world.startVisit("p1");
    const photo = record(visit.id, "photo", photoPayload(makeJpeg(4096, 25)));
    await run([photo]);
    const removal = record(visit.id, "remove", { targetId: photo.id, targetKind: "photo" });
    expect(await run([removal])).toEqual([{ id: removal.id, outcome: "accepted" }]);
    expect(stateOf(photo.id)).toEqual({ upload_state: "REJECTED" });
    const again = record(visit.id, "remove", { targetId: photo.id, targetKind: "photo" });
    expect(await run([again])).toEqual([{ id: again.id, outcome: "duplicate" }]);
    const unknown = record(visit.id, "remove", { targetId: uuid(), targetKind: "photo" });
    expect(await run([unknown])).toEqual([{ id: unknown.id, outcome: "duplicate" }]);
  });

  it("a Empresa e o Promotor vêm da sessão: foto de outra Visita ou de outra Empresa é recusada e nada é gravado", async () => {
    const mine = await world.startVisit("p1");
    const photo = record(mine.id, "photo", photoPayload(makeJpeg(4096, 26)));
    expect((await run([photo], "p2"))[0]).toMatchObject({ outcome: "refused", code: "visit_not_found" });
    expect((await run([photo], "p3"))[0]).toMatchObject({ outcome: "refused", code: "visit_not_found" });
    expect(count("SELECT COUNT(*) AS n FROM visit_photos")).toBe(0);
  });
});

describe("POST /queue/batch: o que o lote ainda não aceita", () => {
  it("tipo desconhecido (app mais novo que o servidor) também é 'não suportado', nunca 400 nem recusa", async () => {
    const visit = await world.startVisit("p1");
    const future = record(visit.id, "justification", { x: 1 });
    expect((await run([future, record(visit.id, "form-record", validity())])).map((entry) => entry.outcome)).toEqual(["unsupported", "accepted"]);
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals")).toBe(0);
  });

  it("remoção de algo que o lote não trata (alvo de outro tipo) também é 'não suportada', sem cópia", async () => {
    const visit = await world.startVisit("p1");
    const removal = record(visit.id, "remove", { targetId: uuid(), targetKind: "checklist-answer" });
    expect((await run([removal]))[0]).toMatchObject({ id: removal.id, outcome: "unsupported" });
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals WHERE id=?", removal.id)).toBe(0);
  });
});

describe("POST /queue/batch: registro malformado não derruba o lote", () => {
  const stampless = (entry: Record<string, unknown>) => world.request("p1", "POST", "/queue/batch", { records: [entry] });

  it("com UUID válido, o defeito vira recusa só daquele registro (cópia mínima guardada) e os outros seguem", async () => {
    const visit = await world.startVisit("p1");
    const broken = { id: uuid(), kind: "form-record", visitId: visit.id, formatVersion: 0, rawAt: "ontem", correctedAt: null, payload: { texto: "x".repeat(70_000) } };
    const good = stamp(record(visit.id, "form-record", validity()));
    const response = await world.request("p1", "POST", "/queue/batch", { records: [broken, good] });
    expect(response.status).toBe(200);
    const { results } = await world.json<Results>(response);
    expect(results[0]).toMatchObject({ id: broken.id, outcome: "refused", code: "invalid_record" });
    expect(results[1]).toEqual({ id: good.id, outcome: "accepted" });
    const row = world.sqlite.prepare("SELECT visit_id,kind,record_json FROM queue_refusals WHERE id=?").get(broken.id) as { visit_id: string; kind: string; record_json: string };
    expect(row).toMatchObject({ visit_id: visit.id, kind: "form-record" });
    expect(row.record_json.length).toBeLessThan(2_000);
    expect(JSON.parse(row.record_json)).toMatchObject({ payload: {}, payloadOmitted: true });
  });

  it("valores livres não entram na cópia: Visita e instantes fora do formato são trocados por valores seguros", async () => {
    const hostile = { id: uuid(), kind: "<img src=x onerror=alert(1)>", visitId: "<script>alert(1)</script>".repeat(50_000), formatVersion: 1, rawAt: "<script>alert(1)</script> 2026-12-20", correctedAt: "x".repeat(1_500_000), payload: {} };
    const [result] = (await world.json<Results>(await stampless(hostile))).results;
    expect(result).toMatchObject({ id: hostile.id, outcome: "refused", code: "invalid_record" });
    const row = world.sqlite.prepare("SELECT visit_id,kind,raw_at,corrected_at,record_json FROM queue_refusals WHERE id=?").get(hostile.id) as Record<string, string | null>;
    expect(`${row.visit_id}${row.kind}${row.raw_at}${row.corrected_at}${row.record_json}`).not.toMatch(/script|onerror|x{20}/);
    expect(row.raw_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("sem UUID válido não há como responder por registro: o lote todo é recusado, assim como UUID repetido, lista vazia e lista grande demais", async () => {
    const visit = await world.startVisit("p1");
    const ok = stamp(record(visit.id, "form-record", validity()));
    for (const records of [[{ ...ok, id: "nao-uuid" }], [ok, ok], [], Array.from({ length: 26 }, () => ({ ...ok, id: uuid() }))]) {
      expect((await world.request("p1", "POST", "/queue/batch", { records })).status).toBe(400);
    }
  });

  it("UUID em maiúsculas é o mesmo registro: guardado em minúsculas, reenviado vira duplicado", async () => {
    const visit = await world.startVisit("p1");
    const item = record(visit.id, "form-record", validity());
    expect((await run([{ ...item, id: item.id.toUpperCase() }]))[0]).toMatchObject({ id: item.id, outcome: "accepted" });
    expect(await run([item])).toEqual([{ id: item.id, outcome: "duplicate" }]);
  });
});

describe("POST /queue/batch: reenviar o lote inteiro depois que a Visita fechou (resposta perdida)", () => {
  it("formulário, remoção e encerramento já aplicados voltam como duplicado; nada é recusado nem guardado", async () => {
    const visit = await world.startVisit("p1");
    await withFacade(visit.id);
    const kept = record(visit.id, "form-record", validity("prod-1"));
    const dropped = record(visit.id, "form-record", validity("prod-2"));
    const removal = record(visit.id, "remove", { targetId: dropped.id, targetKind: "form-record" });
    const closing = record(visit.id, "finish", { boxesGenerated: 1, noProductsFound: false });
    const batch = [kept, dropped, removal, closing];
    expect((await run(batch)).map((entry) => entry.outcome)).toEqual(["accepted", "accepted", "accepted", "accepted"]);
    const events = count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=?", visit.id);

    expect((await run(batch)).map((entry) => entry.outcome)).toEqual(["duplicate", "duplicate", "duplicate", "duplicate"]);
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals")).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=?", visit.id)).toBe(events);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(1);
  });

  it("com a Visita ainda aberta, repetir 'criar e remover' não ressuscita o registro nem acrescenta eventos", async () => {
    const visit = await world.startVisit("p1");
    const added = record(visit.id, "form-record", validity());
    const removal = record(visit.id, "remove", { targetId: added.id, targetKind: "form-record" });
    await run([added, removal]);
    const events = count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=?", visit.id);
    expect((await run([added, removal])).map((entry) => entry.outcome)).toEqual(["duplicate", "duplicate"]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=?", visit.id)).toBe(events);
  });

  it("o UUID da remoção só vale para o dono: outro Promotor não a herda", async () => {
    const visit = await world.startVisit("p1");
    const added = record(visit.id, "form-record", validity());
    const removal = record(visit.id, "remove", { targetId: added.id, targetKind: "form-record" });
    await run([added, removal]);
    expect((await run([removal], "p2"))[0]).toMatchObject({ outcome: "refused" });
  });
});

describe("POST /form-records: dois envios do mesmo UUID ao mesmo tempo", () => {
  it("um grava e o outro devolve duplicado; nunca 'produto já registrado' para um registro que o servidor já tem", async () => {
    const visit = await world.startVisit("p1");
    const clientId = uuid();
    const body = { kind: "stockout", productId: "prod-1", clientId };
    const responses = await Promise.all([world.request("p1", "POST", `/visits/${visit.id}/form-records`, body), world.request("p1", "POST", `/visits/${visit.id}/form-records`, body)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(count("SELECT COUNT(*) AS n FROM visit_stockouts WHERE visit_id=?", visit.id)).toBe(1);
  });
});
