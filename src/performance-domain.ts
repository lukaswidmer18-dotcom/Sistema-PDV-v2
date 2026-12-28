import { localDateInTimeZone } from "./visit-domain";

export type PlannedRow={promoter_id:string;username:string;planned:number;covered:number};
export type VisitRow={promoter_id:string;username:string;completed:number;incomplete:number;not_attended:number;boxes:number};
export type DailyRow={day:string;completed:number;boxes:number};
export type RegionPlannedRow={region_id:string;region_name:string;planned:number;covered:number;route_promoters:number};
export type RegionVisitRow={region_id:string;region_name:string;completed:number;incomplete:number;not_attended:number;boxes:number};
export type Period={from:string;to:string};

/** O dia da Rota fecha às 03:00 locais do dia seguinte (ticket 12, item 9; mesma hora que encerra Visitas esquecidas). */
export const ROUTE_DAY_CLOSING_HOUR=3;
/** Região com menos Promotores com Rota que isto não aparece sozinha para a Diretoria (ticket 20, item 18; limite a calibrar). */
export const MIN_PROMOTERS_PER_REGION_FOR_DIRECTORATE=3;

/**
 * Por Região, a data a partir da qual a Rota ainda NÃO fechou: um dia de Rota conta quando `route_date < corte`.
 * Regiões com fuso inválido ficam de fora (sem corte, nada fecha).
 */
export function routeDayCutoffs(regions:Array<{id:string;time_zone:string}>,now:Date):Record<string,string>{
  const shifted=new Date(now.getTime()-ROUTE_DAY_CLOSING_HOUR*3_600_000);
  const cutoffs:Record<string,string>={};
  for(const region of regions){const date=localDateInTimeZone(shifted,region.time_zone);if(date)cutoffs[region.id]=date;}
  return cutoffs;
}

/** Deslocamento do fuso em relação ao UTC, em minutos, no instante dado (negativo a oeste). Fuso inválido: 0. */
export function utcOffsetMinutes(timeZone:string,at:Date):number{
  try{
    const parts=new Intl.DateTimeFormat("en",{timeZone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(at);
    const value=(type:string)=>Number(parts.find((part)=>part.type===type)?.value);
    const wall=Date.UTC(value("year"),value("month")-1,value("day"),value("hour"),value("minute"),value("second"));
    return Math.round((wall-Math.floor(at.getTime()/1000)*1000)/60_000);
  }catch{return 0;}
}

/** Chave reservada no JSON de cortes com o deslocamento de fuso de cada Região, para achar a revisão vigente às 00:00 locais. */
export const OFFSETS_KEY="@offsets";

/**
 * Parâmetro de dia da Rota das consultas de Cobertura: os cortes de `routeDayCutoffs` mais, em `@offsets`, o deslocamento do fuso
 * de cada Região. Nada além do corte e do fuso entra aqui.
 */
export function routeDayParams(regions:Array<{id:string;time_zone:string}>,now:Date):Record<string,unknown>{
  const offsets:Record<string,number>={};
  for(const region of regions)offsets[region.id]=utcOffsetMinutes(region.time_zone,now);
  return {...routeDayCutoffs(regions,now),[OFFSETS_KEY]:offsets};
}

export function addCalendarDays(value:string,days:number):string{
  const [year,month,day]=value.split("-").map(Number);
  return new Date(Date.UTC(year,month-1,day+days)).toISOString().slice(0,10);
}

/** Um ponto por dia do período, com zero nos dias sem Visita, para o gráfico não esconder dias vazios. */
export function fillDailyGaps(from:string,to:string,rows:DailyRow[]):Array<{day:string;completed:number;boxes:number}>{
  const byDay=new Map(rows.map((row)=>[row.day,row]));
  const days:Array<{day:string;completed:number;boxes:number}>=[];
  for(let day=from;day<=to&&days.length<=366;day=addCalendarDays(day,1)){
    const row=byDay.get(day);days.push({day,completed:Number(row?.completed??0),boxes:Number(row?.boxes??0)});
  }
  return days;
}

/** Cobertura sem paradas encerradas é "sem dado" (null), nunca 0%: 0% diria que o Promotor não visitou nada. */
export function coveragePercent(covered:number,planned:number):number|null{
  return planned>0?Math.round(covered/planned*1000)/10:null;
}
const compareCoverage=(a:number|null,b:number|null)=>(b??-1)-(a??-1);

export function summarizePerformance(plannedRows:PlannedRow[],visitRows:VisitRow[],dailyRows:DailyRow[],period?:Period){
  const byPromoter=new Map<string,{id:string;name:string;planned:number;covered:number;completed:number;incomplete:number;notAttended:number;boxes:number}>();
  for(const row of plannedRows)byPromoter.set(row.promoter_id,{id:row.promoter_id,name:row.username,planned:Number(row.planned),covered:Number(row.covered),completed:0,incomplete:0,notAttended:0,boxes:0});
  for(const row of visitRows){
    const entry=byPromoter.get(row.promoter_id)??{id:row.promoter_id,name:row.username,planned:0,covered:0,completed:0,incomplete:0,notAttended:0,boxes:0};
    entry.completed=Number(row.completed);entry.incomplete=Number(row.incomplete);entry.notAttended=Number(row.not_attended);entry.boxes=Number(row.boxes);byPromoter.set(row.promoter_id,entry);
  }
  const promoters=[...byPromoter.values()].map((row)=>({...row,coverage:coveragePercent(row.covered,row.planned)}))
    .sort((a,b)=>compareCoverage(a.coverage,b.coverage)||b.completed-a.completed||a.name.localeCompare(b.name,"pt-BR"));
  const total=promoters.reduce((result,row)=>({
    planned:result.planned+row.planned,covered:result.covered+row.covered,completed:result.completed+row.completed,
    incomplete:result.incomplete+row.incomplete,notAttended:result.notAttended+row.notAttended,boxes:result.boxes+row.boxes,
  }),{planned:0,covered:0,completed:0,incomplete:0,notAttended:0,boxes:0});
  return {totals:{...total,coverage:coveragePercent(total.covered,total.planned),promoters:promoters.length},promoters,
    daily:period?fillDailyGaps(period.from,period.to,dailyRows):dailyRows.map((row)=>({day:row.day,completed:Number(row.completed),boxes:Number(row.boxes)}))};
}

type RegionFigures={planned:number;covered:number;completed:number;incomplete:number;notAttended:number;boxes:number;promoters:number};
const emptyFigures=():RegionFigures=>({planned:0,covered:0,completed:0,incomplete:0,notAttended:0,boxes:0,promoters:0});
const addFigures=(a:RegionFigures,b:RegionFigures):RegionFigures=>({planned:a.planned+b.planned,covered:a.covered+b.covered,completed:a.completed+b.completed,incomplete:a.incomplete+b.incomplete,notAttended:a.notAttended+b.notAttended,boxes:a.boxes+b.boxes,promoters:a.promoters+b.promoters});

/** Regiões que não aparecem sozinhas para a Diretoria: menos de `minPromoters` Promotores com Rota no período. */
export function groupedRegionIds(plannedRows:RegionPlannedRow[],visitRows:RegionVisitRow[],minPromoters=MIN_PROMOTERS_PER_REGION_FOR_DIRECTORATE):string[]{
  const promoters=new Map<string,number>(visitRows.map((row)=>[row.region_id,0]));
  for(const row of plannedRows)promoters.set(row.region_id,Number(row.route_promoters));
  return [...promoters].filter(([,count])=>count<minPromoters).map(([id])=>id);
}

/**
 * Visão da Diretoria: só somas por Região, sem Promotor. Região com menos de `minPromoters` Promotores com Rota não aparece
 * sozinha: entra no total da Empresa e, se juntas somarem Promotores suficientes, numa linha "Outras Regiões".
 * `promotersTotal` vem de uma contagem da Empresa inteira (um Promotor que mudou de Região não conta duas vezes).
 * `groupedPromoters` é a mesma contagem só nas Regiões agrupadas; sem ele vale a soma por Região.
 */
export function summarizeAggregatePerformance(plannedRows:RegionPlannedRow[],visitRows:RegionVisitRow[],dailyRows:DailyRow[],promotersTotal:number,period:Period,minPromoters=MIN_PROMOTERS_PER_REGION_FOR_DIRECTORATE,groupedPromoters?:number){
  const byRegion=new Map<string,RegionFigures&{id:string;name:string}>();
  const entry=(id:string,name:string)=>{const found=byRegion.get(id)??{id,name,...emptyFigures()};byRegion.set(id,found);return found;};
  for(const row of plannedRows){const region=entry(row.region_id,row.region_name);region.planned=Number(row.planned);region.covered=Number(row.covered);region.promoters=Number(row.route_promoters);}
  for(const row of visitRows){const region=entry(row.region_id,row.region_name);region.completed=Number(row.completed);region.incomplete=Number(row.incomplete);region.notAttended=Number(row.not_attended);region.boxes=Number(row.boxes);}
  const all=[...byRegion.values()];
  const visible=all.filter((region)=>region.promoters>=minPromoters);
  const hidden=all.filter((region)=>region.promoters<minPromoters);
  const withCoverage=<T extends RegionFigures>(figures:T)=>({...figures,coverage:coveragePercent(figures.covered,figures.planned)});
  const regions=visible.map(withCoverage).sort((a,b)=>compareCoverage(a.coverage,b.coverage)||b.completed-a.completed||a.name.localeCompare(b.name,"pt-BR"));
  const grouped=hidden.reduce(addFigures,emptyFigures());
  const total=all.reduce(addFigures,emptyFigures());
  const others=groupedPromoters??grouped.promoters;
  return {
    totals:{...withCoverage(total),promoters:promotersTotal},
    regions,
    otherRegions:hidden.length&&others>=minPromoters?{regionCount:hidden.length,...withCoverage(grouped),promoters:others}:null,
    daily:fillDailyGaps(period.from,period.to,dailyRows),
  };
}
