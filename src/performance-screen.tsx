import { useEffect, useState, type FormEvent } from "react";
import { BarChart3, CalendarDays, CheckCircle2, Package, Route, Star } from "lucide-react";
import { requestJson } from "./api-client";
import { ExportButtons } from "./export-buttons";
import "./performance-screen.css";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import { PROMOTER_PERFORMANCE_COLUMNS, REGION_PERFORMANCE_COLUMNS, SCORE_PDV_COLUMNS, SCORE_REGION_COLUMNS } from "./performance-columns";

type Figures={planned:number;covered:number;completed:number;incomplete:number;notAttended:number;boxes:number;coverage:number|null;score?:number|null;scoredVisits?:number};
type ScoreRow={id:string;name:string;clifor?:string|null;score:number|null;scoredVisits:number};
type PromoterRow=Figures&{id:string;name:string;position?:number|null;rankScore?:number|null;noPositionReason?:string|null};
type RegionRow=Figures&{id:string;name:string;promoters:number};
type OtherRegions=Figures&{regionCount:number;promoters:number};
type Summary={from:string;to:string;totals:Figures&{promoters:number};daily:Array<{day:string;completed:number;boxes:number}>;promoters:PromoterRow[];regions?:RegionRow[];otherRegions?:OtherRegions|null;scoreByPdv?:ScoreRow[];scoreByRegion?:ScoreRow[]};
const inputDate=(date:Date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
/** Últimos 7 dias até hoje. Calculado a cada montagem da tela: uma aba aberta de um dia para o outro não fica com datas velhas. */
function defaultPeriod(){const end=new Date();const start=new Date(end);start.setDate(start.getDate()-6);return {from:inputDate(start),to:inputDate(end)};}
const shortDate=(value:string)=>value.split("-").reverse().slice(0,2).join("/");
/** Nota média (0 a 100): sem Visita completa pontuada no período é "Sem nota", nunca 0 (ticket 12). */
const scoreLabel=(score:number|null|undefined)=>score===null||score===undefined?"Sem nota":score.toLocaleString("pt-BR",{maximumFractionDigits:1});
const coverageLabel=(coverage:number|null)=>coverage===null?"Sem dado":`${coverage}%`;
const coverageDetail=(totals:Figures)=>totals.planned?`${totals.covered} de ${totals.planned} paradas encerradas`:"Nenhuma parada encerrada no período";

function CoverageCell({row}:{row:Figures}){
  return row.coverage===null?<div className="performance-coverage"><span>Sem dado</span></div>
    :<div className="performance-coverage"><span>{row.coverage}%</span><div><span style={{width:`${Math.min(100,row.coverage)}%`}}/></div><small>{row.covered}/{row.planned}</small></div>;
}

export function PerformanceScreen({aggregateOnly}:{aggregateOnly:boolean}){
  const [initial]=useState(defaultPeriod);
  const [from,setFrom]=useState(initial.from);const [to,setTo]=useState(initial.to);
  const [summary,setSummary]=useState<Summary|null>(null);
  const [loading,setLoading]=useState(true);const [error,setError]=useState("");
  async function load(fromDate:string,toDate:string){
    const days=(Date.parse(`${toDate}T00:00:00Z`)-Date.parse(`${fromDate}T00:00:00Z`))/86_400_000;
    if(!Number.isInteger(days)||days<0||days>30){setError("Selecione um período de até 31 dias.");return;}
    setLoading(true);setError("");
    try{setSummary(await requestJson<Summary>(`/api/performance?from=${fromDate}&to=${toDate}`));}
    catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível carregar o desempenho");}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load(initial.from,initial.to);},[]);
  const regionRows=[...(summary?.regions??[]),...(summary?.otherRegions?[{...summary.otherRegions,id:"others",name:`Outras Regiões (${summary.otherRegions.regionCount})`}]:[])];
  const promoterView=useColumnView(summary?.promoters??[],PROMOTER_PERFORMANCE_COLUMNS);
  const regionView=useColumnView(regionRows,REGION_PERFORMANCE_COLUMNS);
  const pdvScoreView=useColumnView(summary?.scoreByPdv??[],SCORE_PDV_COLUMNS);
  const regionScoreView=useColumnView(summary?.scoreByRegion??[],SCORE_REGION_COLUMNS);
  function apply(event:FormEvent<HTMLFormElement>){event.preventDefault();void load(from,to);}
  const maxDaily=Math.max(1,...(summary?.daily.map((day)=>day.completed)??[]));
  const hasVisits=Boolean(summary?.daily.some((day)=>day.completed>0));
  const metrics=[
    {label:"Cobertura da rota",value:summary?coverageLabel(summary.totals.coverage):"Sem dado",detail:summary?coverageDetail(summary.totals):"",icon:Route},
    {label:"Nota média",value:summary?scoreLabel(summary.totals.score):"Sem nota",detail:summary?.totals.scoredVisits?`${summary.totals.scoredVisits} Visita(s) com nota`:"Nenhuma Visita completa com nota",icon:Star},
    {label:"Visitas concluídas",value:summary?.totals.completed??0,detail:`${summary?.totals.incomplete??0} incompletas`,icon:CheckCircle2},
    {label:"Caixas abertas",value:summary?.totals.boxes??0,detail:"Nas visitas concluídas",icon:Package},
    {label:"Promotores na operação",value:summary?.totals.promoters??0,detail:"Com rota ou visita no período",icon:BarChart3},
  ];
  /** Período que está na tela (não o que ainda está no formulário): é o que a exportação leva. */
  const shownQuery=summary?`from=${summary.from}&to=${summary.to}`:"";
  /** Cada tabela exporta com o próprio filtro por coluna. */
  const exportQuery=(columnQuery:string)=>[shownQuery,columnQuery].filter(Boolean).join("&");
  return <section className="performance-page">
    <header className="performance-header"><div><p className="eyebrow">Indicadores</p><h1><BarChart3 aria-hidden="true"/> Desempenho</h1><p>Acompanhe cobertura de rotas, visitas e caixas registradas no período.</p></div></header>
    <form className="performance-filter" onSubmit={apply}><label>De<input type="date" value={from} onChange={(event)=>setFrom(event.target.value)} required/></label><label>Até<input type="date" value={to} onChange={(event)=>setTo(event.target.value)} required/></label><button className="primary-button" type="submit" disabled={loading}><CalendarDays size={17}/> Aplicar período</button></form>
    {error?<p className="form-error" role="alert">{error}</p>:null}
    {loading&&!summary?<div className="performance-skeleton" aria-label="Carregando desempenho"><span/><span/><span/><span/></div>:null}
    {summary?<><div className="performance-metrics">{metrics.map((metric)=>{const Icon=metric.icon;return <article className="performance-metric" key={metric.label}><Icon size={22}/><span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small></article>;})}</div>
      <section className="performance-panel"><div className="performance-panel-head"><div><p className="eyebrow">Período</p><h2>Visitas por dia</h2></div><small>{shortDate(summary.from)} a {shortDate(summary.to)}</small></div>
        {summary.daily.length?<div className="performance-days">{summary.daily.map((day)=><div className="performance-day" key={day.day}><span>{shortDate(day.day)}</span><div className="performance-bar-track"><span style={{width:`${Math.max(day.completed>0?5:0,day.completed/maxDaily*100)}%`}}/></div><strong>{day.completed}</strong></div>)}</div>:null}
        {!hasVisits?<p className="performance-empty">Ainda não há Visitas concluídas neste período.</p>:null}
      </section>
      {aggregateOnly?<section className="performance-panel"><div className="performance-panel-head"><div><p className="eyebrow">Regiões</p><h2>Desempenho por Região</h2></div><ExportButtons report="performance_regions" query={exportQuery(regionView.query)} disabled={loading}/></div>
        {regionRows.length?<div className="performance-table-wrap"><table><ColumnHead columns={REGION_PERFORMANCE_COLUMNS} state={regionView.state} onFilter={regionView.setFilter} onSort={regionView.toggleSort}/><tbody>{!regionView.rows.length&&regionView.active?<ColumnEmptyRow span={REGION_PERFORMANCE_COLUMNS.length} active onClear={regionView.clear} message=""/>:null}{regionView.rows.map((row)=><tr key={row.id}><td><strong>{row.name}</strong></td><td>{scoreLabel(row.score)}</td><td><CoverageCell row={row}/></td><td>{row.completed}</td><td>{row.boxes}</td><td>{row.incomplete}</td></tr>)}</tbody></table><TableFooter label="Páginas de Regiões" active={regionView.active} onClear={regionView.clear} page={regionView.page} hasMore={regionView.hasMore} loading={loading} onPage={regionView.goToPage}/></div>:<p className="performance-empty">Nenhuma Região com Promotores suficientes para aparecer sozinha. Os números entram no total da Empresa.</p>}
      </section>:<section className="performance-panel"><div className="performance-panel-head"><div><p className="eyebrow">Equipe</p><h2>Desempenho por Promotor</h2></div><ExportButtons report="performance" query={exportQuery(promoterView.query)} disabled={loading||!summary.promoters.length}/></div>
        {summary.promoters.length?<div className="performance-table-wrap"><table><ColumnHead columns={PROMOTER_PERFORMANCE_COLUMNS} state={promoterView.state} onFilter={promoterView.setFilter} onSort={promoterView.toggleSort}/><tbody>{!promoterView.rows.length&&promoterView.active?<ColumnEmptyRow span={PROMOTER_PERFORMANCE_COLUMNS.length} active onClear={promoterView.clear} message=""/>:null}{promoterView.rows.map((row)=><tr key={row.id}><td>{row.position?<strong>{row.position}º</strong>:<small title={row.noPositionReason??undefined}>Sem posição</small>}</td><td><strong>{row.name}</strong>{row.position?null:<small> {row.noPositionReason}</small>}</td><td>{row.rankScore===null||row.rankScore===undefined?"—":row.rankScore.toLocaleString("pt-BR",{maximumFractionDigits:1})}</td><td>{scoreLabel(row.score)}</td><td><CoverageCell row={row}/></td><td>{row.completed}</td><td>{row.boxes}</td><td>{row.incomplete}</td></tr>)}</tbody></table><TableFooter label="Páginas de Promotores" active={promoterView.active} onClear={promoterView.clear} page={promoterView.page} hasMore={promoterView.hasMore} loading={loading} onPage={promoterView.goToPage}/></div>:<p className="performance-empty">Nenhum Promotor com rota ou visita no período.</p>}
      </section>}
      {!aggregateOnly?<section className="performance-panel"><div className="performance-panel-head"><div><p className="eyebrow">Execução Perfeita</p><h2>Nota média por PDV e por Região</h2></div><ExportButtons report="score_pdvs" query={exportQuery(pdvScoreView.query)} disabled={loading||!summary.scoreByPdv?.length}/></div>
        {summary.scoreByPdv?.length?<div className="performance-table-wrap"><table><ColumnHead columns={SCORE_PDV_COLUMNS} state={pdvScoreView.state} onFilter={pdvScoreView.setFilter} onSort={pdvScoreView.toggleSort}/><tbody>{!pdvScoreView.rows.length&&pdvScoreView.active?<ColumnEmptyRow span={SCORE_PDV_COLUMNS.length} active onClear={pdvScoreView.clear} message=""/>:null}{pdvScoreView.rows.map((row)=><tr key={row.id}><td><strong>{row.name}</strong>{row.clifor?<small> {row.clifor}</small>:null}</td><td>{scoreLabel(row.score)}</td><td>{row.scoredVisits}</td></tr>)}</tbody></table><TableFooter label="Páginas de PDVs" active={pdvScoreView.active} onClear={pdvScoreView.clear} page={pdvScoreView.page} hasMore={pdvScoreView.hasMore} loading={loading} onPage={pdvScoreView.goToPage}/></div>:<p className="performance-empty">Nenhuma Visita completa com nota neste período.</p>}
        {summary.scoreByRegion&&summary.scoreByRegion.length>1?<><ExportButtons report="score_regions" query={exportQuery(regionScoreView.query)} disabled={loading}/><div className="performance-table-wrap"><table><ColumnHead columns={SCORE_REGION_COLUMNS} state={regionScoreView.state} onFilter={regionScoreView.setFilter} onSort={regionScoreView.toggleSort}/><tbody>{!regionScoreView.rows.length&&regionScoreView.active?<ColumnEmptyRow span={SCORE_REGION_COLUMNS.length} active onClear={regionScoreView.clear} message=""/>:null}{regionScoreView.rows.map((row)=><tr key={row.id}><td><strong>{row.name}</strong></td><td>{scoreLabel(row.score)}</td><td>{row.scoredVisits}</td></tr>)}</tbody></table><TableFooter label="Páginas de Regiões" active={regionScoreView.active} onClear={regionScoreView.clear} page={regionScoreView.page} hasMore={regionScoreView.hasMore} loading={loading} onPage={regionScoreView.goToPage}/></div></>:null}
      </section>:null}
      <p className="performance-note">Cobertura = paradas da Rota com Visita concluída ÷ paradas planejadas já encerradas. O dia da Rota fecha às 03:00 do dia seguinte, no fuso da Região; paradas de hoje e futuras só entram depois disso. Sem paradas encerradas, a cobertura aparece como "Sem dado". Visitas fora da Rota entram na contagem de Visitas, mas não na cobertura. Ranking dos Promotores = 50% Nota média + 50% Cobertura (0 a 100); empate divide a posição; sem Rota fechada no período o Promotor fica sem posição, em vez de 0; Promotor com Rota fechada e nenhuma Visita com nota entra com Nota média 0 na conta. Nota média = média simples das notas (0 a 100) das Visitas completas do período; Visita incompleta, anulada ou sem Pilar aplicável fica sem nota, o que é diferente de zero.</p>
    </>:null}
  </section>;
}
