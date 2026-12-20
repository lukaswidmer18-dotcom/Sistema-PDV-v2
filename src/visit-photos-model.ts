/**
 * Modelo das fotos da Visita no cliente: o formato que `GET /api/visits/:id/photos` devolve e a conta do que ainda falta
 * para encerrar. Fica fora do React para ser testado sem navegador.
 *
 * A conta espelha a regra do servidor (`PATCH /visits/:id/finish`): só vale foto confirmada pelo servidor, e só
 * itens ativos e obrigatórios bloqueiam o encerramento. Foto que ainda não subiu também bloqueia aqui, porque depois do
 * encerramento o servidor recusa novos envios (409) e a foto se perderia.
 *
 * Itens que se respondem (Sim/Não, texto, escolha) entram na mesma conta; quando a resposta exige foto, a foto e a resposta
 * andam juntas: responder pede a foto (também no item opcional) e foto sem resposta não fica solta. A resposta guardada no aparelho esperando
 * sinal já conta como respondida: o envio guardado sai antes do encerramento (a caixa de saída manda os registros primeiro).
 */
import type { PhotoKind } from "./photo-domain";
import { PHOTO_REQUIRED_MESSAGE, PHOTO_WITHOUT_ANSWER_MESSAGE } from "./visit-domain";

export type ChecklistItemView = {
  id: string;
  position: number;
  label: string;
  answer_type: string;
  required: number | boolean;
  min_photos: number | null;
  max_photos: number | null;
  photo_required: number | boolean;
  active: number | boolean;
  /** Opções da múltipla escolha; ausente em respostas antigas do servidor. */
  choices?: string[] | null;
};

/** Resposta já gravada no servidor para um item do Checklist. */
export type ServerAnswer = { itemId: string; answer: unknown; answeredAt: string };

/** Tipos que o app do Promotor já sabe responder: os quatro tipos de item, a Foto vindo pelas etapas de foto. */
export const ANSWERABLE_TYPES: readonly string[] = ["yes_no", "text", "multiple_choice"];

export type ServerPhoto = {
  id: string;
  kind: PhotoKind;
  checklistItemId: string | null;
  byteSize: number;
  sha256: string;
  capturedAt: string;
  createdAt: string;
  clientId: string | null;
  /** Ausente em respostas antigas do servidor, que só listavam fotos com bytes. */
  bytesReceived?: boolean;
};

export type VisitPhotosSnapshot = {
  visit: { id: string; status: string };
  checklist: { id: string; version: number; items: ChecklistItemView[] } | null;
  photos: ServerPhoto[];
  /** Fotos registradas cujos bytes ainda não chegaram (não se abrem). Ausente em respostas antigas. */
  waitingPhotos?: ServerPhoto[];
  /** Respostas gravadas (uma por item). Ausente em respostas antigas do servidor. */
  answers?: ServerAnswer[];
  /** Fotos que passaram dos 12 meses: só o registro existe. Ausente em respostas antigas. */
  expiredPhotos?: { id: string; kind: PhotoKind; checklistItemId: string | null; capturedAt: string }[];
  removedCount: number;
};

export type PendingState = "queued" | "uploading" | "failed" | "rejected";

export type PendingPhoto = {
  clientId: string;
  kind: PhotoKind;
  checklistItemId: string | null;
  state: PendingState;
  message: string | null;
};

export type StepProgress = {
  /** "facade" ou o id do item. */
  key: string;
  /** Posição do item no Checklist (a fachada vem antes de todos). */
  position: number;
  kind: PhotoKind;
  checklistItemId: string | null;
  label: string;
  required: boolean;
  min: number;
  max: number;
  confirmed: number;
  waiting: number;
  locked: boolean;
  /** Já tem o mínimo de fotos confirmadas. */
  complete: boolean;
  /** Ainda cabe mais uma foto (confirmada e em espera somam). */
  canAdd: boolean;
};

/** Etapa de um item respondido sem foto (Sim/Não). */
export type AnswerStepProgress = {
  key: string;
  itemId: string;
  position: number;
  type: string;
  label: string;
  /** Opções da múltipla escolha, na ordem do Admin; vazio nos outros tipos. */
  choices: string[];
  required: boolean;
  /** O app sabe responder este tipo; se não, a etapa só avisa. */
  supported: boolean;
  locked: boolean;
  answered: boolean;
  value: unknown;
  /** A resposta está guardada no aparelho, esperando para ser enviada. */
  queued: boolean;
  /** A foto que a resposta exige (uma só); null quando o item não a exige. */
  photo: StepProgress | null;
};

export type VisitProgress = {
  hasChecklist: boolean;
  facade: StepProgress;
  items: StepProgress[];
  /** Itens respondidos sem foto, ativos, na ordem do Checklist. */
  answerItems: AnswerStepProgress[];
  /** O que falta para encerrar, em português, na ordem em que o Promotor deve fazer. */
  missing: string[];
  ready: boolean;
};

export const FACADE_LABEL = "Foto da fachada";

/** Respostas guardadas no aparelho (caixa de saída) por item: o que o Promotor respondeu e o servidor ainda não confirmou. */
export type QueuedAnswers = Readonly<Record<string, unknown>>;

function flag(value: number | boolean | null | undefined): boolean {
  return value === true || value === 1;
}

function countFor(photos: readonly { kind: PhotoKind; checklistItemId: string | null }[], kind: PhotoKind, itemId: string | null): number {
  return photos.filter((photo) => photo.kind === kind && photo.checklistItemId === itemId).length;
}

function plural(count: number): string {
  return count === 1 ? "foto" : "fotos";
}

/** Itens do checklist que aceitam foto e estão ativos, na ordem de exibição. */
export function activePhotoItems(items: readonly ChecklistItemView[]): ChecklistItemView[] {
  return items.filter((item) => item.answer_type === "photo" && flag(item.active)).slice().sort((a, b) => a.position - b.position);
}

function itemLimits(item: ChecklistItemView): { required: boolean; min: number; max: number } {
  const required = flag(item.required);
  const min = Math.max(item.min_photos ?? 0, required ? 1 : 0);
  const max = Math.max(item.max_photos ?? min, min, 1);
  return { required, min, max };
}

/** Itens ativos que não são Foto (respondidos sem foto), na ordem de exibição. */
export function activeAnswerItems(items: readonly ChecklistItemView[]): ChecklistItemView[] {
  return items.filter((item) => item.answer_type !== "photo" && flag(item.active)).slice().sort((a, b) => a.position - b.position);
}

/** A foto que a resposta exige: uma foto, no mesmo item, só vale (e é exigida) se há resposta. */
function answerPhotoStep(item: ChecklistItemView, photos: readonly ServerPhoto[], pending: readonly PendingPhoto[], answered: boolean, locked: boolean): StepProgress {
  const confirmed = countFor(photos, "checklist", item.id);
  const waiting = countFor(pending, "checklist", item.id);
  return {
    key: item.id, position: item.position, kind: "checklist", checklistItemId: item.id, label: item.label, required: answered || flag(item.required), min: 1, max: 1,
    confirmed, waiting, locked, complete: confirmed >= 1, canAdd: confirmed + waiting < 1,
  };
}

/** O que falta no vínculo entre a resposta e a foto que ela exige, em texto; null quando está em ordem. */
function photoPairingMissing(step: AnswerStepProgress): string | null {
  const photo = step.photo;
  if (!photo || !step.supported) return null;
  if (step.answered && !photo.complete && photo.waiting === 0) return `${step.label}: ${PHOTO_REQUIRED_MESSAGE}`;
  if (!step.answered && photo.confirmed >= 1) return `${step.label}: ${PHOTO_WITHOUT_ANSWER_MESSAGE}`;
  return null;
}

/** O app responde o tipo; a múltipla escolha também precisa chegar com as opções (resposta antiga do servidor não as traz). */
function isAnswerable(item: ChecklistItemView): boolean {
  if (!ANSWERABLE_TYPES.includes(item.answer_type)) return false;
  return item.answer_type !== "multiple_choice" || (item.choices?.length ?? 0) >= 2;
}

export function buildProgress(snapshot: VisitPhotosSnapshot, pending: readonly PendingPhoto[], queuedAnswers: QueuedAnswers = {}): VisitProgress {
  const hasChecklist = snapshot.checklist !== null;
  const facadeConfirmed = countFor(snapshot.photos, "facade", null);
  const facadeWaiting = countFor(pending, "facade", null);
  const facade: StepProgress = {
    key: "facade", position: 0, kind: "facade", checklistItemId: null, label: FACADE_LABEL, required: hasChecklist, min: 1, max: 1,
    confirmed: facadeConfirmed, waiting: facadeWaiting, locked: false,
    complete: facadeConfirmed >= 1, canAdd: facadeConfirmed + facadeWaiting < 1,
  };
  const unlocked = facadeConfirmed >= 1;
  const items = snapshot.checklist ? activePhotoItems(snapshot.checklist.items).map((item): StepProgress => {
    const limits = itemLimits(item);
    const confirmed = countFor(snapshot.photos, "checklist", item.id);
    const waiting = countFor(pending, "checklist", item.id);
    return {
      key: item.id, position: item.position, kind: "checklist", checklistItemId: item.id, label: item.label, required: limits.required, min: limits.min, max: limits.max,
      confirmed, waiting, locked: !unlocked, complete: confirmed >= limits.min, canAdd: confirmed + waiting < limits.max,
    };
  }) : [];

  const serverAnswers = new Map((snapshot.answers ?? []).map((entry) => [entry.itemId, entry.answer]));
  const answerItems = snapshot.checklist ? activeAnswerItems(snapshot.checklist.items).map((item): AnswerStepProgress => {
    const queued = Object.prototype.hasOwnProperty.call(queuedAnswers, item.id);
    const value = queued ? queuedAnswers[item.id] : serverAnswers.get(item.id);
    const answered = value !== undefined && value !== null;
    const photo = flag(item.photo_required) ? answerPhotoStep(item, snapshot.photos, pending, answered, !unlocked) : null;
    return {
      key: item.id, itemId: item.id, position: item.position, type: item.answer_type, label: item.label, choices: item.choices ?? [], required: flag(item.required),
      supported: isAnswerable(item), locked: !unlocked, answered, value, queued, photo,
    };
  }) : [];

  const missing: string[] = [];
  if (hasChecklist) {
    if (!facade.complete) missing.push(facadeWaiting > 0 ? `${FACADE_LABEL} (ainda não enviada)` : FACADE_LABEL);
    const ordered = [...items.map((item) => ({ position: item.position, step: item })), ...answerItems.map((item) => ({ position: item.position, step: item }))]
      .sort((a, b) => a.position - b.position);
    for (const { step } of ordered) {
      if ("answered" in step) {
        if (step.required && !step.supported) missing.push(`${step.label}: este tipo de item ainda não pode ser respondido neste aparelho`);
        else if (step.required && !step.answered) missing.push(`${step.label}: sem resposta`);
        const pairing = photoPairingMissing(step);
        // Obrigatório e sem resposta já diz "sem resposta"; o vínculo com a foto só se cobra de quem respondeu ou de quem deixou foto solta.
        if (pairing && !(step.required && !step.answered)) missing.push(pairing);
      } else if (step.required && !step.complete) missing.push(`${step.label}: ${step.confirmed} de ${step.min} ${plural(step.min)}`);
    }
  }
  if (pending.length > 0) {
    missing.push(`${pending.length} ${plural(pending.length)} ainda não ${pending.length === 1 ? "foi enviada" : "foram enviadas"}`);
  }
  return { hasChecklist, facade, items, answerItems, missing, ready: missing.length === 0 };
}

/** Texto curto de progresso do item, por exemplo "1/2 fotos". */
export function progressLabel(step: StepProgress): string {
  const target = step.min > 0 ? step.min : step.max;
  return `${step.confirmed}/${target} ${plural(target)}`;
}

/** Respostas de Checklist guardadas na caixa de saída para esta Visita, por item (a mais recente de cada item). */
export function queuedAnswersFor(items: readonly { kind: string; visitId: string; createdAt: string; payload: Record<string, unknown> }[], visitId: string): QueuedAnswers {
  const result: Record<string, unknown> = {};
  const ordered = items.filter((item) => item.kind === "checklist-answer" && item.visitId === visitId && typeof item.payload.itemId === "string")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const item of ordered) result[item.payload.itemId as string] = item.payload.answer;
  return result;
}

/** A resposta em português para a tela: "Sim", "Não" ou o texto; vazio vira "Sem resposta". */
export function describeAnswer(value: unknown): string {
  if (value === true) return "Sim";
  if (value === false) return "Não";
  if (typeof value === "string" && value.trim()) return value;
  return "Sem resposta";
}
