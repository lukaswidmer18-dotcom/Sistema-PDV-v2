import { useEffect, useState, type FormEvent } from "react";
import { BarChart3, CalendarDays, CheckCircle2, Package, Route } from "lucide-react";
import { requestJson } from "./api-client";
import "./performance-screen.css";

type Summary={from:string;to:string;totals:{planned:number;covered:number;completed:number;incomplete:number;notAttended:number;boxes:number;coverage:number;promoters:number};daily:Array<{day:string;completed:number;boxes:number}>;promoters:Array<{id:string;name:string;planned:number;covered:number;completed:number;incomplete:number;notAttended:number;boxes:number;coverage:number}>};
const inputDate=(date:Date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const today=inputDate(new Date());
const firstDay=(()=>{const date=new Date();date.setDate(date.getDate()-6);return inputDate(date);})();
const shortDate=(value:string)=>value.split("-").reverse().slice(0,2).join("/");

export function PerformanceScreen({aggregateOnly}:{aggregateOnly:boolean}){
  const [from,setFrom]=useState(firstDay);const [to,setTo]=useState(today);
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
  useEffect(()=>{void load(firstDay,today);},[]);
  function apply(event:FormEvent<HTMLFormElement>){event.preventDefault();void load(from,to);}
  const maxDaily=Math.max(1,...(summary?.daily.map((day)=>day.completed)??[]));
  const metrics=[
    {label:"Cobertura da rota",value:`${summary?.totals.coverage??0}%`,detail:`${summary?.totals.covered??0} de ${summary?.totals.planned??0} paradas`,icon:Route},
    {label:"Visitas concluídas",value:summary?.totals.completed??0,detail:`${summary?.totals.incomplete??0} incompletas`,icon:CheckCircle2},
    {label:"Caixas abertas",value:summary?.totals.boxes??0,detail:"Nas visitas concluídas",icon:Package},
    {label:"Promotores na operação",value:summary?.totals.promoters??0,detail:"Com rota ou visita no período",icon:BarChart3},
  ];
  return <section className="performance-page">
    <header className="performance-header"><div><p className="eyebrow">Indicadores</p><h1><BarChart3 aria-hidden="true"/> Desempenho</h1><p>Acompanhe cobertura de rotas, visitas e caixas registradas no período.</p></div></header>
    <form className="performance-filter" onSubmit={apply}><label>De<input type="date" value={from} onChange={(event)=>setFrom(event.target.value)} required/></label><label>Até<input type="date" value={to} onChange={(event)=>setTo(event.target.value)} required/></label><button className="primary-button" type="submit" disabled={loading}><CalendarDays size={17}/> Aplicar período</button></form>
    {error?<p className="form-error" role="alert">{error}</p>:null}
    {loading&&!summary?<div className="performance-skeleton" aria-label="Carregando desempenho"><span/><span/><span/><span/></div>:null}
    {summary?<><div className="performance-metrics">{metrics.map((metric)=>{const Icon=metric.icon;return <article className="performance-metric" key={metric.label}><Icon size={22}/><span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small></article>;})}</div>
      <section className="performance-panel"><div className="performance-panel-head"><div><p className="eyebrow">Período</p><h2>Visitas por dia</h2></div><small>{shortDate(summary.from)} a {shortDate(summary.to)}</small></div>
        {summary.daily.length?<div className="performance-days">{summary.daily.map((day)=><div className="performance-day" key={day.day}><span>{shortDate(day.day)}</span><div className="performance-bar-track"><span style={{width:`${Math.max(day.completed>0?5:0,day.completed/maxDaily*100)}%`}}/></div><strong>{day.completed}</strong></div>)}</div>:<p className="performance-empty">Ainda não há Visitas neste período.</p>}
      </section>
      {!aggregateOnly?<section className="performance-panel"><div className="performance-panel-head"><div><p className="eyebrow">Equipe</p><h2>Desempenho por Promotor</h2></div></div>
        {summary.promoters.length?<div className="performance-table-wrap"><table><thead><tr><th>Promotor</th><th>Cobertura</th><th>Visitas</th><th>Caixas</th><th>Incompletas</th></tr></thead><tbody>{summary.promoters.map((row)=><tr key={row.id}><td><strong>{row.name}</strong></td><td><div className="performance-coverage"><span>{row.coverage}%</span><div><span style={{width:`${Math.min(100,row.coverage)}%`}}/></div><small>{row.covered}/{row.planned}</small></div></td><td>{row.completed}</td><td>{row.boxes}</td><td>{row.incomplete}</td></tr>)}</tbody></table></div>:<p className="performance-empty">Nenhum Promotor com rota ou visita no período.</p>}
      </section>:null}
      <p className="performance-note">Cobertura = paradas da Rota com Visita concluída ÷ paradas planejadas. Visitas fora da Rota entram na contagem de Visitas, mas não na cobertura.</p>
    </>:null}
  </section>;
}
