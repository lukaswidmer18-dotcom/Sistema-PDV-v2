/** Varredura das Rotas de um dia: só apresentação. Ordem alfabética, sem km total por Promotor (ADR 0007). */
export type SweepRoute = {
  promoterId: string; name: string; routeId: string; stops: number;
  missingCoordinates: string[]; outOfWay: Array<{ name: string; detourKm: number }>; savableKm: number | null; missingTransport: boolean;
};
export type RouteSweep = { date: string; source: string; calculatedAt: string; routes: SweepRoute[]; withoutRoute: string[]; dayOff: string[] };

const kmText = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function issuesOf(route: SweepRoute): string[] {
  return [
    route.missingCoordinates.length ? `Sem coordenada: ${route.missingCoordinates.join(", ")}` : "",
    route.outOfWay.length ? `Fora do caminho: ${route.outOfWay.map((stop) => `${stop.name} (${kmText(stop.detourKm)} km de desvio)`).join(", ")}` : "",
    route.savableKm === null ? "" : `Ordem mais curta economiza ${kmText(route.savableKm)} km`,
    route.missingTransport ? "Sem transporte cadastrado" : "",
  ].filter(Boolean);
}

export function RouteSweepView({ sweep, openedId, onOpen }: { sweep: RouteSweep; openedId: string | null; onOpen: (routeId: string) => void }) {
  const rows = sweep.routes.map((route) => ({ route, issues: issuesOf(route) }));
  const flagged = rows.filter((row) => row.issues.length > 0).length;
  return (
    <div className="route-sweep">
      {rows.length === 0 ? <p className="route-planner-notice">Nenhuma Rota neste dia.</p> : (
        <>
          <p><strong>{flagged} de {rows.length} {rows.length === 1 ? "Rota" : "Rotas"} com algo a ver.</strong> Distâncias são estimativas.</p>
          <ul>
            {rows.map(({ route, issues }) => (
              <li key={route.routeId}>
                <div><strong>{route.name}</strong> <span>{route.stops} {route.stops === 1 ? "PDV" : "PDVs"}</span></div>
                {issues.length === 0 ? <p>Nada a apontar</p> : <ul>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
                <button type="button" className="ghost-button compact-button" aria-expanded={openedId === route.routeId} aria-label={`Ver a Rota de ${route.name}`} onClick={() => onOpen(route.routeId)}>Ver Rota</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {sweep.withoutRoute.length ? <p className="route-planner-help">Sem Rota neste dia: {sweep.withoutRoute.join(", ")}</p> : null}
      {sweep.dayOff.length ? <p className="route-planner-help">Dia sem Rota marcado: {sweep.dayOff.join(", ")}</p> : null}
    </div>
  );
}
