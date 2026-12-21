import { CloudUpload, MapPin } from "lucide-react";
import { describeGps, type GpsState } from "./geo-position";
import { pendingChipLabel } from "./promoter-logic";

type StripProps = { gps: GpsState; pendingCount: number; onOpenPending: () => void };

/** Faixa sob o cabeçalho, em toda aba: estado do GPS da Jornada e a pastilha "N a enviar". */
export function StatusStrip({ gps, pendingCount, onOpenPending }: StripProps) {
  const description = describeGps(gps);
  if (!description.chip && pendingCount === 0) return null;
  return <div className="promoter-status-strip">
    {description.chip ? <span className={`status-pill tone-${description.tone}`} role="status" title={description.detail}><MapPin size={14} aria-hidden="true" />{description.chip}</span> : null}
    {pendingCount > 0 ? <button className="status-pill tone-pending" type="button" onClick={onOpenPending} aria-label={`${pendingChipLabel(pendingCount)}. Abrir envios guardados`}><CloudUpload size={14} aria-hidden="true" /><span className="pill-count" key={pendingCount}>{pendingChipLabel(pendingCount)} · Ver envios</span></button> : null}
  </div>;
}

export function InProgressBanner({ pdvName, onContinue }: { pdvName: string; onContinue: () => void }) {
  return <div className="in-progress-banner" role="status">
    <p><strong>Visita em andamento</strong> em {pdvName}</p>
    <button className="primary-button" type="button" onClick={onContinue}>Continuar</button>
  </div>;
}
