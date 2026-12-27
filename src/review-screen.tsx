import { useEffect, useState } from "react";
import { AlertTriangle, Check, ClipboardCheck, X } from "lucide-react";
import { requestJson } from "./api-client";
import { VisitPhotosPanel } from "./visit-photos-panel";
import "./review-screen.css";

type ReviewItem={id:string;reason:string;audience:string;created_at:string;active:number;resolved_at:string|null;resolution_note:string|null;visit_id:string;visit_status:string;incomplete_reason:string|null;sequence_justification:string|null;promoter_name:string;pdv_name:string;clifor:string;reviewer_name:string|null;reviewer_role:string|null};
const reasonLabel=(reason:string)=>reason==="route_deviation"?"Desvio da Rota":reason==="out_of_order"?"Fora de ordem":reason==="incomplete_without_facade"?"Visita incompleta sem foto da fachada":reason==="closed_by_system"?"Visita esquecida, encerrada pelo sistema":reason==="closed_by_admin"?"Encerrada pelo Admin":reason==="annulled"?"Visita anulada":reason==="before_facade"?"Registro anterior à foto da fachada":reason==="duplicate_visit"?"Segunda Visita completa recusada (duplicada)":reason;
const deciderLabel=(role:string|null)=>role==="supervisor"?"Decidida pelo Supervisor":null;
const dateTime=(value:string)=>new Date(value.replace(" ","T")+(value.length===19?"Z":"")).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});

export function ReviewScreen(){
  const [state,setState]=useState<"pending"|"resolved">("pending");
  const [page,setPage]=useState(1);
  const [items,setItems]=useState<ReviewItem[]>([]);
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [editing,setEditing]=useState<string|null>(null);
  const [photosOf,setPhotosOf]=useState<string|null>(null);
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState(false);
  async function load(currentState=state,currentPage=page){
    setLoading(true);setError("");
    try{
      const result=await requestJson<{items:ReviewItem[];hasMore:boolean}>(`/api/review?state=${currentState}&page=${currentPage}`);
      // Decidir o último item de uma página depois da primeira deixa a página vazia: volta uma página em vez de mostrar "nenhuma pendência".
      if(!result.items.length&&currentPage>1){setPage(currentPage-1);return;}
      setItems(result.items);setHasMore(result.hasMore);
    }
    catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível carregar a Revisão");}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load(state,page);},[state,page]);
  async function resolve(id:string){
    if(note.trim().length<5){setError("Escreva a decisão com pelo menos 5 caracteres.");return;}
    setBusy(true);setError("");setNotice("");
    try{await requestJson(`/api/review/${id}/resolve`,{method:"PATCH",body:JSON.stringify({note})});setEditing(null);setNote("");setNotice("Pendência revisada. A decisão ficou registrada.");await load();}
    catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível registrar a decisão");}
    finally{setBusy(false);}
  }
  function changeState(value:"pending"|"resolved"){setState(value);setPage(1);setEditing(null);setNotice("");}
  return <section className="review-page"><header className="review-header"><p className="eyebrow">Operação de campo</p><h1><AlertTriangle aria-hidden="true"/> Revisão</h1><p>Analise desvios de Rota e Visitas incompletas. Cada decisão fica vinculada ao responsável.</p></header>
    <div className="review-tabs" role="tablist" aria-label="Estado da revisão"><button type="button" role="tab" aria-selected={state==="pending"} className={state==="pending"?"active":""} onClick={()=>changeState("pending")}>Pendentes</button><button type="button" role="tab" aria-selected={state==="resolved"} className={state==="resolved"?"active":""} onClick={()=>changeState("resolved")}>Revisadas</button></div>
    {error?<p className="form-error" role="alert">{error}</p>:null}{notice?<p className="success-banner" role="status">{notice}</p>:null}
    {loading&&!items.length?<div className="review-skeleton" aria-label="Carregando pendências"><span/><span/><span/></div>:null}
    {!loading?<div className="review-list">{items.length?items.map((item)=><article className="review-card" key={item.id}><div className="review-card-top"><span className="review-kind"><AlertTriangle size={16}/>{reasonLabel(item.reason)}</span><time>{dateTime(item.created_at)}</time></div><h2>{item.pdv_name}</h2><p className="review-meta">{item.promoter_name} · Clifor {item.clifor} · Visita {item.visit_status==="IN_PROGRESS"?"em andamento":item.visit_status==="INCOMPLETE"?"incompleta":item.visit_status==="COMPLETED"?"concluída":item.visit_status}</p>
      {item.sequence_justification?<div className="review-reason"><strong>Justificativa da Rota</strong><p>{item.sequence_justification}</p></div>:null}
      {item.incomplete_reason?<div className="review-reason"><strong>Motivo da Visita incompleta</strong><p>{item.incomplete_reason}</p></div>:null}
      <button className="ghost-button" type="button" aria-expanded={photosOf===item.id} onClick={()=>setPhotosOf(photosOf===item.id?null:item.id)}>{photosOf===item.id?"Ocultar fotos e checklist":"Ver fotos e checklist"}</button>{photosOf===item.id?<VisitPhotosPanel visitId={item.visit_id}/>:null}
      {state==="resolved"?<div className="review-resolution"><ClipboardCheck size={18}/><div><strong>{item.reviewer_name??"Responsável"} · {item.resolved_at?dateTime(item.resolved_at):""}</strong>{deciderLabel(item.reviewer_role)?<span className="review-decider">{deciderLabel(item.reviewer_role)}</span>:null}<p>{item.resolution_note}</p></div></div>:null}
      {state==="pending"?<div className="review-card-foot">{editing===item.id?<div className="review-editor"><label>Decisão da revisão<textarea autoFocus value={note} onChange={(event)=>setNote(event.target.value)} minLength={5} maxLength={500} placeholder="Registre o que foi conferido e a decisão tomada"/></label><div><button className="ghost-button" type="button" onClick={()=>{setEditing(null);setNote("");}}><X size={16}/> Cancelar</button><button className="primary-button" type="button" disabled={busy||note.trim().length<5} onClick={()=>void resolve(item.id)}><Check size={17}/>{busy?"Salvando...":"Marcar como revisada"}</button></div></div>:<button className="primary-button" type="button" onClick={()=>{setEditing(item.id);setNote("");setError("");}}>Registrar decisão</button>}</div>:null}
    </article>):<div className="review-empty"><ClipboardCheck size={29}/><h2>{state==="pending"?"Nenhuma pendência":"Nenhuma revisão concluída"}</h2><p>{state==="pending"?"Desvios de Rota e Visitas incompletas que exigem análise aparecerão aqui.":"As decisões registradas aparecerão aqui."}</p></div>}</div>:null}
    <nav className="review-pagination" aria-label="Páginas da revisão"><button className="ghost-button" type="button" disabled={page===1||loading} onClick={()=>setPage((value)=>value-1)}>Anterior</button><span>Página {page}</span><button className="ghost-button" type="button" disabled={!hasMore||loading} onClick={()=>setPage((value)=>value+1)}>Próxima</button></nav>
    <p className="review-note">Marcar como revisada registra a análise; não muda o resultado da Visita.</p>
  </section>;
}
