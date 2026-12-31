import { useEffect, useState } from "react";
import { LayoutDashboard } from "lucide-react";
import { errorMessage, requestJson } from "./api-client";
import { ErrorNotice, PanelHeading } from "./app-shared";
import { variationLabel, type DirectorateOverview } from "./overview-domain";
import { RegionTable, dayLabel, overdueLabel, percentLabel, scoreLabel } from "./overview-parts";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";

type DegustationLine = DirectorateOverview["degustation"]["regions"][number];

const DEGUSTATION_COLUMNS: readonly Column<DegustationLine>[] = [
  { key: "name", label: "Região do PDV", kind: "text", value: (row) => row.name },
  { key: "pending", label: "Pendentes", kind: "number", value: (row) => row.pending },
  { key: "overdue", label: "Pendentes com data vencida", kind: "number", value: (row) => row.overdue },
  { key: "approved", label: "Aprovadas", kind: "number", value: (row) => row.approved },
  { key: "rejected", label: "Recusadas", kind: "number", value: (row) => row.rejected },
];

/** Resumo da Diretoria (ticket 05): só somas e contagens. Hoje ela é de uma Empresa; somar várias é o ticket 16. */
export function DirectorateScreen({ companyName }: { companyName: string }) {
  const [overview, setOverview] = useState<DirectorateOverview | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const degustation = useColumnView(overview?.degustation.regions ?? [], DEGUSTATION_COLUMNS);
  useEffect(() => {
    let current = true;
    setError("");
    requestJson<DirectorateOverview>("/api/overview/directorate")
      .then((data) => { if (current) setOverview(data); })
      .catch((cause) => { if (current) setError(errorMessage(cause, "Não foi possível carregar o Resumo")); });
    return () => { current = false; };
  }, [attempt]);
  return (
    <section className="performance-page">
      <PanelHeading eyebrow="Visão geral" title="Resumo" icon={LayoutDashboard} />
      <ErrorNotice error={error} />
      {error ? <button className="ghost-button overview-retry" type="button" onClick={() => setAttempt((value) => value + 1)}>Tentar de novo</button> : null}
      {!overview ? (error ? null : <div className="performance-skeleton" aria-label="Carregando Resumo"><span /><span /><span /><span /></div>) : (
        <>
          <p className="performance-note">
            Mês até hoje ({dayLabel(overview.period.from)} a {dayLabel(overview.period.to)}), comparado com {dayLabel(overview.previous.from)} a {dayLabel(overview.previous.to)}.
          </p>
          {overview.weightsChanged ? (
            <p className="overview-warning" role="note">Os pesos da Nota mudaram entre os períodos comparados: a variação da Nota média mistura as duas regras.</p>
          ) : null}
          <section className="performance-panel">
            <div className="performance-table-wrap">
              <table>
                <thead><tr><th>Empresa</th><th>Nota média</th><th>Cobertura</th><th>Visitas completas</th><th>PDVs em atraso</th><th>A revisar</th><th>Anuladas</th></tr></thead>
                <tbody>
                  <tr>
                    <td><button className="ghost-button overview-retry" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{companyName}</button></td>
                    <td>{scoreLabel(overview.totals.score)}<small className="overview-cell-note">pesos próprios · {variationLabel(overview.totals.score, overview.previousTotals.score, " pontos")}</small></td>
                    <td>{percentLabel(overview.totals.coverage)}<small className="overview-cell-note">{variationLabel(overview.totals.coverage, overview.previousTotals.coverage, " p.p.")}</small></td>
                    <td>{overview.totals.completed}<small className="overview-cell-note">{variationLabel(overview.totals.completed, overview.previousTotals.completed, "")}</small></td>
                    <td>{overdueLabel(overview)}</td>
                    <td>{overview.review}</td>
                    <td>{overview.annulled}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="performance-note">{open ? "Regiões abaixo." : "Toque no nome da Empresa para abrir por Região."}</p>
          </section>
          {open ? (
            <RegionTable
              regions={overview.regions}
              otherRegions={overview.otherRegions}
              note=" Região com menos de 3 Promotores com Rota no mês entra em “Outras Regiões” ou só no total da Empresa; por isso as linhas podem não somar o total."
            />
          ) : null}
          <section className="performance-panel">
            <div className="performance-panel-head"><div><p className="eyebrow">Degustações</p><h2>Por situação</h2></div></div>
            {overview.degustation.regions.length ? (
              <div className="performance-table-wrap">
                <table>
                  <ColumnHead columns={DEGUSTATION_COLUMNS} state={degustation.state} onFilter={degustation.setFilter} onSort={degustation.toggleSort} />
                  <tbody>
                    {!degustation.rows.length && degustation.active ? <ColumnEmptyRow span={DEGUSTATION_COLUMNS.length} active onClear={degustation.clear} message="" /> : null}
                    {/* O Total é o da Empresa: fica preso no fim, fora do filtro e da ordem. */}
                    {[...degustation.rows, { name: "Total", ...overview.degustation.total }].map((row) => (
                      <tr key={row.name}><td><strong>{row.name}</strong></td><td>{row.pending}</td><td>{row.overdue}</td><td>{row.approved}</td><td>{row.rejected}</td></tr>
                    ))}
                  </tbody>
                </table>
                <TableFooter label="Páginas de Degustações" active={degustation.active} onClear={degustation.clear} page={degustation.page} hasMore={degustation.hasMore} loading={false} onPage={degustation.goToPage} />
              </div>
            ) : <p className="performance-empty">Nenhuma Degustação pendente ou deste mês.</p>}
          </section>
        </>
      )}
    </section>
  );
}
