import { describe, expect, it } from "vitest";
import type { ConsentState } from "../src/consent-term-domain";
import { decideEntry, groupDeviceCode, loadProgress, markDone, progressKey, releaseWaitFrom, roleHasFirstAccess, saveProgress, stepLabel, stepPosition, startProgress, visibleSteps, type FirstAccessProgress } from "../src/first-access-flow";
import { createMemoryStorage } from "../src/promoter-drafts";
import { activateNotices } from "../src/notices";

const term = { id: "t1", versionNumber: 1, title: "Termo", body: "Texto", publishedAt: "2026-12-01 00:00:00" };
const pending: ConsentState = { status: "pending", term };
const accepted: ConsentState = { status: "accepted", term, acceptedAt: "2026-12-02 10:00:00" };
const missing: ConsentState = { status: "missing" };
const promoter = { role: "promotor" as const, mustChangePassword: false, deviceState: "bound" as const, syncOnlyUntil: undefined };
const fresh: FirstAccessProgress = { needsDevice: true, deviceDone: false, termSeen: false, noticesDone: false, finished: false };

describe("escolha da tela de entrada", () => {
  it("senha provisória abre só 'Criar senha', como Passo 2 de 5", () => {
    const entry = decideEntry({ user: { ...promoter, mustChangePassword: true, deviceState: "pending_bind" }, consent: null, progress: null });
    expect(entry).toEqual({ screen: "first_access", step: "password", label: "Passo 2 de 5", position: 2, total: 5 });
  });

  it("termo pendente vem logo depois da senha (Passo 3 de 5); sem leitura do termo ainda confere", () => {
    expect(decideEntry({ user: promoter, consent: pending, progress: fresh })).toMatchObject({ screen: "first_access", step: "term", label: "Passo 3 de 5" });
    expect(decideEntry({ user: promoter, consent: null, progress: fresh })).toEqual({ screen: "checking" });
  });

  it("depois do termo vêm o Aparelho (Passo 4 de 5) e os avisos (Passo 5 de 5), nessa ordem", () => {
    expect(decideEntry({ user: promoter, consent: accepted, progress: fresh })).toMatchObject({ step: "device", label: "Passo 4 de 5" });
    const afterDevice = markDone(fresh, "device");
    expect(decideEntry({ user: promoter, consent: accepted, progress: afterDevice })).toMatchObject({ step: "notices", label: "Passo 5 de 5" });
  });

  it("terminados os passos, o Promotor baixa a Rota e depois abre o app", () => {
    const done = markDone(markDone(fresh, "device"), "notices");
    expect(decideEntry({ user: promoter, consent: accepted, progress: done })).toEqual({ screen: "route_download" });
    expect(decideEntry({ user: promoter, consent: accepted, progress: markDone(done, "route") })).toEqual({ screen: "app" });
  });

  it("Empresa sem termo publicado mostra o aviso uma vez e segue; a Jornada fica por conta do servidor", () => {
    expect(decideEntry({ user: promoter, consent: missing, progress: fresh })).toMatchObject({ step: "term" });
    expect(decideEntry({ user: promoter, consent: missing, progress: markDone(fresh, "term") })).toMatchObject({ step: "device" });
  });

  it("Aparelho substituído dentro do prazo abre 'só envio' com a data limite, antes de qualquer etapa", () => {
    const entry = decideEntry({ user: { ...promoter, mustChangePassword: true, deviceState: "sync_only", syncOnlyUntil: "2026-12-20 12:00:00" }, consent: pending, progress: fresh });
    expect(entry).toEqual({ screen: "sync_only", until: "2026-12-20 12:00:00" });
  });

  it("sem estado de 'só envio' completo (sem data) a sessão não vira 'só envio'", () => {
    expect(decideEntry({ user: { ...promoter, deviceState: "sync_only", syncOnlyUntil: undefined }, consent: accepted, progress: null })).toEqual({ screen: "app" });
  });

  it("quem já terminou, ou nunca começou a sequência, abre o app de sempre", () => {
    expect(decideEntry({ user: promoter, consent: pending, progress: null })).toEqual({ screen: "app" });
    expect(decideEntry({ user: promoter, consent: pending, progress: { ...fresh, finished: true } })).toEqual({ screen: "app" });
  });

  it("o Supervisor pula Termo e Aparelho: Criar senha (Passo 2 de 3), avisos (Passo 3 de 3) e abre o app, sem Rota", () => {
    const supervisor = { role: "supervisor" as const, mustChangePassword: false, deviceState: "not_applicable" as const, syncOnlyUntil: undefined };
    const progress: FirstAccessProgress = { ...fresh, needsDevice: false };
    expect(decideEntry({ user: { ...supervisor, mustChangePassword: true }, consent: null, progress: null })).toMatchObject({ step: "password", label: "Passo 2 de 3" });
    expect(decideEntry({ user: supervisor, consent: null, progress })).toMatchObject({ step: "notices", label: "Passo 3 de 3" });
    expect(decideEntry({ user: supervisor, consent: null, progress: markDone(progress, "notices") })).toEqual({ screen: "app" });
  });

  it("Admin, Admin Terceiro e Diretoria não entram na sequência", () => {
    for (const role of ["admin", "admin_terceiro", "diretoria"] as const) {
      expect(roleHasFirstAccess(role)).toBe(false);
      expect(decideEntry({ user: { role, mustChangePassword: true, deviceState: "not_applicable", syncOnlyUntil: undefined }, consent: null, progress: fresh })).toEqual({ screen: "app" });
    }
  });
});

describe("passos e progresso", () => {
  it("depois de uma redefinição de senha o que já foi respondido sobre avisos não volta", () => {
    const previous = markDone(fresh, "notices");
    const restarted = startProgress(previous, { role: "promotor", deviceState: "bound" });
    expect(restarted).toEqual({ needsDevice: false, deviceDone: false, termSeen: false, noticesDone: true, finished: false });
    expect(visibleSteps("promotor", restarted)).toEqual(["password", "term"]);
    expect(stepLabel("promotor", restarted, "term")).toBe("Passo 3 de 3");
  });

  it("um primeiro acesso novo só inclui o Aparelho quando o vínculo nasce na troca da senha", () => {
    expect(startProgress(null, { role: "promotor", deviceState: "pending_bind" }).needsDevice).toBe(true);
    expect(startProgress(null, { role: "promotor", deviceState: "bound" }).needsDevice).toBe(false);
    expect(stepPosition("promotor_terceiro", null, "notices")).toEqual({ position: 4, total: 4 });
  });

  it("o progresso é guardado por usuário e retoma depois de fechar o app", () => {
    const storage = createMemoryStorage();
    expect(loadProgress(storage, "u1")).toBeNull();
    expect(saveProgress(storage, "u1", markDone(fresh, "device"))).toBe(true);
    expect(loadProgress(storage, "u1")).toMatchObject({ needsDevice: true, deviceDone: true, noticesDone: false });
    expect(loadProgress(storage, "u2")).toBeNull();
  });

  it("progresso corrompido ou de outro formato vira 'sem progresso'", () => {
    const storage = createMemoryStorage();
    storage.setItem(progressKey("u1"), "{nao é json");
    expect(loadProgress(storage, "u1")).toBeNull();
    storage.setItem(progressKey("u1"), "42");
    expect(loadProgress(storage, "u1")).toBeNull();
    storage.setItem(progressKey("u1"), JSON.stringify({ needsDevice: "sim", finished: true }));
    expect(loadProgress(storage, "u1")).toEqual({ needsDevice: false, deviceDone: false, termSeen: false, noticesDone: false, finished: true });
  });

  it("armazenamento cheio não derruba: saveProgress devolve false", () => {
    const full = { getItem: () => null, removeItem: () => undefined, setItem: () => { throw new Error("cheio"); } };
    expect(saveProgress(full, "u1", fresh)).toBe(false);
  });

  it("marcar a etapa de senha não muda nada", () => {
    expect(markDone(fresh, "password")).toEqual(fresh);
  });
});

describe("aguardando liberação", () => {
  it("só a recusa de Aparelho não liberado vira a tela de espera, com o código normalizado", () => {
    expect(releaseWaitFrom({ code: "device_not_authorized", payload: { deviceCode: "a1b2c3" } })).toEqual({ deviceCode: "A1B2C3" });
    expect(releaseWaitFrom({ code: "device_not_authorized", payload: { deviceCode: "curto" } })).toEqual({ deviceCode: null });
    expect(releaseWaitFrom({ code: "device_not_authorized", payload: null })).toEqual({ deviceCode: null });
    expect(releaseWaitFrom({ code: "device_id_required", payload: { deviceCode: "A1B2C3" } })).toBeNull();
    expect(releaseWaitFrom(null)).toBeNull();
  });

  it("o código aparece em dois grupos de 3 para ler por telefone", () => {
    expect(groupDeviceCode("A1B2C3")).toBe("A1B 2C3");
    expect(groupDeviceCode("XY")).toBe("XY");
  });
});

describe("avisos", () => {
  it("enquanto a assinatura de avisos não existe, o passo responde 'indisponível' e não bloqueia", async () => {
    await expect(activateNotices()).resolves.toEqual({ kind: "unavailable" });
  });
});
