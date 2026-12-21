import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION_HEADER, MIN_APP_VERSION_HEADER } from "../src/app-version";
import { PREVIOUS_FORMAT_ACCEPTED_UNTIL } from "../src/queue-signature";
import app from "../src/index";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
const uuid = () => crypto.randomUUID();

beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}');
  `);
});
afterEach(() => { vi.useRealTimers(); });

/** Chamada com cabeçalhos próprios e variáveis do Worker próprias (a `world.request` não deixa trocar nenhum dos dois). */
const call = (userId: string | null, method: string, path: string, body?: Record<string, unknown>, headers: Record<string, string> = {}, env: Record<string, unknown> = {}) =>
  app.request(`http://localhost/api${path}`, {
    method,
    headers: { ...(userId ? { cookie: `session=token-${userId}` } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  }, { ...world.env, ...env });

describe("versão mínima do app em toda resposta", () => {
  it("responde com a versão mínima padrão, com ou sem sessão, em sucesso e em recusa", async () => {
    for (const response of [await call("p1", "GET", "/me"), await call(null, "GET", "/me"), await call(null, "GET", "/rota-que-nao-existe")]) {
      expect(response.headers.get(MIN_APP_VERSION_HEADER)).toBe("1");
    }
  });

  it("a variável MIN_APP_VERSION do Worker muda o que é devolvido", async () => {
    const response = await call("p1", "GET", "/me", undefined, {}, { MIN_APP_VERSION: "4" });
    expect(response.headers.get(MIN_APP_VERSION_HEADER)).toBe("4");
  });

  it("variável ilegível volta ao padrão", async () => {
    const response = await call("p1", "GET", "/me", undefined, {}, { MIN_APP_VERSION: "talvez" });
    expect(response.headers.get(MIN_APP_VERSION_HEADER)).toBe("1");
  });
});

describe("app abaixo da versão mínima", () => {
  const startJourney = async () => {
    // A Jornada precisa existir para o servidor chegar à regra de iniciar a Visita; a versão é conferida antes de qualquer outra coisa.
    expect((await call("p1", "POST", "/journeys", { latitude: -23.5, longitude: -46.6, accuracy: 10 })).status).toBeLessThan(500);
  };

  it("não inicia Visita nova: 426 com código e o que fazer", async () => {
    await startJourney();
    const response = await call("p1", "POST", "/visits", { pdvId: world.pdvId }, { [APP_VERSION_HEADER]: "1" }, { MIN_APP_VERSION: "2" });
    expect(response.status).toBe(426);
    const body = await world.json<{ code: string; error: string }>(response);
    expect(body.code).toBe("app_outdated");
    expect(body.error).toMatch(/atualize/i);
    expect(response.headers.get(MIN_APP_VERSION_HEADER)).toBe("2");
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visits").get()).toEqual({ n: 0 });
  });

  it("app sem cabeçalho de versão ou na versão mínima não é barrado", async () => {
    await startJourney();
    for (const headers of [{}, { [APP_VERSION_HEADER]: "2" }]) {
      const response = await call("p1", "POST", "/visits", { pdvId: world.pdvId }, headers, { MIN_APP_VERSION: "2" });
      expect(response.status).not.toBe(426);
    }
  });

  it("continua enviando a fila: o lote aceita registro de app abaixo da mínima", async () => {
    const { visitId } = await startedVisit();
    const record = { id: uuid(), kind: "form-record", visitId, sequence: 1, formatVersion: 2, rawAt: new Date(Date.now() - 5_000).toISOString(), correctedAt: null, payload: { kind: "validity", productId: "prod-1", expirationDate: "2027-01-10", quantity: 3, extras: {} } };
    const response = await call("p1", "POST", "/queue/batch", { records: [record] }, { [APP_VERSION_HEADER]: "1" }, { MIN_APP_VERSION: "9" });
    expect(response.status).toBe(200);
    expect(await world.json<{ results: Array<{ outcome: string }> }>(response)).toMatchObject({ results: [{ outcome: "accepted" }] });
  });
});

async function startedVisit(): Promise<{ visitId: string }> {
  await world.request("p1", "POST", "/journeys", { latitude: -23.5, longitude: -46.6, accuracy: 10 });
  return { visitId: (await world.startVisit("p1", world.pdvId)).id };
}

describe("formato antigo do registro da fila: aceito por 30 dias, depois recusado com motivo claro", () => {
  const oldRecord = (visitId: string) => ({
    id: uuid(), kind: "form-record", visitId, sequence: 1, formatVersion: 1, rawAt: new Date().toISOString(), correctedAt: null,
    payload: { kind: "validity", productId: "prod-1", expirationDate: "2027-01-10", quantity: 3, extras: {} },
  });

  it("antes do fim do prazo o formato 1 segue aceito", async () => {
    const { visitId } = await startedVisit();
    const response = await call("p1", "POST", "/queue/batch", { records: [oldRecord(visitId)] });
    expect(await world.json<{ results: Array<{ outcome: string }> }>(response)).toMatchObject({ results: [{ outcome: "accepted" }] });
  });

  it("depois do prazo o formato 1 espera (tente depois), sem guardar recusa, e o mesmo UUID passa depois de o app converter o registro", async () => {
    const { visitId } = await startedVisit();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.parse(PREVIOUS_FORMAT_ACCEPTED_UNTIL) + 60_000));
    const old = oldRecord(visitId);
    const waiting = await world.json<{ results: Array<{ id: string; outcome: string; code?: string; message?: string }> }>(await call("p1", "POST", "/queue/batch", { records: [old] }));
    expect(waiting.results[0]).toMatchObject({ id: old.id, outcome: "retry_later", code: "format_too_old" });
    expect(waiting.results[0]!.message).toMatch(/atualize o aplicativo/i);
    // Nada vira recusa guardada: o reenvio do mesmo UUID, já convertido para o formato atual, é aceito.
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM queue_refusals").get()).toEqual({ n: 0 });
    const converted = await world.json<{ results: Array<{ id: string; outcome: string }> }>(await call("p1", "POST", "/queue/batch", { records: [{ ...old, formatVersion: 2 }] }));
    expect(converted.results[0]).toMatchObject({ id: old.id, outcome: "accepted" });
  });

  it("o formato atual segue aceito depois do prazo", async () => {
    const { visitId } = await startedVisit();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.parse(PREVIOUS_FORMAT_ACCEPTED_UNTIL) + 60_000));
    const current = { ...oldRecord(visitId), formatVersion: 2 };
    const response = await world.json<{ results: Array<{ outcome: string }> }>(await call("p1", "POST", "/queue/batch", { records: [current] }));
    expect(response.results[0]).toMatchObject({ outcome: "accepted" });
  });
});
