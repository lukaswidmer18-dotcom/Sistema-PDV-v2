import { MapPin, X } from "lucide-react";
import "./gps-map.css";

export type MapSelection={name:string;latitude:number;longitude:number;capturedAt:string};

export function openStreetMapEmbedUrl(latitude:number,longitude:number){
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude < -90||latitude > 90||longitude < -180||longitude > 180)throw new Error("Coordenadas inválidas");
  const south=Math.max(-90,latitude-.008);const north=Math.min(90,latitude+.008);
  const west=Math.max(-180,longitude-.012);const east=Math.min(180,longitude+.012);
  const params=new URLSearchParams({bbox:`${west},${south},${east},${north}`,layer:"mapnik",marker:`${latitude},${longitude}`});
  return `https://www.openstreetmap.org/export/embed.html?${params}`;
}

export function GpsMap({selection,onClose}:{selection:MapSelection;onClose:()=>void}){
  return <section className="gps-map-panel" aria-label={`Mapa de ${selection.name}`}>
    <div className="gps-map-header"><div><p className="eyebrow">Localização selecionada</p><h3><MapPin size={19}/>{selection.name}</h3><p>{selection.latitude.toFixed(5)}, {selection.longitude.toFixed(5)} · {new Date(selection.capturedAt.replace(" ","T")+(selection.capturedAt.length===19?"Z":"")).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</p></div><button className="ghost-button" type="button" onClick={onClose}><X size={16}/> Fechar mapa</button></div>
    <p className="gps-map-notice">O mapa é carregado do OpenStreetMap e recebe a localização selecionada. As posições permanecem disponíveis na tabela acima.</p>
    <iframe title={`Mapa da localização de ${selection.name}`} src={openStreetMapEmbedUrl(selection.latitude,selection.longitude)} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"/>
    <small>Mapa e dados cartográficos © contribuidores do OpenStreetMap</small>
  </section>;
}
