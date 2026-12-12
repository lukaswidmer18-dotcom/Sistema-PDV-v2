export type PlannedRow={promoter_id:string;username:string;planned:number;covered:number};
export type VisitRow={promoter_id:string;username:string;completed:number;incomplete:number;not_attended:number;boxes:number};
export type DailyRow={day:string;completed:number;boxes:number};

export function summarizePerformance(plannedRows:PlannedRow[],visitRows:VisitRow[],dailyRows:DailyRow[]){
  const byPromoter=new Map<string,{id:string;name:string;planned:number;covered:number;completed:number;incomplete:number;notAttended:number;boxes:number}>();
  for(const row of plannedRows)byPromoter.set(row.promoter_id,{id:row.promoter_id,name:row.username,planned:Number(row.planned),covered:Number(row.covered),completed:0,incomplete:0,notAttended:0,boxes:0});
  for(const row of visitRows){
    const entry=byPromoter.get(row.promoter_id)??{id:row.promoter_id,name:row.username,planned:0,covered:0,completed:0,incomplete:0,notAttended:0,boxes:0};
    entry.completed=Number(row.completed);entry.incomplete=Number(row.incomplete);entry.notAttended=Number(row.not_attended);entry.boxes=Number(row.boxes);byPromoter.set(row.promoter_id,entry);
  }
  const promoters=[...byPromoter.values()].map((row)=>({...row,coverage:row.planned?Math.round(row.covered/row.planned*1000)/10:0}))
    .sort((a,b)=>b.coverage-a.coverage||b.completed-a.completed||a.name.localeCompare(b.name,"pt-BR"));
  const total=promoters.reduce((result,row)=>({
    planned:result.planned+row.planned,covered:result.covered+row.covered,completed:result.completed+row.completed,
    incomplete:result.incomplete+row.incomplete,notAttended:result.notAttended+row.notAttended,boxes:result.boxes+row.boxes,
  }),{planned:0,covered:0,completed:0,incomplete:0,notAttended:0,boxes:0});
  return {totals:{...total,coverage:total.planned?Math.round(total.covered/total.planned*1000)/10:0,promoters:promoters.length},promoters,
    daily:dailyRows.map((row)=>({day:row.day,completed:Number(row.completed),boxes:Number(row.boxes)}))};
}
