import { type FormEvent, useEffect, useState } from "react";
import { type Region } from "./app-types";
import { requestJson } from "./app-helpers";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { ExportButtons } from "./export-buttons";
import { Plus } from "lucide-react";

export function RegionsScreen() {
  const [rows, setRows] = useState<Region[]>([]);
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
      <ExportButtons report="regions" query="" disabled={!rows.length} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Região</th>
              <th>Fuso horário</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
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
    </section>
  );
}
