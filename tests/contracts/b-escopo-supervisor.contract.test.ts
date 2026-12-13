import { beforeEach, expect, it } from "vitest";
import { buildIsolationWorld, OUT_OF_SCOPE_MARK, POISON_MARK, OTHER_COMPANY_MARK, today, type IsolationWorld } from "../isolation-seed";
import type { TestUser } from "../app-harness";
import { contract, pendingFeature } from "./contract";

/**
 * Empresa A com duas Regiões: a da casa (`rg-home`, "Loja Casa") e a "AlfaFora". Um Supervisor em cada uma.
 * Texto que só existe numa Região é a prova de que a resposta do outro Supervisor não o carrega.
 */
let world: IsolationWorld;
let supervisorHome: TestUser;
let supervisorOut: TestUser;
const HOME_ONLY = ["Loja Casa", "Promotor Login", "Regiao Casa", "rg-home", "pd-home", "vi-home", "rf-home"];
const OUT_ONLY = [OUT_OF_SCOPE_MARK, "rg-AlfaFora"];

beforeEach(() => {
  world = buildIsolationWorld();
  const { h, a } = world;
  supervisorHome = a.supervisor;
  supervisorOut = h.addUser({ role: "supervisor", regionId: a.ids.region, username: "Supervisor da Regiao Fora" });
  h.company.sqlite.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience) VALUES ('rf-home','c1','vi-home','Alfa motivo casa','BOTH')").run();
});

const day = () => today();
/** Relatórios que o Supervisor consulta: caminho, e o texto que prova que a Região dele aparece. */
const supervisorReports = () => [
  { name: "Desempenho", path: `/api/performance?from=${day()}&to=${day()}` },
  { name: "Revisão", path: "/api/review" },
  { name: "PDVs em atraso", path: "/api/frequency/overdue?situation=all" },
  { name: "Resumo de frequência", path: "/api/frequency/summary" },
  { name: "Visitas", path: "/api/visits" },
];
const notContainingAny = (text: string, marks: string[], label: string) => { for (const mark of marks) expect(text, `${label} não pode conter "${mark}"`).not.toContain(mark); };

contract("b", "o Supervisor só enxerga as Regiões dele; a Diretoria só agregados", () => {
  it("cada relatório do Supervisor traz a Região dele e nada da outra Região, da outra Empresa ou do banco de controle", async () => {
    const { h } = world;
    for (const report of supervisorReports()) {
      const home = await h.request(report.path, { token: supervisorHome.token });
      expect(home.status, `${report.name} (casa): ${home.text}`).toBe(200);
      notContainingAny(home.text, [...OUT_ONLY, OTHER_COMPANY_MARK, POISON_MARK], `${report.name} do Supervisor da casa`);

      const out = await h.request(report.path, { token: supervisorOut.token });
      expect(out.status, `${report.name} (fora): ${out.text}`).toBe(200);
      notContainingAny(out.text, [...HOME_ONLY, OTHER_COMPANY_MARK, POISON_MARK], `${report.name} do Supervisor da outra Região`);
    }
  });

  it("os relatórios nomeados mostram o que é da Região do Supervisor (a prova não é vazia)", async () => {
    const { h } = world;
    for (const path of ["/api/review", "/api/frequency/overdue?situation=all", "/api/visits"]) {
      expect((await h.request(path, { token: supervisorHome.token })).text, path).toContain("Loja Casa");
      expect((await h.request(path, { token: supervisorOut.token })).text, path).toContain(OUT_OF_SCOPE_MARK);
    }
  });

  it("os totais do Supervisor contam só a Região dele, e o Admin vê as duas", async () => {
    const { h, a } = world;
    const performance = async (token: string) => (await h.request(`/api/performance?from=${day()}&to=${day()}`, { token })).json.totals.completed as number;
    const summary = async (token: string) => (await h.request("/api/frequency/summary", { token })).json.active as number;
    expect(await performance(supervisorHome.token)).toBe(1);
    expect(await performance(supervisorOut.token)).toBe(1);
    expect(await performance(a.admin.token)).toBe(2);
    expect(await summary(supervisorHome.token)).toBe(1);
    expect(await summary(supervisorOut.token)).toBe(1);
    expect(await summary(a.admin.token)).toBe(2);
  });

  it("o Supervisor não escolhe outra Região pelo filtro", async () => {
    const { h, a } = world;
    const refused = await h.request(`/api/frequency/overdue?situation=all&regionId=${a.ids.region}`, { token: supervisorHome.token });
    expect(refused.status).toBe(403);
    expect(refused.text).not.toContain(OUT_OF_SCOPE_MARK);
  });

  it("o Supervisor não resolve a pendência de revisão de outra Região", async () => {
    const { h, a } = world;
    const before = h.company.sqlite.prepare("SELECT resolved_at, resolution_note FROM visit_review_flags WHERE id=?").get(a.ids.flag);
    const refused = await h.request(`/api/review/${a.ids.flag}/resolve`, { method: "PATCH", token: supervisorHome.token, body: { note: "Decisão de quem não pode" } });
    expect(refused.status, refused.text).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    expect(h.company.sqlite.prepare("SELECT resolved_at, resolution_note FROM visit_review_flags WHERE id=?").get(a.ids.flag)).toEqual(before);
  });

  it("posições de GPS são só do Admin: Supervisor e Diretoria recebem 403 em todas as rotas", async () => {
    const { h, a } = world;
    for (const token of [supervisorHome.token, supervisorOut.token, a.diretoria.token]) {
      for (const path of ["/api/gps/live", "/api/gps/history", "/api/gps/access-log"]) {
        const refused = await h.request(path, { token });
        expect(refused.status, path).toBe(403);
        expect(refused.text, path).not.toMatch(/latitude|longitude|-23\.5/);
      }
    }
  });

  it("Supervisor sem Região ativa não recebe relatório nenhum", async () => {
    const { h } = world;
    const orphan = h.addUser({ role: "supervisor", regionId: null, username: "Supervisor Sem Regiao" });
    for (const report of supervisorReports()) {
      const refused = await h.request(report.path, { token: orphan.token });
      expect(refused.status, report.name).toBe(403);
      notContainingAny(refused.text, [...HOME_ONLY, ...OUT_ONLY], report.name);
    }
  });

  it("a Diretoria só recebe agregados: Desempenho sem pessoas, e nenhuma lista individual", async () => {
    const { h, a } = world;
    const performance = await h.request(`/api/performance?from=${day()}&to=${day()}`, { token: a.diretoria.token });
    expect(performance.status, performance.text).toBe(200);
    expect(performance.json.promoters).toEqual([]);
    expect(performance.json.totals.completed).toBe(2);
    notContainingAny(performance.text, ["Promotor", "Loja", "Regiao", "pd-", "vi-", POISON_MARK, OTHER_COMPANY_MARK], "Desempenho da Diretoria");
    for (const path of ["/api/review", "/api/frequency/overdue?situation=all", "/api/visits", "/api/pdvs", "/api/users", "/api/gps/live"]) {
      expect((await h.request(path, { token: a.diretoria.token })).status, path).toBe(403);
    }
    const summary = await h.request("/api/frequency/summary", { token: a.diretoria.token });
    expect(summary.status).toBe(200);
    notContainingAny(summary.text, ["Loja", "Regiao", "pd-"], "Resumo de frequência da Diretoria");
  });

  pendingFeature("exportações do Supervisor trazem só as Regiões dele, e as da Diretoria só agregados", {
    criterion: "cada exportação (planilha de Visitas, Desempenho, PDVs em atraso) pedida pelo Supervisor da casa não contém o texto da Região AlfaFora; a da Diretoria não traz linha individual",
    dependsOn: "pendencias-e-paineis (exportações dos painéis)",
  });
});
