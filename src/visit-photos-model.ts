/**
 * Modelo das fotos da Visita no cliente: o formato que `GET /api/visits/:id/photos` devolve e a conta do que ainda falta
 * para encerrar. Fica fora do React para ser testado sem navegador.
 *
 * A conta espelha a regra do servidor (`PATCH /visits/:id/finish`): só vale foto confirmada pelo servidor, e só
 * itens ativos e obrigatórios bloqueiam o encerramento. Foto que ainda não subiu também bloqueia aqui, porque depois do
 * encerramento o servidor recusa novos envios (409) e a foto se perderia.
 */
import type { PhotoKind } from "./photo-domain";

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
};

export type ServerPhoto = {
  id: string;
  kind: PhotoKind;
  checklistItemId: string | null;
  byteSize: number;
  sha256: string;
  capturedAt: string;
  createdAt: string;
  clientId: string | null;
};

export type VisitPhotosSnapshot = {
  visit: { id: string; status: string };
  checklist: { id: string; version: number; items: ChecklistItemView[] } | null;
  photos: ServerPhoto[];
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

export type VisitProgress = {
  hasChecklist: boolean;
  facade: StepProgress;
  items: StepProgress[];
  /** O que falta para encerrar, em português, na ordem em que o Promotor deve fazer. */
  missing: string[];
  ready: boolean;
};

export const FACADE_LABEL = "Foto da fachada";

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

export function buildProgress(snapshot: VisitPhotosSnapshot, pending: readonly PendingPhoto[]): VisitProgress {
  const hasChecklist = snapshot.checklist !== null;
  const facadeConfirmed = countFor(snapshot.photos, "facade", null);
  const facadeWaiting = countFor(pending, "facade", null);
  const facade: StepProgress = {
    key: "facade", kind: "facade", checklistItemId: null, label: FACADE_LABEL, required: hasChecklist, min: 1, max: 1,
    confirmed: facadeConfirmed, waiting: facadeWaiting, locked: false,
    complete: facadeConfirmed >= 1, canAdd: facadeConfirmed + facadeWaiting < 1,
  };
  const unlocked = facadeConfirmed >= 1;
  const items = snapshot.checklist ? activePhotoItems(snapshot.checklist.items).map((item): StepProgress => {
    const limits = itemLimits(item);
    const confirmed = countFor(snapshot.photos, "checklist", item.id);
    const waiting = countFor(pending, "checklist", item.id);
    return {
      key: item.id, kind: "checklist", checklistItemId: item.id, label: item.label, required: limits.required, min: limits.min, max: limits.max,
      confirmed, waiting, locked: !unlocked, complete: confirmed >= limits.min, canAdd: confirmed + waiting < limits.max,
    };
  }) : [];

  const missing: string[] = [];
  if (hasChecklist) {
    if (!facade.complete) missing.push(facadeWaiting > 0 ? `${FACADE_LABEL} (ainda não enviada)` : FACADE_LABEL);
    for (const item of items) {
      if (item.required && !item.complete) missing.push(`${item.label}: ${item.confirmed} de ${item.min} ${plural(item.min)}`);
    }
  }
  if (pending.length > 0) {
    missing.push(`${pending.length} ${plural(pending.length)} ainda não ${pending.length === 1 ? "foi enviada" : "foram enviadas"}`);
  }
  return { hasChecklist, facade, items, missing, ready: missing.length === 0 };
}

/** Texto curto de progresso do item, por exemplo "1/2 fotos". */
export function progressLabel(step: StepProgress): string {
  const target = step.min > 0 ? step.min : step.max;
  return `${step.confirmed}/${target} ${plural(target)}`;
}
