import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateDeviceKeyPair, keyIdOf, signRecord, type DeviceKeyPair } from "../src/device-signature";
import { SIGNED_SEND_MAX_REQUESTS } from "../src/device-key-storage";
import { SIGNED_FORMAT_VERSION } from "../src/queue-signature";
import app from "../src/index";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
const uuid = () => crypto.randomUUID();
const iso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();
const count = (sql: string, ...args: string[]) => (world.sqlite.prepare(sql).get(...args) as { n: number }).n;

type Device = { pair: DeviceKeyPair; keyId: string };
const newDevice = async (): Promise<Device> => { const pair = await generateDeviceKeyPair(); return { pair, keyId: await keyIdOf(pair.publicKey) }; };

/** Liga o Aparelho `hash-<user>` ao usuário e à sessão dele, como o login faz. */
function bindDevice(user: string, companyId = "c1") {
  world.sqlite.prepare("INSERT INTO user_devices(id,company_id,user_id,device_hash,label) VALUES (?,?,?,?,?)").run(`d-${user}`, companyId, user, `hash-${user}`, "Android · Chrome");
  world.sqlite.prepare("UPDATE sessions SET device_hash=? WHERE user_id=?").run(`hash-${user}`, user);
}
const registerKey = (user: string, device: Device) => world.request(user, "PUT", "/device/key", { publicKey: device.pair.publicKey });

type Wire = { id: string; kind: string; visitId: string; sequence?: number; formatVersion: number; rawAt: string; correctedAt: string | null; payload: Record<string, unknown>; signature?: string };
const validity = (extra: Record<string, unknown> = {}) => ({ kind: "validity", productId: "prod-1", expirationDate: "2027-01-10", quantity: 3, extras: {}, ...extra });
async function signed(device: Device, visitId: string, overrides: Partial<Wire> = {}): Promise<Wire> {
  const wire: Wire = { id: uuid(), kind: "form-record", visitId, sequence: 1, formatVersion: SIGNED_FORMAT_VERSION, rawAt: iso(-60_000), correctedAt: iso(-59_000), payload: validity(), ...overrides };
  const { signature: _ignored, ...fields } = wire;
  return { ...wire, signature: await signRecord(device.pair.privateKey, device.keyId, { ...fields, sequence: fields.sequence ?? 0 }) };
}
type Results = { results: Array<{ id: string; outcome: string; code?: string; message?: string }> };
const batch = async (user: string | null, records: Wire[]) => { const response = await world.request(user, "POST", "/queue/batch", { records }); return { status: response.status, body: await world.json<Results>(response) }; };
const signedBatch = async (keyId: string, records: Wire[], extra: Record<string, unknown> = {}) => {
  const response = await world.request(null, "POST", "/queue/signed-batch", { keyId, records, ...extra });
  return { status: response.status, body: await world.json<Results & { code?: string; error?: string }>(response) };
};
const refusalCodes = () => (world.sqlite.prepare("SELECT code FROM queue_refusals ORDER BY received_at,rowid").all() as Array<{ code: string }>).map((row) => row.code);

beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}');
  `);
});
afterEach(() => { vi.useRealTimers(); });

describe("PUT /device/key: registrar a chave do Aparelho", () => {
  it("grava a chave pública no vínculo e o índice de controle, sem guardar nada privado", async () => {
    bindDevice("p1");
    const device = await newDevice();
    const response = await registerKey("p1", device);
    expect(response.status).toBe(200);
    expect(await world.json(response)).toMatchObject({ ok: true, keyId: device.keyId });
    expect(world.sqlite.prepare("SELECT key_id,public_key IS NOT NULL AS has_key FROM user_devices WHERE user_id='p1'").get()).toEqual({ key_id: device.keyId, has_key: 1 });
    expect(world.sqlite.prepare("SELECT company_id,user_id FROM device_key_index WHERE key_id=?").get(device.keyId)).toEqual({ company_id: "c1", user_id: "p1" });
    expect(String((world.sqlite.prepare("SELECT public_key FROM user_devices WHERE user_id='p1'").get() as { public_key: string }).public_key)).not.toContain('"d"');
  });

  it("repetir a mesma chave é inofensivo e outra chave é recusada: trocar a chave exige Liberação", async () => {
    bindDevice("p1");
    const first = await newDevice();
    await registerKey("p1", first);
    expect(await world.json(await registerKey("p1", first))).toMatchObject({ ok: true, already: true });
    const other = await registerKey("p1", await newDevice());
    expect(other.status).toBe(409);
    expect(await world.json(other)).toMatchObject({ code: "device_key_mismatch" });
    expect(world.sqlite.prepare("SELECT key_id FROM user_devices WHERE user_id='p1'").get()).toEqual({ key_id: first.keyId });
  });

  it("o mesmo aparelho vinculado de novo depois de uma Liberação recebe a chave no vínculo vigente", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    world.sqlite.prepare("UPDATE user_devices SET status='retired',retired_at=datetime('now'),retired_reason='replaced',sync_until=datetime('now','+7 days') WHERE user_id='p1'").run();
    world.sqlite.prepare("INSERT INTO user_devices(id,company_id,user_id,device_hash,label) VALUES ('d-p1-novo','c1','p1','hash-p1','Android · Chrome')").run();
    const response = await registerKey("p1", device);
    expect(response.status).toBe(200);
    expect(world.sqlite.prepare("SELECT id,status,key_id FROM user_devices WHERE user_id='p1' ORDER BY rowid").all()).toEqual([
      { id: "d-p1", status: "retired", key_id: null }, { id: "d-p1-novo", status: "active", key_id: device.keyId },
    ]);
  });

  it("a mesma chave não vale para dois usuários", async () => {
    bindDevice("p1");
    bindDevice("p2");
    const device = await newDevice();
    await registerKey("p1", device);
    const response = await registerKey("p2", device);
    expect(response.status).toBe(409);
    expect(await world.json(response)).toMatchObject({ code: "device_key_taken" });
    expect(world.sqlite.prepare("SELECT key_id FROM user_devices WHERE user_id='p2'").get()).toEqual({ key_id: null });
  });

  it("recusa chave inválida, sessão ausente, perfil que não é Promotor e sessão sem Aparelho vinculado", async () => {
    bindDevice("p1");
    expect((await world.request("p1", "PUT", "/device/key", { publicKey: { kty: "EC", crv: "P-256", x: "a", y: "b" } })).status).toBe(400);
    expect((await world.request("p1", "PUT", "/device/key", {})).status).toBe(400);
    const device = await newDevice();
    expect((await world.request(null, "PUT", "/device/key", { publicKey: device.pair.publicKey })).status).toBe(401);
    expect((await registerKey("a1", device)).status).toBe(403);
    expect((await registerKey("p2", device)).status).toBe(403);
  });
});

describe("POST /queue/batch: assinatura com sessão", () => {
  it("aceita registro assinado e, reenviado, devolve duplicado sem gravar de novo", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    const item = await signed(device, visit.id);
    expect((await batch("p1", [item])).body.results).toEqual([{ id: item.id, outcome: "accepted" }]);
    expect((await batch("p1", [item])).body.results).toEqual([{ id: item.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(1);
  });

  it("recusa registro adulterado, sem assinatura e assinado por outro Aparelho, guarda a cópia e não grava nada", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    const tampered = { ...(await signed(device, visit.id)), payload: validity({ quantity: 99 }) };
    const { signature: _drop, ...unsigned } = await signed(device, visit.id);
    const foreign = await signed(await newDevice(), visit.id);
    const results = (await batch("p1", [tampered, unsigned, foreign])).body.results;
    expect(results.map((result) => [result.outcome, result.code])).toEqual([["refused", "signature_invalid"], ["refused", "signature_missing"], ["refused", "signature_invalid"]]);
    expect(results[0].message).toMatch(/assinatura/i);
    expect(refusalCodes().sort()).toEqual(["signature_invalid", "signature_invalid", "signature_missing"]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(0);
  });

  it("recusar um registro não apaga nem impede o que já foi aceito nem o registro seguinte do mesmo lote", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    const good = await signed(device, visit.id);
    const bad = { ...(await signed(device, visit.id)), visitId: visit.id, payload: validity({ quantity: 7 }), signature: "AAAA" };
    const next = await signed(device, visit.id, { sequence: 3 });
    expect((await batch("p1", [good, bad, next])).body.results.map((result) => result.outcome)).toEqual(["accepted", "refused", "accepted"]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", visit.id)).toBe(2);
  });

  it("durante a transição, registro do formato antigo sem assinatura ainda é aceito de um Aparelho com chave", async () => {
    bindDevice("p1");
    await registerKey("p1", await newDevice());
    const visit = await world.startVisit("p1");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    const legacy: Wire = { id: uuid(), kind: "form-record", visitId: visit.id, formatVersion: 1, rawAt: iso(-60_000), correctedAt: null, payload: validity() };
    expect((await batch("p1", [legacy])).body.results).toEqual([{ id: legacy.id, outcome: "accepted" }]);
  });

  it("Aparelho ainda sem chave segue como antes, assinado ou não", async () => {
    bindDevice("p1");
    const visit = await world.startVisit("p1");
    const legacy: Wire = { id: uuid(), kind: "form-record", visitId: visit.id, formatVersion: 1, rawAt: iso(-60_000), correctedAt: null, payload: validity() };
    expect((await batch("p1", [legacy])).body.results).toEqual([{ id: legacy.id, outcome: "accepted" }]);
  });

  it("a assinatura de um Aparelho não vale na sessão de outro usuário", async () => {
    bindDevice("p1");
    bindDevice("p2");
    const mine = await newDevice();
    await registerKey("p1", mine);
    await registerKey("p2", await newDevice());
    const visit = await world.startVisit("p2");
    const item = await signed(mine, visit.id);
    expect((await batch("p2", [item])).body.results[0]).toMatchObject({ outcome: "refused", code: "signature_invalid" });
    expect(count("SELECT COUNT(*) AS n FROM visit_validities")).toBe(0);
  });
});

describe("POST /queue/signed-batch: envio sem sessão", () => {
  it("com a sessão vencida o Promotor ainda envia a fila pela assinatura, e a Empresa e o usuário saem da chave", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    world.sqlite.prepare("DELETE FROM sessions WHERE user_id='p1'").run();
    const item = await signed(device, visit.id);
    const sent = await signedBatch(device.keyId, [item], { companyId: "c2", promoterId: "p3" });
    expect(sent.status).toBe(200);
    expect(sent.body.results).toEqual([{ id: item.id, outcome: "accepted" }]);
    expect(world.sqlite.prepare("SELECT company_id,visit_id FROM visit_validities WHERE id=?").get(item.id)).toEqual({ company_id: "c1", visit_id: visit.id });
    expect((await signedBatch(device.keyId, [item])).body.results).toEqual([{ id: item.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities")).toBe(1);
  });

  it("registro adulterado ou sem assinatura é recusado com cópia, mesmo sem sessão", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    const tampered = { ...(await signed(device, visit.id)), payload: validity({ quantity: 50 }) };
    const { signature: _drop, ...unsigned } = await signed(device, visit.id);
    const legacy: Wire = { id: uuid(), kind: "form-record", visitId: visit.id, formatVersion: 1, rawAt: iso(-60_000), correctedAt: null, payload: validity() };
    const results = (await signedBatch(device.keyId, [tampered, unsigned, legacy])).body.results;
    expect(results.map((result) => result.code)).toEqual(["signature_invalid", "signature_missing", "signature_missing"]);
    expect(refusalCodes()).toHaveLength(3);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities")).toBe(0);
  });

  it("a recusa por assinatura, sem sessão, guarda só o essencial: o conteúdo forjado não entra no banco", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    const tampered = { ...(await signed(device, visit.id)), payload: validity({ observation: "x".repeat(10_000) }) };
    expect((await signedBatch(device.keyId, [tampered])).body.results[0]).toMatchObject({ code: "signature_invalid" });
    const stored = JSON.parse((world.sqlite.prepare("SELECT record_json FROM queue_refusals").get() as { record_json: string }).record_json);
    expect(stored).toMatchObject({ id: tampered.id, payload: {}, payloadOmitted: true });
  });

  it("corpo grande demais é recusado antes de ser lido", async () => {
    const body = JSON.stringify({ keyId: "a".repeat(64), records: [], filler: "x".repeat(2_100_000) });
    const response = await app.request("http://localhost/api/queue/signed-batch", {
      method: "POST", headers: { "content-type": "application/json", "content-length": String(body.length) }, body,
    }, world.env);
    expect(response.status).toBe(413);
  });

  it("chave desconhecida, corpo sem chave e chave mal formada não revelam nada", async () => {
    const stranger = await newDevice();
    const visit = await world.startVisit("p1");
    const item = await signed(stranger, visit.id);
    const unknown = await signedBatch(stranger.keyId, [item]);
    expect(unknown.status).toBe(401);
    expect(unknown.body).toMatchObject({ code: "device_not_recognized" });
    expect((await world.request(null, "POST", "/queue/signed-batch", { records: [item] })).status).toBe(400);
    expect((await world.request(null, "POST", "/queue/signed-batch", { keyId: "../x", records: [item] })).status).toBe(400);
    expect(count("SELECT COUNT(*) AS n FROM signed_send_limits")).toBe(0);
  });

  it("isolamento entre Empresas: a chave de um Promotor da Empresa B nunca escreve na Visita da Empresa A", async () => {
    bindDevice("p1");
    bindDevice("p3", "c2");
    const other = await newDevice();
    await registerKey("p3", other);
    const visitOfA = await world.startVisit("p1");
    const item = await signed(other, visitOfA.id);
    const results = (await signedBatch(other.keyId, [item], { companyId: "c1" })).body.results;
    expect(results[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
    expect(count("SELECT COUNT(*) AS n FROM visit_validities")).toBe(0);
    expect(world.sqlite.prepare("SELECT company_id,promoter_id FROM queue_refusals").get()).toEqual({ company_id: "c2", promoter_id: "p3" });
  });

  it("tem limite de pedidos por Aparelho, e passada a janela o envio volta", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    for (let index = 0; index < SIGNED_SEND_MAX_REQUESTS; index += 1) expect((await signedBatch(device.keyId, [await signed(device, visit.id)])).status).toBe(200);
    const limited = await signedBatch(device.keyId, [await signed(device, visit.id)]);
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({ code: "busy" });
    vi.setSystemTime(new Date("2026-12-22T12:11:00.000Z"));
    expect((await signedBatch(device.keyId, [await signed(device, visit.id)])).status).toBe(200);
  });

  it("os cabeçalhos internos do envio sem sessão não servem a quem os escreve", async () => {
    const response = await app.request("http://localhost/api/visits", {
      method: "POST", headers: { "x-internal-actor-secret": "qualquer", "x-internal-actor-user": "p1", "content-type": "application/json" }, body: JSON.stringify({ pdvId: world.pdvId }),
    }, world.env);
    expect(response.status).toBe(401);
  });
});

describe("Aparelho substituído e usuário desativado: vale o instante do fato", () => {
  async function retiredDevice(retiredMinutesAgo: number, syncUntilDays: number | null) {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    world.sqlite.prepare("UPDATE user_devices SET status='retired',retired_at=datetime('now',?),retired_reason='replaced',sync_until=" + (syncUntilDays === null ? "NULL" : "datetime('now',?)") + " WHERE user_id='p1'")
      .run(...[`-${retiredMinutesAgo} minutes`, ...(syncUntilDays === null ? [] : [`+${syncUntilDays} days`])]);
    world.sqlite.prepare("DELETE FROM sessions WHERE user_id='p1'").run();
    return { device, visit };
  }

  it("sem sessão aceita só o que aconteceu antes da Liberação e recusa o resto com o motivo da troca", async () => {
    const { device, visit } = await retiredDevice(30, 7);
    const before = await signed(device, visit.id, { correctedAt: iso(-45 * 60_000), rawAt: iso(-45 * 60_000) });
    const after = await signed(device, visit.id, { correctedAt: iso(-5 * 60_000), rawAt: iso(-5 * 60_000) });
    const results = (await signedBatch(device.keyId, [before, after])).body.results;
    expect(results[0]).toEqual({ id: before.id, outcome: "accepted" });
    expect(results[1]).toMatchObject({ outcome: "refused", code: "device_replaced" });
    expect(refusalCodes()).toEqual(["device_replaced"]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities")).toBe(1);
  });

  it("passados os 7 dias, ou com o envio cortado pelo Admin, o Aparelho não é mais reconhecido", async () => {
    const { device, visit } = await retiredDevice(30, null);
    const expired = await signedBatch(device.keyId, [await signed(device, visit.id)]);
    expect(expired.status).toBe(401);
    expect(expired.body).toMatchObject({ code: "device_not_recognized" });
    world.sqlite.prepare("UPDATE user_devices SET sync_until=datetime('now','-1 minutes') WHERE user_id='p1'").run();
    expect((await signedBatch(device.keyId, [await signed(device, visit.id)])).status).toBe(401);
  });

  it("a sessão restrita do Aparelho substituído, com chave, também só envia o que veio antes da Liberação", async () => {
    const { device, visit } = await retiredDevice(30, 7);
    world.sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at,device_hash,sync_only_until) VALUES ('s-old','p1',?,datetime('now','+1 day'),'hash-p1',datetime('now','+7 days'))")
      .run(createHash("sha256").update("token-p1").digest("base64"));
    const before = await signed(device, visit.id, { correctedAt: iso(-45 * 60_000), rawAt: iso(-45 * 60_000) });
    const after = await signed(device, visit.id, { correctedAt: iso(-5 * 60_000), rawAt: iso(-5 * 60_000) });
    expect((await batch("p1", [before, after])).body.results.map((result) => result.code ?? result.outcome)).toEqual(["accepted", "device_replaced"]);
  });

  it("usuário desativado: aceita o que veio antes da desativação e recusa o resto com o motivo \"usuário desativado\"", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    world.sqlite.prepare("UPDATE users SET active=0,deactivated_at=datetime('now','-30 minutes') WHERE id='p1'").run();
    world.sqlite.prepare("UPDATE auth_users SET active=0 WHERE id='p1'").run();
    world.sqlite.prepare("DELETE FROM sessions WHERE user_id='p1'").run();
    const before = await signed(device, visit.id, { correctedAt: iso(-45 * 60_000), rawAt: iso(-45 * 60_000) });
    const after = await signed(device, visit.id, { correctedAt: iso(-5 * 60_000), rawAt: iso(-5 * 60_000) });
    const results = (await signedBatch(device.keyId, [before, after])).body.results;
    expect(results[0]).toEqual({ id: before.id, outcome: "accepted" });
    expect(results[1]).toMatchObject({ outcome: "refused", code: "user_deactivated" });
    expect(results[1].message).toMatch(/usuário desativado/i);
  });

  it("o banco da Empresa manda: usuário desativado lá é tratado como desativado mesmo com o espelho de controle ainda ativo", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    world.sqlite.prepare("UPDATE users SET active=0,deactivated_at=datetime('now','-30 minutes') WHERE id='p1'").run();
    const before = await signed(device, visit.id, { correctedAt: iso(-45 * 60_000), rawAt: iso(-45 * 60_000) });
    const after = await signed(device, visit.id, { correctedAt: iso(-5 * 60_000), rawAt: iso(-5 * 60_000) });
    expect((await signedBatch(device.keyId, [before, after])).body.results.map((result) => result.code ?? result.outcome)).toEqual(["accepted", "user_deactivated"]);
    world.sqlite.prepare("UPDATE users SET deactivated_at=NULL WHERE id='p1'").run();
    expect((await signedBatch(device.keyId, [await signed(device, visit.id)])).status).toBe(401);
  });

  it("usuário desativado há mais de 7 dias não é mais reconhecido", async () => {
    bindDevice("p1");
    const device = await newDevice();
    await registerKey("p1", device);
    const visit = await world.startVisit("p1");
    world.sqlite.prepare("UPDATE users SET active=0,deactivated_at=datetime('now','-8 days') WHERE id='p1'").run();
    world.sqlite.prepare("UPDATE auth_users SET active=0 WHERE id='p1'").run();
    expect((await signedBatch(device.keyId, [await signed(device, visit.id)])).status).toBe(401);
  });

  it("desativar o usuário pela API grava o instante da desativação, e reativar o limpa", async () => {
    world.sqlite.prepare("UPDATE journeys SET ended_at=datetime('now') WHERE promoter_id='p2'").run();
    const off = await world.request("a1", "PATCH", "/users/p2", { active: false });
    expect(off.status).toBe(200);
    expect(world.sqlite.prepare("SELECT active,deactivated_at IS NOT NULL AS has FROM users WHERE id='p2'").get()).toEqual({ active: 0, has: 1 });
    expect((await world.request("a1", "PATCH", "/users/p2", { active: true })).status).toBe(200);
    expect(world.sqlite.prepare("SELECT active,deactivated_at FROM users WHERE id='p2'").get()).toEqual({ active: 1, deactivated_at: null });
  });
});
