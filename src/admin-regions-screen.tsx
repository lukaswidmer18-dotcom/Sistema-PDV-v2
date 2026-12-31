import { type FormEvent, useEffect, useState } from "react";
import { type Region } from "./app-types";
import { requestJson } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { ExportButtons } from "./export-buttons";
import { Plus } from "lucide-react";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import { REGION_COLUMNS } from "./region-columns";

export function RegionsScreen() {
  const [rows, setRows] = useState<Region[]>([]);
  const view = useColumnView(rows, REGION_COLUMNS);
  const [name, setName] = useState("");
  const [timeZone, setTimeZone] = useState("America/Sao_Paulo");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setRows((await requestJson<{ regions: Region[] }>("/api/regions")).regions);
  }
  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar Regiões"));
  }, []);
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestJson("/api/regions", { method: "POST", body: JSON.stringify({ name, timeZone }) });
      setName("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar Região");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel data-panel">
      <PanelHeading eyebrow="Cadastros" title="Regiões" />
      <p className="lede compact">Cada Promotor, Supervisor e PDV pertence a uma Região. O fuso define o dia local da operação.</p>
      <form className="inline-form" onSubmit={create}>
        <label>
          Nome da Região
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: São Paulo capital" required />
        </label>
        <label>
          Fuso horário
          <select value={timeZone} onChange={(event) => setTimeZone(event.target.value)} required>
            <option value="America/Sao_Paulo">Brasília — America/Sao_Paulo</option>
            <option value="America/Manaus">Manaus — America/Manaus</option>
            <option value="America/Belem">Belém — America/Belem</option>
            <option value="America/Fortaleza">Fortaleza — America/Fortaleza</option>
            <option value="America/Recife">Recife — America/Recife</option>
            <option value="America/Rio_Branco">Rio Branco — America/Rio_Branco</option>
            <option value="America/Noronha">Fernando de Noronha — America/Noronha</option>
          </select>
        </label>
        <button className="primary-button" disabled={busy || !name.trim()}>
          <Plus size={17} />
          {busy ? "Salvando..." : "Adicionar Região"}
        </button>
      </form>
      <ErrorNotice error={error} />
      <ExportButtons report="regions" query={view.query} disabled={!rows.length} />
      <div className="table-wrap">
        <table>
          <ColumnHead columns={REGION_COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} />
          <tbody>
            {!view.rows.length && view.active ? <ColumnEmptyRow span={REGION_COLUMNS.length} active onClear={view.clear} message="" /> : null}
            {view.rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{row.time_zone}</td>
                <td>{row.active ? "Ativa" : "Inativa"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? (
          <EmptyState title="Nenhuma Região" description="Cadastre uma Região antes de vincular Promotores, Supervisores e PDVs." />
        ) : null}
      </div>
      <TableFooter label="Páginas de Regiões" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={false} onPage={view.goToPage} />
    </section>
  );
}
