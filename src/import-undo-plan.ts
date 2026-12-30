/**
 * Núcleo comum do plano de desfazer: o que gravar e o que contar ao Admin.
 * O lote pode ter milhares de registros e a D1 limita as consultas por requisição: tudo é lido e gravado em bloco, com a lista
 * de ids num único parâmetro JSON (`json_each`).
 */
export type Skipped = { name: string; reason: string };

export type UndoPlan = {
  statements: D1PreparedStatement[];
  restored: number;
  deleted: number;
  deactivated: number;
  skipped: Skipped[];
  /** Usuários excluídos (perdem o acesso) e desativados (acesso desligado no banco de controle). */
  removedUsers: string[];
  deactivatedUsers: Array<{ id: string; name: string }>;
  /** Promotores cuja Repetição precisa ser conferida depois. */
  refreshPromoters: Set<string>;
};

export type UndoContext = { db: D1Database; control: D1Database; companyId: string; actorId: string; now: Date };

export const emptyUndoPlan = (): UndoPlan => ({
  statements: [], restored: 0, deleted: 0, deactivated: 0, skipped: [], removedUsers: [], deactivatedUsers: [], refreshPromoters: new Set(),
});

export const EDITED_LATER = "editado depois";
export const GONE = "não existe mais";

/** Trecho `IN (...)` para uma lista de qualquer tamanho; o parâmetro é `jsonList(ids)`. */
export const inList = (position: number) => `(SELECT value FROM json_each(?${position}))`;
export const jsonList = (values: Iterable<string>) => JSON.stringify([...new Set(values)]);
