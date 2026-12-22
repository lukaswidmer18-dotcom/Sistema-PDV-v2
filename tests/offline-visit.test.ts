import { describe, expect, it } from "vitest";
import type { FieldPackage, FieldRoute, FieldVisit } from "../src/field-package";
import {
  canStartVisitOffline, checkLocalStart, hasVisitFactPending, leftTheQueue, localChecklistSnapshot, localVisitOf, overlayVisits, placeStart,
  visitIdsWithPendingFacts, visitProblemNotice, type LocalVisitContext,
} from "../src/offline-visit";
import type { PendingItem } from "../src/promoter-drafts";
import { buildProgress } from "../src/visit-photos-model";

const TZ = "America/Sao_Paulo";
const TODAY = "2026-12-22";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const V1 = "11111111-1111-4111-8111-111111111111";
const V2 = "22222222-2222-4222-8222-222222222222";
const context: LocalVisitContext = {
  pdvs: [{ id: A, name: "Mercado A", clifor: "100" }, { id: B, name: "Mercado B", clifor: "200" }],
  promoterName: "Ana",
  timeZone: TZ,
};

let n = 0;
const item = (overrides: Partial<PendingItem> & Pick<PendingItem, "kind" | "visitId">): PendingItem => {
  n += 1;
  return { id: `r${n}`, createdAt: "2026-12-22T12:40:00.000Z", label: "Envio", payload: {}, attempts: 0, ...overrides };
};
const start = (visitId = V1, pdvId = A, overrides: Partial<PendingItem> = {}) => item({ kind: "visit-start", visitId, payload: { pdvId, justification: "", packageId: "p1" }, ...overrides });
const route = (id: string, pdvId: string, pdvName: string, order: number, day = TODAY): FieldRoute => ({
  id, route_date: day, promoter_id: "u1", promoter_name: "Ana", pdv_id: pdvId, pdv_name: pdvName, clifor: "1", order_index: order,
});
const visit = (overrides: Partial<FieldVisit> = {}): FieldVisit => ({
  id: "srv", pdv_id: A, status: "IN_PROGRESS", started_at: "2026-12-22 12:00:00", completed_at: null, promoter_name: "Ana", pdv_name: "Mercado A",
  clifor: "100", boxes_generated: null, sequence_justification: null, local_date: TODAY, ...overrides,
});

describe("iniciar Visita sem conexão: o pacote do aparelho", () => {
  const now = new Date("2026-12-22T15:00:00.000Z");
  const input = { packageId: "p1", packageGeneratedAt: "2026-12-22T10:00:00.000Z", now, timeZone: TZ };

  it("pacote com versão e de até 2 dias serve", () => {
    expect(canStartVisitOffline(input)).toEqual({ allowed: true, reason: "" });
    expect(canStartVisitOffline({ ...input, packageGeneratedAt: "2026-12-20T15:00:00.000Z" }).allowed).toBe(true);
  });

  it("sem pacote, ou pacote de versão antiga do app (sem packageId), pede conexão", () => {
    expect(canStartVisitOffline({ ...input, packageGeneratedAt: null }).allowed).toBe(false);
    const noId = canStartVisitOffline({ ...input, packageId: null });
    expect(noId.allowed).toBe(false);
    expect(noId.reason).toMatch(/Conecte-se/);
  });

  it("exatos 2 dias ainda servem; um minuto a mais não", () => {
    expect(canStartVisitOffline({ ...input, packageGeneratedAt: new Date(now.getTime() - 2 * 24 * 3_600_000).toISOString() }).allowed).toBe(true);
    expect(canStartVisitOffline({ ...input, packageGeneratedAt: new Date(now.getTime() - 2 * 24 * 3_600_000 - 60_000).toISOString() }).allowed).toBe(false);
  });

  it("pacote com mais de 2 dias é antigo demais e a mensagem diz de quando ele é", () => {
    const old = canStartVisitOffline({ ...input, packageGeneratedAt: "2026-12-19T10:00:00.000Z" });
    expect(old.allowed).toBe(false);
    expect(old.reason).toContain("Rota de 19/12");
  });
});

describe("fora da rota e fora de ordem decididos no aparelho", () => {
  const routes = [route("s2", B, "Mercado B", 2), route("s1", A, "Mercado A", 1), route("old", A, "Mercado A", 1, "2026-12-21")];

  it("o primeiro PDV ainda sem Visita completa está na ordem, mesmo com as paradas fora de ordem no pacote", () => {
    expect(placeStart(A, routes, [], TODAY, TZ)).toEqual({ kind: "in_order", routeStopId: "s1" });
  });

  it("pular a parada esperada é fora de ordem e diz qual era a esperada", () => {
    expect(placeStart(B, routes, [], TODAY, TZ)).toMatchObject({ kind: "out_of_order", expectedPdvName: "Mercado A" });
  });

  it("a parada com Visita completa hoje deixa a próxima na ordem; Visita incompleta não conta", () => {
    expect(placeStart(B, routes, [visit({ status: "COMPLETED" })], TODAY, TZ).kind).toBe("in_order");
    expect(placeStart(B, routes, [visit({ status: "INCOMPLETE" })], TODAY, TZ).kind).toBe("out_of_order");
  });

  it("PDV que não está na Rota de hoje do pacote é fora da rota (a Rota de ontem não vale)", () => {
    expect(placeStart("outro", routes, [], TODAY, TZ)).toMatchObject({ kind: "off_route", expectedPdvName: "Mercado A" });
    expect(placeStart(A, [route("old", A, "Mercado A", 1, "2026-12-21")], [], TODAY, TZ).kind).toBe("off_route");
  });

  it("sair da ordem pede justificativa (nunca bloqueia): sem texto abre a janela, texto curto mostra o motivo, texto certo segue", () => {
    const outOfOrder = placeStart(B, routes, [], TODAY, TZ);
    expect(checkLocalStart(outOfOrder, "")).toEqual({ status: "ask", kind: "out_of_order" });
    expect(checkLocalStart(outOfOrder, "curto")).toMatchObject({ status: "invalid", message: expect.stringContaining("justificativa") });
    expect(checkLocalStart(outOfOrder, "O Mercado A estava fechado para inventário.")).toEqual({ status: "ok" });
    expect(checkLocalStart(placeStart("outro", routes, [], TODAY, TZ), "")).toEqual({ status: "ask", kind: "off_route" });
    expect(checkLocalStart(placeStart(A, routes, [], TODAY, TZ), "")).toEqual({ status: "ok" });
  });
});

describe("Visita iniciada neste aparelho", () => {
  it("o início guardado aparece como Visita em andamento, com o PDV, o dia local e a justificativa", () => {
    const local = localVisitOf(start(V1, B, { payload: { pdvId: B, justification: "Mercado A fechado." } }), context);
    expect(local).toMatchObject({ id: V1, pdv_id: B, pdv_name: "Mercado B", clifor: "200", status: "IN_PROGRESS", local_date: TODAY, sequence_justification: "Mercado A fechado.", promoter_name: "Ana" });
    expect(local.sequence_justification).not.toBe("");
  });

  it("sem justificativa o campo fica nulo, e PDV desconhecido não derruba a tela", () => {
    expect(localVisitOf(start(), context).sequence_justification).toBeNull();
    expect(localVisitOf(start(V1, "desconhecido"), context).pdv_name).toBe("PDV");
  });

  it("a Visita local vira a em andamento e conta como ainda não conhecida pelo servidor", () => {
    const view = overlayVisits([], [start()], context);
    expect(view.active?.id).toBe(V1);
    expect([...view.startPendingIds]).toEqual([V1]);
  });

  it("quando o servidor já conhece a Visita (o registro ainda não saiu da fila), vale a do servidor e ela não é mais 'só do aparelho'", () => {
    const view = overlayVisits([visit({ id: V1 })], [start()], context);
    expect(view.visits).toHaveLength(1);
    expect(view.startPendingIds.size).toBe(0);
  });

  it("início recusado de vez não cria Visita na tela", () => {
    expect(overlayVisits([], [start(V1, A, { rejected: true, error: "motivo" })], context)).toMatchObject({ visits: [], active: null });
  });

  it("a mais nova aparece primeiro, antes das do servidor", () => {
    const view = overlayVisits([visit({ id: "srv", status: "COMPLETED" })], [start(V1), start(V2, B, { createdAt: "2026-12-22T14:00:00.000Z" })], context);
    expect(view.visits.map((entry) => entry.id)).toEqual([V2, V1, "srv"]);
  });
});

describe("Visita encerrada neste aparelho", () => {
  it("encerramento guardado fecha a Visita na tela (a do servidor e a local), com caixas e horário do fato", () => {
    const finish = item({ kind: "finish", visitId: V1, createdAt: "2026-12-22T13:10:00.000Z", payload: { boxesGenerated: 3, latitude: -22.9 } });
    const local = overlayVisits([], [start(), finish], context);
    expect(local.active).toBeNull();
    expect(local.visits[0]).toMatchObject({ status: "COMPLETED", boxes_generated: 3, completed_at: "2026-12-22T13:10:00.000Z", end_latitude: -22.9 });

    const server = overlayVisits([visit({ id: V1 })], [item({ kind: "finish", visitId: V1, payload: { boxesGenerated: 0 } })], context);
    expect(server.active).toBeNull();
    expect(server.visits[0].status).toBe("COMPLETED");
  });

  it("'não consegui concluir' guardado fecha como incompleta e leva o motivo", () => {
    const view = overlayVisits([visit({ id: V1 })], [item({ kind: "incomplete", visitId: V1, payload: { reason: "PDV fechado" } })], context);
    expect(view.visits[0]).toMatchObject({ status: "INCOMPLETE", incomplete_reason: "PDV fechado" });
  });

  it("encerramento recusado de vez reabre a Visita na tela", () => {
    const view = overlayVisits([visit({ id: V1 })], [item({ kind: "finish", visitId: V1, rejected: true })], context);
    expect(view.active?.id).toBe(V1);
  });

  it("o encerramento de outra Visita não fecha esta, e Visita já encerrada no servidor não é reaberta nem alterada", () => {
    expect(overlayVisits([visit({ id: V1 })], [item({ kind: "finish", visitId: V2 })], context).active?.id).toBe(V1);
    const done = visit({ id: V1, status: "COMPLETED", boxes_generated: 9 });
    expect(overlayVisits([done], [item({ kind: "incomplete", visitId: V1 })], context).visits[0]).toEqual(done);
  });

  it("depois de encerrar offline o Promotor pode começar a próxima: a primeira já conta como completa para a ordem", () => {
    const view = overlayVisits([], [start(V1, A), item({ kind: "finish", visitId: V1, payload: { boxesGenerated: 1 } })], context);
    const routes = [route("s1", A, "Mercado A", 1), route("s2", B, "Mercado B", 2)];
    expect(placeStart(B, routes, view.visits, TODAY, TZ).kind).toBe("in_order");
  });
});

describe("Visita reaberta e fatos pendentes", () => {
  it("encerramento recusado com a próxima já iniciada: a mais antiga (a que o servidor ainda tem aberta) é a em andamento", () => {
    const view = overlayVisits([visit({ id: V1, started_at: "2026-12-22 12:00:00" })], [item({ kind: "finish", visitId: V1, rejected: true }), start(V2, B, { createdAt: "2026-12-22T14:00:00.000Z" })], context);
    expect(view.visits).toHaveLength(2);
    expect(view.active?.id).toBe(V1);
  });

  it("sabe se há início ou encerramento de Visita a caminho, de qualquer Visita ou de uma só", () => {
    expect(hasVisitFactPending([start()])).toBe(true);
    expect(hasVisitFactPending([item({ kind: "finish", visitId: V1 })], V1)).toBe(true);
    expect(hasVisitFactPending([item({ kind: "finish", visitId: V1 })], V2)).toBe(false);
    expect(hasVisitFactPending([start(V1, A, { rejected: true }), item({ kind: "form-record", visitId: V1 })])).toBe(false);
    expect(hasVisitFactPending([])).toBe(false);
  });

  it("lista as Visitas com fato guardado, sem repetir e sem as recusadas (os rascunhos delas não podem ser apagados)", () => {
    expect(visitIdsWithPendingFacts([start(V1), item({ kind: "finish", visitId: V1 }), start(V2, B, { rejected: true })])).toEqual([V1]);
  });

  it("recusa ou parada de início/encerramento vira aviso com o motivo e o caminho; o resto da fila não", () => {
    expect(visitProblemNotice([start(V1, A, { label: "Início da Visita · Mercado A", rejected: true, error: "Você já tem uma visita em andamento" })]))
      .toMatch(/recusou "Início da Visita · Mercado A": Você já tem uma visita em andamento\. Veja em Envios/);
    expect(visitProblemNotice([item({ kind: "finish", visitId: V1, label: "Encerramento · Mercado A", problem: true })])).toMatch(/parou de ser enviado.*Envios/);
    expect(visitProblemNotice([item({ kind: "form-record", visitId: V1, rejected: true }), start()])).toBe("");
  });

  it("o que saiu da fila porque o servidor recebeu fica segurando a tela; recusado, com problema ou que continua na fila, não", () => {
    const received = start(V1);
    const refused = start(V2, B, { rejected: true });
    const stuck = item({ kind: "finish", visitId: V1, problem: true });
    const staying = item({ kind: "journey-start", visitId: A });
    const photoRecord = item({ kind: "form-record", visitId: V1 });
    const gone = leftTheQueue([received, refused, stuck, staying, photoRecord], [staying]);
    expect(gone.map((entry) => entry.id)).toEqual([received.id]);
    expect(leftTheQueue([], [received])).toEqual([]);
  });
});

describe("etapas da Visita local", () => {
  const checklist: NonNullable<FieldPackage["checklist"]> = {
    id: "ver-1", version: 4,
    items: [
      { id: "i1", position: 1, label: "Gôndola", answer_type: "photo", required: 1, min_photos: 1, max_photos: 3, choices_json: null, photo_required: 1 },
      { id: "i2", position: 2, label: "Tem ponta de gôndola?", answer_type: "yes_no", required: 1, min_photos: null, max_photos: null, choices_json: null, photo_required: 0 },
      { id: "i3", position: 3, label: "Cor", answer_type: "multiple_choice", required: 0, min_photos: null, max_photos: null, choices_json: "[\"Verde\",\"Azul\"]", photo_required: 0 },
    ],
  };

  it("leva o Checklist do pacote, com os itens ativos, e as opções da múltipla escolha", () => {
    const snapshot = localChecklistSnapshot(V1, checklist);
    expect(snapshot.visit).toEqual({ id: V1, status: "IN_PROGRESS" });
    expect(snapshot.checklist).toMatchObject({ id: "ver-1", version: 4 });
    expect(snapshot.checklist?.items.map((entry) => entry.id)).toEqual(["i1", "i2", "i3"]);
    expect(snapshot.checklist?.items[2].choices).toEqual(["Verde", "Azul"]);
    expect(snapshot.checklist?.items.every((entry) => entry.active === 1)).toBe(true);
    expect(snapshot.photos).toEqual([]);
    expect(snapshot.answers).toEqual([]);
  });

  it("opções ilegíveis não derrubam a tela", () => {
    const broken = { ...checklist, items: [{ ...checklist.items[2], choices_json: "{não é lista" }] };
    expect(localChecklistSnapshot(V1, broken).checklist?.items[0].choices).toBeNull();
  });

  it("pacote sem Checklist publicado vira Visita sem etapas (conclusão simples)", () => {
    expect(localChecklistSnapshot(V1, null).checklist).toBeNull();
  });

  it("a conta do que falta funciona sobre as etapas locais: fachada e itens obrigatórios pendentes", () => {
    const progress = buildProgress(localChecklistSnapshot(V1, checklist), [], {});
    expect(progress.ready).toBe(false);
    expect(progress.missing.length).toBeGreaterThan(0);
  });
});
