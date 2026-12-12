import { useState, type FormEvent } from "react";
import { CheckCircle2, ClipboardList, Plus } from "lucide-react";
import { requestJson } from "./api-client";
import { formSections, type FormField, type FormKind } from "./form-fields-model";
import type { FieldPackage } from "./field-package";
import "./visit-forms.css";

type Props={visitId:string;products:FieldPackage["products"];fields:FieldPackage["formFields"];records:FieldPackage["formRecords"];online:boolean;onSaved:()=>Promise<void>};
const displayDate=(value:string)=>value.split("-").reverse().join("/");
const money=(value:number)=>value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

export function VisitForms({visitId,products,fields,records,online,onSaved}:Props){
  const [kind,setKind]=useState<FormKind>("validity");
  const [productId,setProductId]=useState("");
  const [expirationDate,setExpirationDate]=useState("");
  const [quantity,setQuantity]=useState("");
  const [observation,setObservation]=useState("");
  const [observedPrice,setObservedPrice]=useState("");
  const [competitorName,setCompetitorName]=useState("");
  const [competitorPrice,setCompetitorPrice]=useState("");
  const [extraValues,setExtraValues]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const currentFields=fields[kind]??[];
  const label=(key:string,fallback:string)=>currentFields.find((field)=>field.key===key)?.label??fallback;
  const extras=currentFields.filter((field)=>!field.locked&&field.active);
  const saved=records.filter((record)=>record.kind===kind);
  const registeredProducts=new Set(saved.map((record)=>record.product_id));

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");setNotice("");
    if(!online){setError("Conecte-se à internet para enviar o registro.");return;}
    if(!productId){setError("Selecione um Produto.");return;}
    const extraAnswers:Record<string,string|number|boolean>={};
    for(const field of extras){
      const raw=extraValues[field.key];
      if(raw===undefined||raw==="")continue;
      extraAnswers[field.key]=field.answerType==="number"?Number(raw):field.answerType==="yes_no"?raw==="true":raw;
    }
    const payload:Record<string,unknown>={kind,productId,extras:extraAnswers};
    if(kind==="validity"){payload.expirationDate=expirationDate;payload.quantity=Number(quantity);}
    if(kind==="stockout")payload.observation=observation;
    if(kind==="price"){
      payload.observedPrice=Number(observedPrice);payload.competitorName=competitorName;
      payload.competitorPrice=competitorPrice===""?null:Number(competitorPrice);
    }
    setBusy(true);
    try{
      await requestJson(`/api/visits/${visitId}/form-records`,{method:"POST",body:JSON.stringify(payload)});
      setProductId("");setExpirationDate("");setQuantity("");setObservation("");setObservedPrice("");setCompetitorName("");setCompetitorPrice("");setExtraValues({});
      setNotice("Registro salvo na Visita.");
      try{await onSaved();}catch{setError("Registro salvo, mas a lista não atualizou. Reabra a Jornada para consultar.");}
    }catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível salvar o registro");}
    finally{setBusy(false);}
  }

  return <section className="visit-forms" aria-label="Formulários da visita">
    <div className="visit-forms-heading"><ClipboardList size={21}/><div><h3>Registros da visita</h3><p>Preencha validade, ruptura e preços dos produtos encontrados neste PDV.</p></div></div>
    <div className="visit-forms-tabs" role="tablist" aria-label="Tipo de registro">{formSections.map((section)=><button type="button" role="tab" aria-selected={kind===section.kind} className={kind===section.kind?"active":""} key={section.kind} onClick={()=>{setKind(section.kind);setProductId("");setError("");setNotice("");}}>{section.title}<span>{records.filter((record)=>record.kind===section.kind).length}</span></button>)}</div>
    <form className="visit-forms-form" onSubmit={submit}>
      <label>{label("product_id","Produto")}<select value={productId} onChange={(event)=>setProductId(event.target.value)} required><option value="">Selecione um Produto</option>{products.map((product)=><option value={product.id} key={product.id} disabled={kind!=="validity"&&registeredProducts.has(product.id)}>{product.name}{product.brand?` · ${product.brand}`:""}{kind!=="validity"&&registeredProducts.has(product.id)?" · já registrado":""}</option>)}</select></label>
      {kind==="validity"?<div className="visit-forms-grid"><label>{label("expiration_date","Data de validade")}<input type="date" value={expirationDate} onChange={(event)=>setExpirationDate(event.target.value)} required/></label><label>{label("quantity","Quantidade")}<input type="number" min="1" step="1" value={quantity} onChange={(event)=>setQuantity(event.target.value)} required/></label></div>:null}
      {kind==="stockout"?<label>{label("observation","Observação")}<textarea value={observation} onChange={(event)=>setObservation(event.target.value)} maxLength={500} placeholder="O que aconteceu com o produto?"/></label>:null}
      {kind==="price"?<div className="visit-forms-grid"><label>{label("observed_price","Preço observado")}<input type="number" min="0" step="0.01" inputMode="decimal" value={observedPrice} onChange={(event)=>setObservedPrice(event.target.value)} required/></label><label>{label("competitor_name","Concorrente")}<input value={competitorName} onChange={(event)=>setCompetitorName(event.target.value)} maxLength={160}/></label><label>{label("competitor_price","Preço do concorrente")}<input type="number" min="0" step="0.01" inputMode="decimal" value={competitorPrice} onChange={(event)=>setCompetitorPrice(event.target.value)}/></label></div>:null}
      {extras.length?<div className="visit-forms-extras"><p className="eyebrow">Campos desta Empresa</p><div className="visit-forms-grid">{extras.map((field:FormField)=><label key={field.key}>{field.label}{field.required?" *":""}{field.answerType==="yes_no"?<select value={extraValues[field.key]??""} onChange={(event)=>setExtraValues((current)=>({...current,[field.key]:event.target.value}))} required={field.required}><option value="">Selecione</option><option value="true">Sim</option><option value="false">Não</option></select>:<input type={field.answerType==="date"?"date":field.answerType==="number"?"number":"text"} step={field.answerType==="number"?"any":undefined} maxLength={field.answerType==="text"?500:undefined} value={extraValues[field.key]??""} onChange={(event)=>setExtraValues((current)=>({...current,[field.key]:event.target.value}))} required={field.required}/>}</label>)}</div></div>:null}
      {error?<p className="form-error" role="alert">{error}</p>:null}{notice?<p className="success-banner" role="status">{notice}</p>:null}
      <button className="primary-button" type="submit" disabled={busy||!online||products.length===0}><Plus size={17}/>{busy?"Salvando...":"Salvar registro"}</button>
      {products.length===0?<p className="form-note">Vincule Produtos a este PDV antes de registrar formulários.</p>:null}
    </form>
    {saved.length?<div className="visit-forms-saved"><p className="eyebrow">Registros salvos</p>{saved.map((record)=>{const product=products.find((item)=>item.id===record.product_id);return <article key={record.id}><CheckCircle2 size={17}/><div><strong>{product?.name??"Produto"}</strong><span>{record.kind==="validity"&&record.expiration_date?`Validade ${displayDate(record.expiration_date)} · ${record.quantity} un.`:record.kind==="stockout"?(record.observation||"Ruptura registrada"):record.kind==="price"&&record.observed_price!==null?money(record.observed_price):"Registro salvo"}</span>{record.extras.length?<small>{record.extras.map((answer)=>`${answer.label}: ${typeof answer.value==="boolean"?(answer.value?"Sim":"Não"):answer.value}`).join(" · ")}</small>:null}</div></article>;})}</div>:null}
  </section>;
}
