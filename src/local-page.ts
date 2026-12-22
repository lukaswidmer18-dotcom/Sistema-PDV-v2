export const LOCAL_PAGE_SIZE = 20;

export interface LocalPage<T> {
  readonly rows: readonly T[];
  /** Página efetiva: pedida, mas dentro de 1 e da última (a lista pode encolher enquanto a tela está aberta). */
  readonly page: number;
  readonly hasMore: boolean;
}

/** Fatia uma lista que já está na memória (histórico do Promotor: vem do aparelho e da fila offline, não do servidor). */
export function localPage<T>(items: readonly T[], requested: number, size: number = LOCAL_PAGE_SIZE): LocalPage<T> {
  const lastPage = Math.max(1, Math.ceil(items.length / size));
  const wanted = Number.isInteger(requested) ? requested : 1;
  const page = Math.min(Math.max(wanted, 1), lastPage);
  const start = (page - 1) * size;
  return { rows: items.slice(start, start + size), page, hasMore: page < lastPage };
}
