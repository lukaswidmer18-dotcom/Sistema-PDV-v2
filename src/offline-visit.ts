/**
 * Visita que começou ou terminou neste aparelho e ainda não chegou ao servidor (spec fila-offline, ticket 06, parte 4b). Lógica pura.
 *
 * O início da Visita é um fato da fila (`visit-start`); nele `visitId` é o UUID da Visita que o aparelho gerou. Enquanto o servidor não
 * confirmou, a tela mostra o que a fila diz: a Visita aparece em andamento (com o Checklist e os Produtos do pacote) e, se o Promotor a
 * encerrou, aparece encerrada, com o envio pendente à vista no Histórico. O "fora da rota" e a "fora de ordem" são decididos aqui, no
 * aparelho, pela mesma regra do servidor (`classifyStart`) e pelas paradas que o pacote levou.
 */
import type { FieldChecklistItem, FieldPackage, FieldRoute, FieldVisit } from "./field-package";
import { PACKAGE_MAX_AGE_MS, packageAgeLabel } from "./package-age";
import type { PendingItem } from "./promoter-drafts";
import { completedPdvIds, routesForDay } from "./promoter-logic";
import { classifyStart, justificationLengthOk, justificationRequiredMessage, type StartJustificationKind, type StartPlacement } from "./route-order";
import type { ChecklistItemView, VisitPhotosSnapshot } from "./visit-photos-model";
import { localDateInTimeZone } from "./visit-domain";

export const VISIT_STARTED_OFFLINE_NOTICE = "Visita iniciada neste aparelho. O início será enviado quando houver conexão.";
export const VISIT_START_PENDING_NOTE = "O início desta Visita ainda não chegou ao servidor. Ele é enviado sozinho quando houver conexão; fotos e registros seguem na ordem.";

/** Registro que ainda vale para a tela: o recusado de vez não descreve mais o que aconteceu (a pessoa vê o motivo em Envios). */
const counts = (item: PendingItem): boolean => !item.rejected;

const numberOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

export type VisitStartInput = {
  /** Versão do pacote que está no aparelho; `null` sem pacote (ou pacote salvo por versão antiga do app). */
  packageId: string | null;
  packageGeneratedAt: string | null;
  now: Date;
  timeZone: string;
};
export type VisitStartDecision = { allowed: boolean; reason: string };

/**
 * Iniciar Visita sem conexão: o pacote do aparelho precisa ter versão (a Visita a leva ao servidor) e ter sido baixado há no máximo 2 dias,
 * a mesma idade que vale para a Jornada. Com conexão, o servidor decide.
 */
export function canStartVisitOffline(input: VisitStartInput): VisitStartDecision {
  if (!input.packageId || !input.packageGeneratedAt || Number.isNaN(Date.parse(input.packageGeneratedAt))) {
    return { allowed: false, reason: "Sem conexão e sem a Rota salva neste aparelho. Conecte-se à internet para iniciar a Visita." };
  }
  if (input.now.getTime() - Date.parse(input.packageGeneratedAt) > PACKAGE_MAX_AGE_MS) {
    return { allowed: false, reason: `${packageAgeLabel(input.packageGeneratedAt, input.timeZone)} é antiga demais para iniciar a Visita sem conexão. Conecte-se à internet para atualizar.` };
  }
  return { allowed: true, reason: "" };
}

/** Onde o PDV cai na Rota de hoje do pacote: na ordem, fora de ordem ou fora da Rota. Mesma regra do servidor, sobre as paradas que o pacote levou. */
export function placeStart(pdvId: string, routes: readonly FieldRoute[], visits: readonly FieldVisit[], today: string, timeZone: string): StartPlacement {
  const done = completedPdvIds(visits, today, timeZone);
  const stops = [...routesForDay(routes, today)]
    .sort((a, b) => a.order_index - b.order_index)
    .map((route) => ({ routeStopId: route.id, pdvId: route.pdv_id, pdvName: route.pdv_name, completed: done.has(route.pdv_id) }));
  return classifyStart(pdvId, stops);
}

export type LocalStartCheck = { status: "ok" } | { status: "ask"; kind: StartJustificationKind } | { status: "invalid"; message: string };

/** Sair da ordem ou da Rota pede justificativa (nunca bloqueia): sem ela a janela abre; com ela fora do tamanho, a janela mostra o motivo. */
export function checkLocalStart(placement: StartPlacement, justification: string): LocalStartCheck {
  if (placement.kind === "in_order") return { status: "ok" };
  if (!justification) return { status: "ask", kind: placement.kind };
  if (!justificationLengthOk(justification)) return { status: "invalid", message: justificationRequiredMessage(placement) };
  return { status: "ok" };
}

export type LocalVisitContext = {
  pdvs: ReadonlyArray<{ id: string; name: string; clifor: string }>;
  promoterName: string;
  timeZone: string;
};

/** A Visita que o início guardado descreve. O dia local sai do instante do fato no fuso da Região do pacote. */
export function localVisitOf(start: PendingItem, context: LocalVisitContext): FieldVisit {
  const pdvId = typeof start.payload.pdvId === "string" ? start.payload.pdvId : "";
  const pdv = context.pdvs.find((entry) => entry.id === pdvId);
  return {
    id: start.visitId,
    pdv_id: pdvId,
    status: "IN_PROGRESS",
    started_at: start.createdAt,
    completed_at: null,
    promoter_name: context.promoterName,
    pdv_name: pdv?.name ?? "PDV",
    clifor: pdv?.clifor ?? "",
    boxes_generated: null,
    sequence_justification: textOrNull(start.payload.justification),
    local_date: localDateInTimeZone(start.createdAt, context.timeZone),
  };
}

/** O encerramento guardado vale na tela como Visita encerrada (o Promotor pode seguir para a próxima); recusado de vez, a Visita volta a ficar aberta. */
function withClosing(visit: FieldVisit, closing: PendingItem | undefined): FieldVisit {
  if (!closing || visit.status !== "IN_PROGRESS") return visit;
  if (closing.kind === "finish") {
    return {
      ...visit, status: "COMPLETED", completed_at: closing.createdAt, boxes_generated: numberOrNull(closing.payload.boxesGenerated),
      end_latitude: numberOrNull(closing.payload.latitude), end_longitude: numberOrNull(closing.payload.longitude), end_accuracy: numberOrNull(closing.payload.accuracy),
    };
  }
  return { ...visit, status: "INCOMPLETE", completed_at: closing.createdAt, incomplete_reason: textOrNull(closing.payload.reason) };
}

const VISIT_FACT_KINDS: ReadonlySet<string> = new Set(["visit-start", "finish", "incomplete"]);
/** Fatos que mudam o que a tela mostra de Jornada e Visita; ao saírem da fila ficam valendo na tela até a releitura do servidor. */
const SETTLING_KINDS: ReadonlySet<string> = new Set(["journey-start", "journey-finish", ...VISIT_FACT_KINDS]);

/** Há início ou encerramento de Visita guardado e ainda não enviado (de qualquer Visita, ou só da pedida). */
export const hasVisitFactPending = (items: readonly PendingItem[], visitId?: string): boolean =>
  items.some((item) => VISIT_FACT_KINDS.has(item.kind) && counts(item) && (visitId === undefined || item.visitId === visitId));

/** Os ids das Visitas que têm fato guardado: o que elas têm no aparelho (rascunhos) não pode ser apagado pela releitura da Rota. */
export const visitIdsWithPendingFacts = (items: readonly PendingItem[]): string[] =>
  [...new Set(items.filter((item) => VISIT_FACT_KINDS.has(item.kind) && counts(item)).map((item) => item.visitId))];

/** Fatos de Jornada e Visita que estavam a caminho e saíram da fila (o servidor os recebeu). Recusados e "com problema" não contam: continuam na fila ou foram dispensados. */
export function leftTheQueue(previous: readonly PendingItem[], current: readonly PendingItem[]): PendingItem[] {
  const still = new Set(current.map((item) => item.id));
  return previous.filter((item) => SETTLING_KINDS.has(item.kind) && !item.rejected && !item.problem && !still.has(item.id));
}

/** Início ou encerramento de Visita que o servidor recusou, ou que parou de ser enviado: a Visita na tela não bate com o servidor e a pessoa precisa saber. */
export function visitProblemNotice(items: readonly PendingItem[]): string {
  const stuck = [...items].reverse().find((item) => VISIT_FACT_KINDS.has(item.kind) && (item.rejected === true || item.problem === true));
  if (!stuck) return "";
  if (stuck.rejected) return `O servidor recusou "${stuck.label}": ${stuck.error ?? "motivo não informado"}. Veja em Envios.`;
  return `"${stuck.label}" parou de ser enviado e precisa de atenção. Veja em Envios.`;
}

export type VisitsView = {
  visits: FieldVisit[];
  active: FieldVisit | null;
  /** Visitas que só existem neste aparelho: o servidor ainda não conhece, então o que se faz nelas vai pela fila, depois do início. */
  startPendingIds: ReadonlySet<string>;
};

/** As Visitas que a tela mostra: as do servidor e as que a fila diz ter começado, com o encerramento guardado aplicado. */
export function overlayVisits(serverVisits: readonly FieldVisit[], items: readonly PendingItem[], context: LocalVisitContext): VisitsView {
  const live = items.filter(counts);
  const closings = new Map<string, PendingItem>();
  for (const item of live) if (item.kind === "finish" || item.kind === "incomplete") closings.set(item.visitId, item);
  const known = new Set(serverVisits.map((visit) => visit.id));
  const starts = live.filter((item) => item.kind === "visit-start" && !known.has(item.visitId));
  const startPendingIds = new Set(starts.map((item) => item.visitId));
  const local = [...starts].reverse().map((start) => withClosing(localVisitOf(start, context), closings.get(start.visitId)));
  const visits = [...local, ...serverVisits.map((visit) => withClosing(visit, closings.get(visit.id)))];
  // Se mais de uma estiver aberta (uma reaberta porque o encerramento foi recusado), vale a mais antiga: é a que o servidor ainda tem aberta.
  const open = visits.filter((visit) => visit.status === "IN_PROGRESS").sort((a, b) => instantOf(a.started_at) - instantOf(b.started_at));
  return { visits, active: open[0] ?? null, startPendingIds };
}

/** `started_at` vem do servidor como "AAAA-MM-DD hh:mm:ss" (UTC) ou, no aparelho, como ISO. */
const instantOf = (value: string): number => {
  const parsed = Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
  return Number.isFinite(parsed) ? parsed : 0;
};

function choicesOf(item: FieldChecklistItem): string[] | null {
  if (!item.choices_json) return null;
  try {
    const parsed: unknown = JSON.parse(item.choices_json);
    return Array.isArray(parsed) ? parsed.filter((choice): choice is string => typeof choice === "string") : null;
  } catch {
    return null;
  }
}

/** As etapas da Visita local: o Checklist que o pacote levou, sem fotos nem respostas (nada chegou ao servidor ainda). Serve de cópia para a tela abrir sem rede. */
export function localChecklistSnapshot(visitId: string, checklist: FieldPackage["checklist"]): VisitPhotosSnapshot {
  const items: ChecklistItemView[] = (checklist?.items ?? []).map((item) => ({
    id: item.id, position: item.position, label: item.label, answer_type: item.answer_type, required: item.required,
    min_photos: item.min_photos, max_photos: item.max_photos, photo_required: item.photo_required, active: 1, choices: choicesOf(item),
  }));
  return {
    visit: { id: visitId, status: "IN_PROGRESS" },
    checklist: checklist ? { id: checklist.id, version: checklist.version, items } : null,
    photos: [],
    waitingPhotos: [],
    answers: [],
    expiredPhotos: [],
    removedCount: 0,
  };
}
