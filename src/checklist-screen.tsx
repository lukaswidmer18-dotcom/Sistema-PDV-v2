import { useEffect, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Camera, Check, ListChecks, Pencil, Plus, Send, X } from "lucide-react";
import { describeApiError, requestJson } from "./api-client";
import { PHOTO_COMPANY_CAP_BYTES, formatMegabytes, photoStorageLevel } from "./photo-domain";
import { useSystemConfirm } from "./system-dialog";
import { isReleasedType, itemTypeHint } from "./checklist-item-types";
import { ChoicesEditor } from "./checklist-choices-editor";
import { ScoringFields, type PillarOption } from "./checklist-scoring-fields";
import {
  PHOTO_REQUIRED_HINT, checklistStatus, editorTypeOptions, finalizeItem, itemScoringSummary, itemsFromConfig, newEditorItem, normalizeItem, templateItems, toDraftPayload, validateEditorItem,
  type ChecklistConfigResponse, type EditorItem,
} from "./checklist-editor-model";
import "./checklist-screen.css";

const newId = () => crypto.randomUUID();

function StorageNotice({ storage }: { storage: NonNullable<ChecklistConfigResponse["photoStorage"]> }) {
  const level = photoStorageLevel(storage);
  const percent = Math.min(100, Math.round((storage.usedBytes / storage.capBytes) * 100));
  const text = `Fotos desta Empresa: ${formatMegabytes(storage.usedBytes)} MB de ${formatMegabytes(storage.capBytes || PHOTO_COMPANY_CAP_BYTES)} MB (${percent}%) · ${storage.photoCount} ${storage.photoCount === 1 ? "foto" : "fotos"}.`;
  if (level === "ok") return <p className="photo-checklist-note" role="status"><Camera size={15} aria-hidden="true" /> {text} Armazenamento de piloto.</p>;
  return <p className="form-error" role="alert"><AlertTriangle size={15} aria-hidden="true" /> {text} {level === "full" ? "O armazenamento está cheio: novas fotos são recusadas. " : "O armazenamento está quase cheio. "}Avise o responsável pelo Primor.</p>;
}

export function ChecklistScreen() {
  const [config, setConfig] = useState<ChecklistConfigResponse | null>(null);
  const [items, setItems] = useState<EditorItem[]>([]);
  const [editing, setEditing] = useState<EditorItem | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pillars, setPillars] = useState<PillarOption[]>([]);
  const { confirm, dialog } = useSystemConfirm();

  async function load(resetItems: boolean) {
    const data = await requestJson<ChecklistConfigResponse>("/api/checklist/config");
    setConfig(data);
    if (!resetItems) return;
    if (!data.draft && !data.current) { setItems(templateItems(newId)); setDirty(true); }
    else { setItems(itemsFromConfig(data, newId)); setDirty(false); }
  }

  useEffect(() => { load(true).catch((cause) => setError(describeApiError(cause, "Não foi possível carregar o checklist"))); }, []);
  // Pilares do Checklist (Pesos da Nota): sem eles o editor só não oferece a marca "pontua"; o resto do checklist segue.
  useEffect(() => {
    requestJson<{ checklistPillars: PillarOption[] }>("/api/score/config").then((data) => setPillars(data.checklistPillars)).catch(() => setPillars([]));
  }, []);

  function patchItem(localId: string, patch: Partial<EditorItem>) {
    setItems((current) => current.map((item) => item.localId === localId ? normalizeItem({ ...item, ...patch }) : item));
    setDirty(true); setNotice("");
  }
  function move(index: number, direction: number) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target]!, next[index]!];
    setItems(next); setDirty(true); setNotice("");
  }
  function updateEditing(patch: Partial<EditorItem>) { if (editing) setEditing(normalizeItem({ ...editing, ...patch })); }
  function finishEdit() {
    if (!editing) return;
    const item = finalizeItem(editing);
    const problem = validateEditorItem(item);
    if (problem) { setError(problem); return; }
    if (items.some((existing) => existing.localId === item.localId)) patchItem(item.localId, item);
    else { setItems((current) => [...current, item]); setDirty(true); setNotice(""); }
    setEditing(null); setError("");
  }

  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      await requestJson("/api/checklist/draft", { method: "PUT", body: JSON.stringify(toDraftPayload(items)) });
      setDirty(false);
      await load(false);
      setNotice("Rascunho salvo. Os Promotores só recebem este checklist depois de publicar a versão.");
    } catch (cause) { setError(describeApiError(cause, "Não foi possível salvar o checklist")); }
    finally { setBusy(false); }
  }

  async function publish() {
    const draft = config?.draft;
    if (!draft) return;
    const accepted = await confirm({
      title: `Publicar a versão ${draft.version_number}?`,
      description: <>
        <p>A versão {draft.version_number} passa a valer para as <strong>próximas Visitas</strong> de todos os PDVs desta Empresa.</p>
        <p>Visitas já em andamento continuam com a versão em que começaram.</p>
        <p>Uma versão publicada <strong>não pode mais ser alterada</strong>. Para mudar ou desativar um item, você salva um rascunho novo e publica outra versão.</p>
      </>,
      confirmLabel: "Publicar versão",
    });
    if (!accepted) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await requestJson<{ version: number }>("/api/checklist/draft/publish", { method: "PATCH", body: JSON.stringify({ draftId: draft.id }) });
      await load(true);
      setNotice(`Versão ${result.version} publicada. As próximas Visitas usam este checklist.`);
    } catch (cause) { setError(describeApiError(cause, "Não foi possível publicar o checklist")); }
    finally { setBusy(false); }
  }

  const status = checklistStatus(config, { dirty, itemCount: items.length });
  const unsupported = config?.unsupportedItems ?? 0;
  const editor = editing ? <div className="photo-checklist-editor">
    <label className="photo-checklist-description"><span>Descrição do item</span><input autoFocus maxLength={240} value={editing.label} onChange={(event) => updateEditing({ label: event.target.value })} placeholder="Descrição do item" /></label>
    <label className="photo-checklist-type"><span>Tipo</span><select value={editing.answerType} onChange={(event) => updateEditing({ answerType: event.target.value as EditorItem["answerType"] })}>{editorTypeOptions().map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    {editing.answerType === "photo" ? <>
    <label className="photo-checklist-max"><span>MÁX. DE FOTOS</span><input type="number" min={1} max={30} value={editing.maxPhotos} onChange={(event) => updateEditing({ maxPhotos: Number(event.target.value) })} /></label>
    <label className="photo-checklist-max"><span>MÍN. DE FOTOS</span><input type="number" min={editing.required ? 1 : 0} max={editing.maxPhotos} value={editing.minPhotos} disabled={!editing.required} onChange={(event) => updateEditing({ minPhotos: Number(event.target.value) })} /></label>
    {!editing.required ? <p className="photo-checklist-note">Item opcional não exige fotos para concluir a Visita.</p> : null}
    </> : null}
    {itemTypeHint(editing.answerType) ? <p className="photo-checklist-note">{itemTypeHint(editing.answerType)}</p> : null}
    {editing.answerType === "multiple_choice" ? <ChoicesEditor choices={editing.choices} onChange={(choices) => updateEditing({ choices })} /> : null}
    {editing.answerType !== "photo" ? <>
    <label className="photo-checklist-check"><input type="checkbox" checked={editing.photoRequired} onChange={(event) => updateEditing({ photoRequired: event.target.checked })} /> A resposta exige foto</label>
    {editing.photoRequired ? <p className="photo-checklist-note">{PHOTO_REQUIRED_HINT}</p> : null}
    </> : null}
    <ScoringFields item={editing} pillars={pillars} onChange={updateEditing} />
    <label className="photo-checklist-check"><input type="checkbox" checked={editing.required} onChange={(event) => updateEditing({ required: event.target.checked, minPhotos: event.target.checked ? Math.max(editing.minPhotos, 1) : 0 })} /> Obrigatório pra concluir a visita</label>
    <label className="photo-checklist-check"><input type="checkbox" checked={editing.active} onChange={(event) => updateEditing({ active: event.target.checked })} /> Item ativo</label>
    <div className="photo-checklist-editor-footer">{items.some((item) => item.localId === editing.localId) ? <button className="photo-checklist-remove" type="button" onClick={() => { setItems(items.filter((item) => item.localId !== editing.localId)); setEditing(null); setDirty(true); }}>Remover item</button> : null}<button className="photo-checklist-close" type="button" aria-label="Cancelar edição" onClick={() => setEditing(null)}><X size={19} /></button><button className="photo-checklist-done" type="button" onClick={finishEdit}><Check size={17} /> Concluído</button></div>
  </div> : null;

  return <section className="photo-checklist-page">
    <header className="photo-checklist-header"><div><p className="eyebrow">Operação de campo</p><h1><ListChecks size={30} /> Checklist de Fotos</h1><p>Define as fotos que o promotor precisa tirar pra concluir uma visita. Vale pra todos os PDVs desta Empresa.</p></div><button className="photo-checklist-new" type="button" onClick={() => { setEditing(newEditorItem(newId())); setError(""); }}><Plus size={20} /> Novo Item</button></header>
    <p className="photo-checklist-note" role="note"><Camera size={15} aria-hidden="true" /> A <strong>foto da fachada</strong> é um item fixo do sistema: é sempre obrigatória e é a primeira etapa de toda Visita. Não precisa cadastrar aqui.</p>
    <div className="photo-checklist-state"><strong>{status.title}</strong><span>{status.detail}</span></div>
    {unsupported > 0 ? <p className="form-error" role="alert">Esta versão tem {unsupported} {unsupported === 1 ? "item" : "itens"} de um tipo que este editor não mostra. Para não perder esses itens, salvar um rascunho a partir dela está bloqueado.</p> : null}
    <div className="photo-checklist-list">{items.map((item, index) => <div className="photo-checklist-card" key={item.localId}><div className="photo-checklist-row">
      <div className="photo-checklist-arrows"><button type="button" aria-label={`Mover ${item.label} para cima`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={17} /></button><button type="button" aria-label={`Mover ${item.label} para baixo`} disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown size={17} /></button></div>
      <button className="photo-checklist-label" type="button" disabled={!isReleasedType(item.answerType)} onClick={() => setEditing({ ...item })}>{item.label}<Pencil size={15} /></button>
      <span className="photo-checklist-count">{itemScoringSummary(item, pillars)}</span>
      <button className={`photo-checklist-pill ${item.required ? "required" : "optional"}`} type="button" onClick={() => patchItem(item.localId, { required: !item.required })}>{item.required ? "Obrigatório" : "Opcional"}</button>
      <button className={`photo-checklist-pill ${item.active ? "active" : "inactive"}`} type="button" onClick={() => patchItem(item.localId, { active: !item.active })}>{item.active ? "Ativo" : "Inativo"}</button>
    </div>{editing?.localId === item.localId ? editor : null}</div>)}
    {editing && !items.some((item) => item.localId === editing.localId) ? editor : null}
    </div>
    {error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p className="success-banner" role="status">{notice}</p> : null}
    <footer className="photo-checklist-footer">
      <button className="photo-checklist-done" type="button" onClick={save} disabled={busy || !dirty || Boolean(editing) || unsupported > 0}>{busy ? "Aguarde..." : "Salvar rascunho"}</button>
      <button className="photo-checklist-publish" type="button" onClick={() => void publish()} disabled={busy || !status.canPublish || Boolean(editing)}><Send size={17} /> Publicar versão{config?.draft ? ` ${config.draft.version_number}` : ""}</button>
      <small>{status.canPublish ? "Publicar faz o rascunho valer para as próximas Visitas. Visitas em andamento mantêm a versão em que começaram." : dirty ? "Salve o rascunho para poder publicar." : "Para publicar, salve um rascunho com as alterações."}</small>
    </footer>
    {config?.photoStorage ? <StorageNotice storage={config.photoStorage} /> : null}
    {dialog}
  </section>;
}
