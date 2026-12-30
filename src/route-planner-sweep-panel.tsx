import { useEffect, useRef, useState, type FormEvent } from "react";
import { requestJson } from "./api-client";
import { RoutePlannerAnalysisPanel } from "./route-planner-analysis-panel";
import { RouteSweepView, type RouteSweep } from "./route-planner-sweep-view";

/** Varredura geral: carrega o dia de hoje sozinha; o Admin troca a data e abre uma Rota para ver km, custo e ordem mais curta. */
export function RoutePlannerSweepPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [date, setDate] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [request, setRequest] = useState(() => ({ date, turn: 0 }));
  const [sweep, setSweep] = useState<RouteSweep | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  /** Cada clique, mesmo repetido, leva até a Rota aberta: ela fica depois da lista. */
  const [opened, setOpened] = useState<{ id: string; turn: number } | null>(null);
  const openedArea = useRef<HTMLDivElement>(null);
  useEffect(() => { if (opened) openedArea.current?.scrollIntoView({ block: "start" }); }, [opened]);
  const open = (id: string) => setOpened((previous) => ({ id, turn: (previous?.turn ?? 0) + 1 }));

  // Com `signal`, o pedido não é compartilhado com um igual ainda em voo, que pode ter saído antes do que acabou de ser salvo.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    requestJson<RouteSweep>(`/api/route-planner/sweep?date=${encodeURIComponent(request.date)}`, { signal: controller.signal })
      .then((next) => { if (!controller.signal.aborted) { setSweep(next); setLoading(false); } })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setSweep(null); setError(cause instanceof Error ? cause.message : "Não foi possível varrer as Rotas"); setLoading(false);
      });
    return () => controller.abort();
  }, [request, refreshKey]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!date) { setError("Escolha a data."); return; }
    setOpened(null); setSweep(null);
    setRequest((previous) => ({ date, turn: previous.turn + 1 }));
  }

  return <>
    <section className="route-planner-panel" aria-labelledby="route-planner-sweep-title">
      <div><p className="eyebrow">Varredura geral</p><h2 id="route-planner-sweep-title">Rotas do dia</h2></div>
      <p className="route-planner-help">O que precisa de atenção em cada Rota: parada sem coordenada, parada fora do caminho, ordem mais curta e transporte que falta. Em ordem alfabética, sem ranking.</p>
      <form className="route-planner-form" onSubmit={submit}>
        <label>Data
          <input type="date" value={date} disabled={loading} onChange={(event) => setDate(event.target.value)} />
        </label>
        <button className="primary-button" type="submit" disabled={loading}>{loading ? "Varrendo..." : "Varrer o dia"}</button>
      </form>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {sweep ? <RouteSweepView sweep={sweep} openedId={opened?.id ?? null} onOpen={open} /> : loading ? <p className="route-planner-help" role="status">Carregando...</p> : null}
    </section>
    {opened ? <div ref={openedArea} className="agent-result">
      <RoutePlannerAnalysisPanel key={opened.id} routeId={opened.id} refreshKey={refreshKey} onApplied={() => setRequest((previous) => ({ ...previous, turn: previous.turn + 1 }))} />
    </div> : null}
  </>;
}
