import { describe, expect, it } from "vitest";
import { planStopAddition, type BoardRow } from "../src/route-board-model";
import { changeStops } from "../src/route-stop-save";

const row = (pdv: string, order: number): BoardRow => ({
  id: "rota-1", route_stop_id: `parada-${order}`, route_date: "2026-12-28", promoter_id: "ana", promoter_name: "Ana",
  pdv_id: pdv, pdv_name: `Mercado ${pdv}`, clifor: `C-${pdv}`, order_index: order,
});

/** Servidor de mentira: responde a leitura com `rows` e anota o que foi gravado. */
function server(rows: BoardRow[], readError?: Error) {
  const writes: Array<{ url: string; method?: string; body: unknown }> = [];
  const reads: string[] = [];
  const request = async <T>(url: string, init?: RequestInit): Promise<T> => {
    if (!init) {
      reads.push(url);
      if (readError) throw readError;
      return { routes: rows } as T;
    }
    writes.push({ url, method: init.method, body: JSON.parse(String(init.body)) });
    return { warnings: ["aviso"] } as T;
  };
  return { request, reads, writes };
}

const addEco = (rows: readonly BoardRow[]) => planStopAddition(rows, { promoterId: "ana", date: "2026-12-28", pdvId: "Eco" });

describe("mudar as paradas de uma Rota", () => {
  it("monta a lista nova com o que o servidor tem agora, para não retirar parada que a tela não viu", async () => {
    const fake = server([row("Alfa", 1), row("Beta", 2)]);
    expect(await changeStops(fake.request, "2026-12-28", addEco)).toEqual({ warnings: ["aviso"] });
    expect(fake.reads).toEqual(["/api/routes?from=2026-12-28&to=2026-12-28"]);
    expect(fake.writes).toEqual([{ url: "/api/routes/rota-1/stops", method: "PUT", body: { pdvIds: ["Alfa", "Beta", "Eco"] } }]);
  });

  it("sem conseguir ler a Rota, não grava nada", async () => {
    const fake = server([], new Error("sem rede"));
    await expect(changeStops(fake.request, "2026-12-28", addEco)).rejects.toThrow("sem rede");
    expect(fake.writes).toEqual([]);
  });

  it("não grava quando não há o que mudar", async () => {
    const fake = server([row("Eco", 1)]);
    expect(await changeStops(fake.request, "2026-12-28", addEco)).toBeNull();
    expect(fake.writes).toEqual([]);
  });
});
