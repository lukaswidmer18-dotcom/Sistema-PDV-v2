import { useSystemConfirm } from "./system-dialog";
import { type FormEvent, useEffect, useState } from "react";
import { type Pdv, type Region } from "./app-types";
import { requestJson } from "./app-helpers";
import { parseLatLng } from "./pdv-coordinates";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { CoordinatesField, PdvCoordinatesCell } from "./pdv-coordinates-field";
import { Plus } from "lucide-react";
import { ListSearch } from "./list-pager";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnState } from "./use-column-view";
import { PDV_COLUMNS } from "./cadastro-columns";
import { ExportButtons } from "./export-buttons";
import { usePagedList } from "./use-paged-list";

export function PdvsScreen() {
  const { confirm, dialog } = useSystemConfirm();
  const columns = useColumnState(300);
  const list = usePagedList<Pdv>("/api/pdvs", "pdvs", undefined, columns.query);
  const rows = list.rows;
  const [regions, setRegions] = useState<Region[]>([]);
  const [form, setForm] = useState({
    name: "",
    clifor: "",
    address: "",
    city: "",
    state: "",
    regionId: "",
    pdvClass: "C",
    coordinates: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    requestJson<{ regions: Region[] }>("/api/regions")
      .then((regionData) => {
        setRegions(regionData.regions);
        const activeRegion = regionData.regions.find((region) => region.active);
        if (activeRegion) setForm((current) => (current.regionId ? current : { ...current, regionId: activeRegion.id }));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar as Regiões"));
  }, []);
  async function create(event: FormEvent) {
    event.preventDefault();
    setError("");
    const { coordinates, ...fields } = form;
    const parsed = parseLatLng(coordinates);
    if (parsed.kind === "error") {
      setError(parsed.message);
      return;
    }
    setBusy(true);
    try {
      await requestJson("/api/pdvs", {
        method: "POST",
        body: JSON.stringify(parsed.kind === "ok" ? { ...fields, latitude: parsed.latitude, longitude: parsed.longitude } : fields),
      });
      setForm((current) => ({ ...current, name: "", clifor: "", address: "", city: "", state: "", coordinates: "" }));
      list.showMatching(fields.clifor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar PDV");
    } finally {
      setBusy(false);
    }
  }
  async function updateRegion(id: string, regionId: string) {
    setError("");
    try {
      const impact = await requestJson<{ routeStops: Array<{ route_stop_id: string; route_date: string; promoter_name: string }> }>(
        `/api/pdvs/${id}/region-impact`,
      );
      if (impact.routeStops.length) {
        const accepted = await confirm({
          title: "Confirmar mudança de Região",
          description: (
            <>
              <p>A transferência vai retirar este PDV das seguintes paradas de hoje e futuras:</p>
              <ul className="system-dialog-list">
                {impact.routeStops.map((stop) => (
                  <li key={stop.route_stop_id}>
                    {stop.route_date} · {stop.promoter_name}
                  </li>
                ))}
              </ul>
            </>
          ),
          confirmLabel: "Continuar",
        });
        if (!accepted) return;
      }
      await requestJson(`/api/pdvs/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ regionId, confirmedRouteStopIds: impact.routeStops.map((stop) => stop.route_stop_id) }),
      });
      list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao atualizar a Região do PDV");
    }
  }
  async function updateClass(id: string, pdvClass: string) {
    setError("");
    try {
      await requestJson(`/api/pdvs/${id}`, { method: "PATCH", body: JSON.stringify({ pdvClass }) });
      list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao atualizar a Classe do PDV");
    }
  }
  async function saveCoordinates(id: string, coordinates: { latitude: number; longitude: number } | null) {
    await requestJson(`/api/pdvs/${id}`, { method: "PATCH", body: JSON.stringify(coordinates ?? { latitude: null, longitude: null }) });
    list.reload();
  }
  async function deactivate(id: string) {
    try {
      await requestJson(`/api/pdvs/${id}`, { method: "DELETE" });
      list.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao desativar PDV");
    }
  }
  const regionOptions = regions.map((region) => ({ value: region.id, label: region.name }));
  const headColumns = PDV_COLUMNS.map((column) => (column.key === "region" ? { ...column, options: regionOptions } : column));
  return (
    <section className="panel data-panel">
      <PanelHeading eyebrow="Cadastros" title="PDVs" />
      <form className="record-form" onSubmit={create}>
        <label>
          Nome
          <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        </label>
        <label>
          Código Clifor
          <input value={form.clifor} onChange={(event) => setForm({ ...form, clifor: event.target.value })} required />
        </label>
        <label>
          Região
          <select value={form.regionId} onChange={(event) => setForm({ ...form, regionId: event.target.value })} required>
            <option value="">Selecione</option>
            {regions
              .filter((region) => region.active)
              .map((region) => (
                <option key={region.id} value={region.id}>
                  {region.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Classe
          <select value={form.pdvClass} onChange={(event) => setForm({ ...form, pdvClass: event.target.value })}>
            <option value="A">A · mais importante</option>
            <option value="B">B</option>
            <option value="C">C · padrão</option>
          </select>
        </label>
        <label>
          Endereço
          <input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
        </label>
        <label>
          Cidade
          <input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
        </label>
        <label>
          UF
          <input maxLength={2} value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value.toUpperCase() })} />
        </label>
        <CoordinatesField value={form.coordinates} onChange={(coordinates) => setForm({ ...form, coordinates })} />
        <button className="primary-button" disabled={busy || !form.regionId}>
          <Plus size={17} />
          Adicionar PDV
        </button>
      </form>
      <ErrorNotice error={error || list.error} />
      <ListSearch label="Buscar PDV (nome, Clifor, cidade ou endereço)" value={list.search} onChange={list.setSearch} />
      <ExportButtons report="pdvs" query={[new URLSearchParams({ q: list.appliedSearch }).toString(), columns.query].filter(Boolean).join("&")} disabled={!rows.length} />
      <div className="table-wrap pdv-table">
        <table>
          <ColumnHead columns={headColumns} state={columns.state} onFilter={columns.setFilter} onSort={columns.toggleSort} />
          <tbody>
            {!rows.length && !list.loading && columns.active ? <ColumnEmptyRow span={headColumns.length} active onClear={columns.clear} message="" /> : null}
            {rows.map((row) => (
              <tr key={row.id}>
                <td data-label="PDV">{row.name}</td>
                <td data-label="Clifor">{row.clifor}</td>
                <td data-label="Endereço">{row.address || [row.city, row.state].filter(Boolean).join(" / ") || "—"}</td>
                <td data-label="Coordenada">
                  <PdvCoordinatesCell
                    name={row.name}
                    latitude={row.latitude}
                    longitude={row.longitude}
                    onSave={(coordinates) => saveCoordinates(row.id, coordinates)}
                  />
                </td>
                <td data-label="Região">
                  <select
                    value={row.region_id ?? ""}
                    aria-label={`Região de ${row.name}`}
                    onChange={(event) => updateRegion(row.id, event.target.value)}
                  >
                    {!row.region_id ? <option value="">Selecione uma Região</option> : null}
                    {regions
                      .filter((region) => region.active || region.id === row.region_id)
                      .map((region) => (
                        <option key={region.id} value={region.id}>
                          {region.name}
                          {region.active ? "" : " (inativa)"}
                        </option>
                      ))}
                  </select>
                </td>
                <td data-label="Classe">
                  <select
                    value={row.pdv_class ?? "C"}
                    aria-label={`Classe de ${row.name}`}
                    onChange={(event) => updateClass(row.id, event.target.value)}
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                  </select>
                </td>
                <td data-label="Status">{row.active ? "Ativo" : "Inativo"}</td>
                <td data-label="Ação">
                  {row.active ? (
                    <button className="link-button" type="button" onClick={() => deactivate(row.id)}>
                      Desativar
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && !list.loading && !columns.active ? (list.appliedSearch
          ? <EmptyState title="Nenhum PDV encontrado" description="Nenhum PDV combina com a busca." />
          : <EmptyState title="Nenhum PDV" description="Cadastre o primeiro ponto de venda." />) : null}
      </div>
      <TableFooter label="Páginas de PDVs" active={columns.active} onClear={columns.clear} page={list.page} hasMore={list.hasMore} loading={list.loading} onPage={list.goToPage} truncated={list.truncated} />
      {dialog}
    </section>
  );
}
