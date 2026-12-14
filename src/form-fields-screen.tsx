import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, LockKeyhole, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { requestJson } from "./api-client";
import { coreFields, extraAnswerTypes, formSections, type FormField, type FormKind } from "./form-fields-model";
import "./form-fields-screen.css";

type Forms = Record<FormKind,FormField[]>;
const typeLabel:Record<FormField["answerType"],string> = {
  product:"Produto",date:"Data",integer:"Inteiro",money:"Moeda",text:"Texto",yes_no:"Sim ou não",number:"Número",
};

/** Cadeado só nos campos do sistema que a Empresa não pode desativar nem tornar opcionais. */
const fixedField = (field: FormField) => field.locked && !field.adjustable;

export function FormFieldsScreen() {
  const [forms,setForms] = useState<Forms>({validity:[],stockout:[],price:[]});
  const [loading,setLoading] = useState(true);
  const [editing,setEditing] = useState<string|null>(null);
  const [dirty,setDirty] = useState<Partial<Record<FormKind,boolean>>>({});
  const [saving,setSaving] = useState<FormKind|null>(null);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  useEffect(() => { requestJson<{forms:Forms}>("/api/form-fields/config")
    .then(({forms}) => setForms(forms))
    .catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar os campos"))
    .finally(() => setLoading(false)); },[]);

  function update(kind:FormKind,key:string,patch:Partial<FormField>) {
    setForms((current) => ({...current,[kind]:current[kind].map((field) => field.key===key?{...field,...patch}:field)}));
    setDirty((current) => ({...current,[kind]:true}));setNotice("");
  }
  function move(kind:FormKind,index:number,direction:number) {
    const target=index+direction;
    if(target<0||target>=forms[kind].length)return;
    const fields=[...forms[kind]];[fields[index],fields[target]]=[fields[target],fields[index]];
    setForms((current) => ({...current,[kind]:fields}));setDirty((current) => ({...current,[kind]:true}));setNotice("");
  }
  function add(kind:FormKind) {
    if(forms[kind].length>=40){setError("Cada formulário aceita até 40 campos.");return;}
    const field:FormField={key:`extra_${crypto.randomUUID()}`,label:"",answerType:"text",required:false,active:true,locked:false};
    setForms((current) => ({...current,[kind]:[...current[kind],field]}));setDirty((current) => ({...current,[kind]:true}));setEditing(`${kind}:${field.key}`);setError("");setNotice("");
  }
  function remove(kind:FormKind,key:string) {
    setForms((current) => ({...current,[kind]:current[kind].filter((field) => field.key!==key)}));
    setDirty((current) => ({...current,[kind]:true}));setEditing(null);setNotice("");
  }
  async function save(kind:FormKind) {
    const fields=forms[kind].map((field) => ({...field,label:field.label.trim()}));
    if(fields.some((field) => !field.label || field.label.length>120)){setError("Preencha o rótulo de todos os campos antes de salvar.");return;}
    if(coreFields[kind].some((core) => !fields.some((field) => field.key===core.key))){setError("Os campos essenciais precisam estar presentes.");return;}
    setSaving(kind);setError("");setNotice("");
    try {
      await requestJson(`/api/form-fields/${kind}`,{method:"PUT",body:JSON.stringify({fields})});
      setForms((current) => ({...current,[kind]:fields}));
      setDirty((current) => ({...current,[kind]:false}));setEditing(null);
      setNotice(`${formSections.find((section) => section.kind===kind)?.title} salvo para esta Empresa.`);
    } catch(cause) {setError(cause instanceof Error ? cause.message : "Não foi possível salvar os campos");}
    finally {setSaving(null);}
  }

  return <section className="form-fields-page">
    <header className="form-fields-header"><div><p className="eyebrow">Operação de campo</p><h1><SlidersHorizontal aria-hidden="true"/> Campos dos Formulários</h1><p>Edite os rótulos de Validade, Ruptura e Pesquisa de Preço e crie campos extras para esta Empresa. Campos com cadeado são essenciais ao registro e não podem ser desativados. Os demais campos do sistema podem ser desativados ou tornados obrigatórios.</p></div></header>
    {loading?<div className="form-fields-loading" aria-label="Carregando campos dos formulários"><span/><span/><span/></div>:formSections.map(({kind,title,description}) => <section className="form-fields-card" key={kind} aria-label={title}>
      <div className="form-fields-card-head"><div><p className="eyebrow">Formulário</p><h2>{title}</h2><p>{description}</p></div><button className="form-fields-add" type="button" onClick={() => add(kind)}><Plus size={18}/> Novo Campo</button></div>
      <div className="form-fields-table-wrap"><table className="form-fields-table"><thead><tr><th>Ordem</th><th>Rótulo</th><th>Tipo</th><th>Obrigatório</th><th>Ativo</th><th>Ações</th></tr></thead><tbody>
        {forms[kind].map((field,index) => {const isEditing=editing===`${kind}:${field.key}`;return <tr key={field.key} className={isEditing?"editing":""}>
          <td><div className="form-fields-order"><button type="button" aria-label={`Subir ${field.label||"campo"}`} disabled={index===0} onClick={() => move(kind,index,-1)}><ArrowUp size={16}/></button><button type="button" aria-label={`Descer ${field.label||"campo"}`} disabled={index===forms[kind].length-1} onClick={() => move(kind,index,1)}><ArrowDown size={16}/></button></div></td>
          <td><div className="form-fields-label">{fixedField(field)?<LockKeyhole size={15} aria-label="Campo essencial: não pode ser desativado nem deixar de ser obrigatório"/>:null}{isEditing?<input autoFocus maxLength={120} aria-label="Rótulo do campo" value={field.label} onChange={(event) => update(kind,field.key,{label:event.target.value})} placeholder="Nome do campo"/>:<span>{field.label||"Novo campo"}</span>}</div></td>
          <td>{isEditing&&!field.locked?<select aria-label="Tipo do campo" value={field.answerType} onChange={(event) => update(kind,field.key,{answerType:event.target.value as FormField["answerType"]})}>{extraAnswerTypes.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}</select>:<span className="form-fields-type">{typeLabel[field.answerType]}</span>}</td>
          <td><label className="form-fields-toggle"><input type="checkbox" checked={field.required} disabled={fixedField(field)} onChange={(event) => update(kind,field.key,{required:event.target.checked})}/><span>{field.required?"Sim":"Não"}</span></label></td>
          <td><label className="form-fields-toggle"><input type="checkbox" checked={field.active} disabled={fixedField(field)} onChange={(event) => update(kind,field.key,{active:event.target.checked})}/><span>{field.active?"Ativo":"Inativo"}</span></label></td>
          <td><div className="form-fields-actions">{isEditing?<button type="button" aria-label="Concluir edição" onClick={() => setEditing(null)}><Check size={17}/></button>:<button type="button" aria-label={`Editar ${field.label}`} onClick={() => setEditing(`${kind}:${field.key}`)}><Pencil size={17}/></button>}{!field.locked?<button type="button" aria-label={`Remover ${field.label||"campo"}`} onClick={() => remove(kind,field.key)}><Trash2 size={17}/></button>:null}</div></td>
        </tr>;})}
      </tbody></table></div>
      <div className="form-fields-card-foot"><small>{dirty[kind]?"Alterações ainda não salvas":"Campos salvos ou no modelo inicial"}</small><button className="form-fields-save" type="button" disabled={!dirty[kind]||saving!==null} onClick={() => save(kind)}><Check size={18}/>{saving===kind?"Salvando...":"Salvar campos"}</button></div>
    </section>)}
    {error?<p className="form-error" role="alert">{error}</p>:null}{notice?<p className="success-banner" role="status">{notice}</p>:null}
    <p className="form-fields-note">Os campos extras ativos aparecem nos formulários da visita do Promotor. As respostas salvas podem ser consultadas em Visitas → Detalhes.</p>
  </section>;
}
