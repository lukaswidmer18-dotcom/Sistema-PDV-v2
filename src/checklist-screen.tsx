import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, ListChecks, Pencil, Plus, X } from "lucide-react";
import { requestJson } from "./api-client";
import "./checklist-screen.css";

type Item = { localId:string; label:string; required:boolean; active:boolean; maxPhotos:number };
type Config = { draft:{version_number:number}|null; current:{version_number:number}|null; items:Array<{id:string;label:string;required:number;active:number;max_photos:number}> };
const initialChecklist: Omit<Item,"localId">[] = [
  {label:"FOTO DA FACHADA",maxPhotos:1,required:true,active:true},
  {label:"EXPOSIÇÃO DOS PRODUTOS",maxPhotos:30,required:true,active:true},
  {label:"PESQUISA DE PREÇO",maxPhotos:20,required:true,active:true},
  {label:"PRODUTO & VALIDADE",maxPhotos:2,required:true,active:true},
  {label:"REGISTRAR IMAGEM - SAÍDA / FACHADA",maxPhotos:1,required:true,active:true},
];

export function ChecklistScreen() {
  const [items,setItems] = useState<Item[]>([]);
  const [editing,setEditing] = useState<Item|null>(null);
  const [version,setVersion] = useState("");
  const [dirty,setDirty] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  useEffect(() => { requestJson<Config>("/api/checklist/config").then((data) => {
    if (!data.draft && !data.current) {
      setItems(initialChecklist.map((item) => ({...item,localId:crypto.randomUUID()})));
      setVersion("Modelo inicial"); setDirty(true);
    } else {
      setItems(data.items.map((item) => ({localId:item.id,label:item.label,required:Boolean(item.required),active:Boolean(item.active),maxPhotos:item.max_photos})));
      setVersion(data.draft ? `Rascunho ${data.draft.version_number}` : `Baseado na versão ${data.current?.version_number}`);
    }
  }).catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar o checklist")); },[]);

  function patchItem(localId:string,patch:Partial<Item>) { setItems((current) => current.map((item) => item.localId===localId ? {...item,...patch} : item));setDirty(true);setNotice(""); }
  function move(index:number,direction:number) { const target=index+direction;if(target<0||target>=items.length)return;const next=[...items];[next[index],next[target]]=[next[target],next[index]];setItems(next);setDirty(true);setNotice(""); }
  function finishEdit() {
    if (!editing) return;
    const label=editing.label.trim();
    if (!label || label.length>240 || !Number.isInteger(editing.maxPhotos) || editing.maxPhotos<1 || editing.maxPhotos>30) { setError("Informe a descrição e um limite de 1 a 30 fotos.");return; }
    if (items.some((item) => item.localId===editing.localId)) patchItem(editing.localId,{...editing,label});
    else { setItems((current) => [...current,{...editing,label}]);setDirty(true); }
    setEditing(null);setError("");
  }
  async function save() {
    setBusy(true);setError("");setNotice("");
    try {
      await requestJson("/api/checklist/draft",{method:"PUT",body:JSON.stringify({items:items.map(({label,required,active,maxPhotos}) => ({label,required,active,maxPhotos}))})});
      setVersion("Rascunho salvo");setDirty(false);setNotice("Rascunho salvo. Os Promotores ainda não recebem este checklist.");
    } catch(cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar o checklist"); }
    finally {setBusy(false);}
  }

  const editor = editing ? <div className="photo-checklist-editor">
    <label className="photo-checklist-description"><span>Descrição do item</span><input autoFocus maxLength={240} value={editing.label} onChange={(event) => setEditing({...editing,label:event.target.value})} placeholder="Descrição do item" /></label>
    <label className="photo-checklist-type"><span>Tipo</span><select value="photo" disabled><option value="photo">Foto</option></select></label>
    <label className="photo-checklist-max"><span>MÁX. DE FOTOS</span><input type="number" min={1} max={30} value={editing.maxPhotos} onChange={(event) => setEditing({...editing,maxPhotos:Number(event.target.value)})}/></label>
    <label className="photo-checklist-check"><input type="checkbox" checked={editing.required} onChange={(event) => setEditing({...editing,required:event.target.checked})}/> Obrigatório pra concluir a visita</label>
    <label className="photo-checklist-check"><input type="checkbox" checked={editing.active} onChange={(event) => setEditing({...editing,active:event.target.checked})}/> Item ativo</label>
    <div className="photo-checklist-editor-footer">{items.some((item) => item.localId===editing.localId) ? <button className="photo-checklist-remove" type="button" onClick={() => {setItems(items.filter((item) => item.localId!==editing.localId));setEditing(null);setDirty(true);}}>Remover item</button> : null}<button className="photo-checklist-close" type="button" aria-label="Cancelar edição" onClick={() => setEditing(null)}><X size={19}/></button><button className="photo-checklist-done" type="button" onClick={finishEdit}><Check size={17}/> Concluído</button></div>
  </div> : null;

  return <section className="photo-checklist-page">
    <header className="photo-checklist-header"><div><p className="eyebrow">Operação de campo</p><h1><ListChecks size={30}/> Checklist de Fotos</h1><p>Define as perguntas e fotos que o promotor precisa preencher pra concluir uma visita. Vale pra todos os PDVs desta Empresa.</p></div><button className="photo-checklist-new" type="button" onClick={() => {setEditing({localId:crypto.randomUUID(),label:"",required:true,active:true,maxPhotos:1});setError("");}}><Plus size={20}/> Novo Item</button></header>
    <div className="photo-checklist-state"><strong>{version}</strong><span>{dirty?"Alterações ainda não salvas":"Sem alterações pendentes"}</span><span>Este rascunho ainda não é aplicado às visitas.</span></div>
    <div className="photo-checklist-list">{items.map((item,index) => <div className="photo-checklist-card" key={item.localId}><div className="photo-checklist-row">
      <div className="photo-checklist-arrows"><button type="button" aria-label={`Mover ${item.label} para cima`} disabled={index===0} onClick={() => move(index,-1)}><ArrowUp size={17}/></button><button type="button" aria-label={`Mover ${item.label} para baixo`} disabled={index===items.length-1} onClick={() => move(index,1)}><ArrowDown size={17}/></button></div>
      <button className="photo-checklist-label" type="button" onClick={() => setEditing({...item})}>{item.label}<Pencil size={15}/></button>
      <span className="photo-checklist-count">Máx. {item.maxPhotos} {item.maxPhotos===1?"foto":"fotos"}</span>
      <button className={`photo-checklist-pill ${item.required?"required":"optional"}`} type="button" onClick={() => patchItem(item.localId,{required:!item.required})}>{item.required?"Obrigatório":"Opcional"}</button>
      <button className={`photo-checklist-pill ${item.active?"active":"inactive"}`} type="button" onClick={() => patchItem(item.localId,{active:!item.active})}>{item.active?"Ativo":"Inativo"}</button>
    </div>{editing?.localId===item.localId?editor:null}</div>)}
    {editing && !items.some((item) => item.localId===editing.localId) ? editor : null}
    </div>
    {error?<p className="form-error" role="alert">{error}</p>:null}{notice?<p className="success-banner" role="status">{notice}</p>:null}
    <footer className="photo-checklist-footer"><button className="photo-checklist-done" type="button" onClick={save} disabled={busy||!dirty||Boolean(editing)}>{busy?"Salvando...":"Salvar rascunho"}</button><small>A publicação ficará disponível quando a captura e o envio das fotos estiverem integrados à visita.</small></footer>
  </section>;
}
