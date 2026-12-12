import { useId, useState } from "react";
import "./pdv-coordinates.css";
import { formatLatLng, openStreetMapPointUrl, parseLatLng } from "./pdv-coordinates";

type SavedCoordinates = { latitude: number; longitude: number } | null;

/** Link de conferência: abre só o openstreetmap.org na coordenada cadastrada do PDV, sem enviar o endereço do painel (ticket 23, item 2). */
export function CoordinateCheckLink({ latitude, longitude }: { latitude: number; longitude: number }) {
  return <a className="pdv-coord-link" href={openStreetMapPointUrl(latitude, longitude)} target="_blank" rel="noreferrer noopener">Abrir no mapa</a>;
}

/** Campo "Latitude, longitude" do cadastro de PDV: aceita o par colado (vírgula, espaço ou ponto e vírgula; vírgula decimal). */
export function CoordinatesField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const parsed = parseLatLng(value);
  const hintId = `${id}-hint`;
  return <div className="pdv-coord-field">
    <label>Latitude, longitude (opcional)
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder="-23.55052, -46.63331" autoComplete="off" spellCheck={false}
        aria-invalid={parsed.kind === "error"} aria-describedby={hintId} />
    </label>
    <small id={hintId} className={parsed.kind === "error" ? "pdv-coord-error" : undefined} role={parsed.kind === "error" ? "alert" : undefined}>
      {parsed.kind === "error" ? parsed.message : "Cole do mapa no formato latitude, longitude. Sem coordenada, o PDV não aparece no mapa do GPS."}
      {parsed.kind === "ok" ? <> Lido: {formatLatLng(parsed.latitude, parsed.longitude)}. <CoordinateCheckLink latitude={parsed.latitude} longitude={parsed.longitude} /></> : null}
    </small>
  </div>;
}

/** Célula da lista de PDVs: mostra a coordenada com o link de conferência ou a marca "sem coordenada", e edita no próprio lugar. */
export function PdvCoordinatesCell({ name, latitude, longitude, onSave }: {
  name: string; latitude: number | null | undefined; longitude: number | null | undefined; onSave: (coordinates: SavedCoordinates) => Promise<void>;
}) {
  const hasCoordinates = typeof latitude === "number" && typeof longitude === "number";
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function startEditing() {
    setText(hasCoordinates ? formatLatLng(latitude, longitude) : "");
    setError("");
    setEditing(true);
  }

  async function save(coordinates: SavedCoordinates) {
    setBusy(true); setError("");
    try { await onSave(coordinates); setEditing(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar a coordenada"); }
    finally { setBusy(false); }
  }

  function submit() {
    const parsed = parseLatLng(text);
    if (parsed.kind === "error") { setError(parsed.message); return; }
    if (parsed.kind === "empty") { setError("Informe latitude e longitude, ou use Remover."); return; }
    void save({ latitude: parsed.latitude, longitude: parsed.longitude });
  }

  if (editing) {
    return <div className="pdv-coord-edit">
      <input value={text} onChange={(event) => { setText(event.target.value); setError(""); }} placeholder="-23.55052, -46.63331" aria-label={`Latitude, longitude de ${name}`} autoComplete="off" spellCheck={false}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submit(); } if (event.key === "Escape") setEditing(false); }} />
      <div className="pdv-coord-actions">
        <button className="ghost-button" type="button" onClick={submit} disabled={busy}>Salvar</button>
        <button className="ghost-button" type="button" onClick={() => setEditing(false)} disabled={busy}>Cancelar</button>
        {hasCoordinates ? <button className="link-button" type="button" onClick={() => void save(null)} disabled={busy}>Remover</button> : null}
      </div>
      {error ? <small className="pdv-coord-error" role="alert">{error}</small> : null}
    </div>;
  }

  return <div className="pdv-coord-view">
    {hasCoordinates
      ? <><span className="pdv-coord-value">{formatLatLng(latitude, longitude)}</span><CoordinateCheckLink latitude={latitude} longitude={longitude} /></>
      : <span className="status-chip pdv-coord-missing">sem coordenada</span>}
    <button className="link-button" type="button" onClick={startEditing} aria-label={`${hasCoordinates ? "Editar" : "Adicionar"} coordenada de ${name}`}>{hasCoordinates ? "Editar" : "Adicionar"}</button>
  </div>;
}
