/** Grava as paradas de uma Rota. O servidor retira o que não vier na lista, então a lista sai do que ele tem agora, não do que está na tela. */
import type { BoardRow, StopAddition } from "./route-board-model";

export type RequestJson = <T>(url: string, init?: RequestInit) => Promise<T>;

/** Devolve os avisos do servidor, ou null quando não havia o que mudar. Falha na leitura interrompe antes de gravar. */
export async function changeStops(request: RequestJson, date: string, plan: (rows: readonly BoardRow[]) => StopAddition | null): Promise<{ warnings: string[] } | null> {
  const { routes } = await request<{ routes: BoardRow[] }>(`/api/routes?from=${date}&to=${date}`);
  const change = plan(routes);
  if (!change) return null;
  const result = await request<{ warnings?: string[] }>(change.url, { method: change.method, body: JSON.stringify(change.body) });
  return { warnings: result.warnings ?? [] };
}
