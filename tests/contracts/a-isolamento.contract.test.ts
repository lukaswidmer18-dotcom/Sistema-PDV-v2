import { beforeEach, expect, it } from "vitest";
import { buildIsolationWorld, OTHER_COMPANY_MARK, POISON_MARK, type IsolationWorld } from "../isolation-seed";
import { contract } from "./contract";

/**
 * A prova completa fica em tests/isolation-api.test.ts, tests/company-database-fail-closed.test.ts,
 * tests/control-database-usage.test.ts e tests/company-creation-flow.test.ts (ticket 04). O relatório da suíte de contrato
 * roda esses arquivos junto e os mostra neste contrato. Aqui fica o que não pode quebrar de jeito nenhum, em poucas linhas.
 */
let world: IsolationWorld;
beforeEach(() => { world = buildIsolationWorld(); });

const BY_ID = (ids: IsolationWorld["b"]["ids"]) => [
  `/api/pdvs/${ids.pdv}/products`, `/api/pdvs/${ids.pdv}/region-impact`, `/api/users/${ids.promoter}/region-impact`, `/api/visits/${ids.visit}/form-records`,
  `/api/visits/${ids.visit}/photos`, `/api/visits/${ids.visit}/score`, `/api/degustation/requests/${ids.degustation}/pdf`, `/api/devices/users/${ids.promoter}/history`,
];

contract("a", "a Empresa A pedindo dado da Empresa B recebe \"não encontrado\"", () => {
  it("pedir por id um recurso da Empresa B com a sessão da A devolve 404, sem o recurso", async () => {
    const { h, a, b } = world;
    for (const path of BY_ID(b.ids)) {
      const refused = await h.request(path, { token: a.admin.token });
      expect(refused.status, path).toBe(404);
      expect(refused.text, path).not.toContain(OTHER_COMPANY_MARK);
    }
  });

  it("as listas da Empresa A nunca trazem dado da B nem do banco de controle", async () => {
    const { h, a } = world;
    for (const path of ["/api/regions", "/api/pdvs", "/api/products", "/api/routes", "/api/visits", "/api/users", "/api/degustation/requests", "/api/gps/live"]) {
      const answer = await h.request(path, { token: a.admin.token });
      expect(answer.status, path).toBe(200);
      expect(answer.text, path).not.toContain(OTHER_COMPANY_MARK);
      expect(answer.text, path).not.toContain(POISON_MARK);
    }
  });

  it("escrever com id da Empresa B não altera nada na B", async () => {
    const { h, a, b } = world;
    const before = JSON.stringify(b.db.prepare("SELECT * FROM pdvs ORDER BY id").all()) + JSON.stringify(b.db.prepare("SELECT * FROM users ORDER BY id").all());
    for (const attempt of [
      h.request(`/api/pdvs/${b.ids.pdv}`, { method: "PATCH", token: a.admin.token, body: { name: "Invadido" } }),
      h.request(`/api/pdvs/${b.ids.pdv}`, { method: "DELETE", token: a.admin.token }),
      h.request(`/api/users/${b.ids.promoter}`, { method: "DELETE", token: a.admin.token }),
      h.request(`/api/users/${b.ids.promoter}/reset-password`, { method: "POST", token: a.admin.token }),
    ]) expect((await attempt).status).toBe(404);
    const after = JSON.stringify(b.db.prepare("SELECT * FROM pdvs ORDER BY id").all()) + JSON.stringify(b.db.prepare("SELECT * FROM users ORDER BY id").all());
    expect(after).toBe(before);
  });
});
