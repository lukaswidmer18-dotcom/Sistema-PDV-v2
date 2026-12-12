import { useEffect, useState } from "react";
import { requestJson } from "./api-client";

type ChecklistItem = { label: string; required: boolean; maxPhotos: number };
type ChecklistConfig = { draft: { version_number:number } | null; current: { version_number:number } | null; items: Array<{label:string;required:number;max_photos:number}> };
const referenceItems: ChecklistItem[] = [
  {label:"Foto da fachada",required:true,maxPhotos:1},
  {label:"Exposição dos produtos",required:true,maxPhotos:30},
  {label:"Pesquisa de preço",required:true,maxPhotos:20},
  {label:"Produto e validade",required:true,maxPhotos:2},
  {label:"Imagem de saída / fachada",required:true,maxPhotos:1},
];

export function ChecklistScreen() {
  const [items,setItems] = useState<ChecklistItem[]>([]);
  const [version,setVersion] = useState<string>("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  useEffect(() => { requestJson<ChecklistConfig>("/api/checklist/config").then((data) => {
    setItems(data.items.map((item) => ({label:item.label,required:Boolean(item.required),maxPhotos:item.max_photos})));
    setVersion(data.draft ? `Rascunho ${data.draft.version_number}` : data.current ? `Baseado na versão ${data.current.version_number}` : "Novo rascunho");
  }).catch((cause) => setError(cause instanceof Error ? cause.message : "Falha ao carregar checklist")); },[]);
  function change(index:number,patch:Partial<ChecklistItem>) { setItems((current) => current.map((item,position) => position===index ? {...item,...patch} : item)); setNotice(""); }
  function move(index:number,step:number) { const next=[...items]; const target=index+step; if(target<0||target>=next.length)return; [next[index],next[target]]=[next[target],next[index]]; setItems(next); setNotice(""); }
  async function save() { setBusy(true);setError("");setNotice("");try { await requestJson("/api/checklist/draft",{method:"PUT",body:JSON.stringify({items})});setNotice("Rascunho salvo. Ele ainda não altera as visitas dos Promotores.");setVersion("Rascunho salvo"); } catch(cause) { setError(cause instanceof Error ? cause.message : "Falha ao salvar checklist"); } finally {setBusy(false);} }
  return <section className="panel data-panel checklist-builder">
    <div className="checklist-heading"><div><p className="eyebrow">Operação de campo</p><h1>Checklist de Fotos</h1><p className="lede compact">Defina as fotos que devem compor a visita. A ordem desta lista será a ordem no celular do Promotor.</p></div><div className="checklist-heading-actions"><button className="ghost-button" type="button" onClick={() => setItems(referenceItems.map((item) => ({...item})))} disabled={items.length>0}>Usar modelo da referência</button><button className="primary-button" type="button" onClick={() => setItems([...items,{label:"",required:true,maxPhotos:1}])}>+ Novo item</button></div></div>
    <p className="checklist-version">{version} · {items.length} {items.length===1?"item":"itens"}</p>
    {items.map((item,index) => <div className="checklist-edit-row" key={index}>
      <div className="checklist-order"><button type="button" aria-label={`Subir item ${index+1}`} disabled={index===0} onClick={() => move(index,-1)}>↑</button><button type="button" aria-label={`Descer item ${index+1}`} disabled={index===items.length-1} onClick={() => move(index,1)}>↓</button></div>
      <label>Nome do item<input value={item.label} maxLength={240} onChange={(event) => change(index,{label:event.target.value})} placeholder="Ex.: Foto da fachada" /></label>
      <label>Máximo de fotos<input type="number" min="1" max="30" value={item.maxPhotos} onChange={(event) => change(index,{maxPhotos:Number(event.target.value)})}/></label>
      <label className="checklist-required"><input type="checkbox" checked={item.required} onChange={(event) => change(index,{required:event.target.checked})}/> Obrigatório</label>
      <button className="ghost-button" type="button" onClick={() => setItems(items.filter((_,position) => position!==index))}>Remover</button>
    </div>)}
    {!items.length ? <p className="lede">Nenhum item. Clique em “Novo item” para começar.</p> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p className="success-banner" role="status">{notice}</p> : null}
    <div className="checklist-actions"><button className="primary-button" type="button" onClick={save} disabled={busy||items.some((item) => !item.label.trim()||!Number.isInteger(item.maxPhotos)||item.maxPhotos<1||item.maxPhotos>30)}>{busy?"Salvando...":"Salvar rascunho"}</button><small>Publicação disponível após a captura e o envio das fotos estarem integrados à Visita.</small></div>
  </section>;
}
