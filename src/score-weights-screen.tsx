import { useEffect, useState } from "react";
import { Plus, Scale, Trash2 } from "lucide-react";
import { describeApiError, requestJson } from "./api-client";
import {
  APPLIES_FROM_TEXT, CHECKLIST_PILLAR_NAME_MAX, MAX_CHECKLIST_PILLARS, SYSTEM_PILLAR_KEYS, SYSTEM_PILLAR_LABELS,
  addPillar, draftFromConfig, parseWeightInput, patchPillar, removeUnsavedPillar, setSystemWeight, toConfigPayload, totalStatus, weightsProblems, weightsTotal,
  type ScoreConfigResponse, type WeightsDraft,
} from "./score-weights-model";
import "./form-fields-screen.css";
import "./score-weights-screen.css";

const newKey = () => `novo-${crypto.randomUUID()}`;

/** Tela do Admin: pesos dos Pilares do sistema e dos Pilares do Checklist, com a soma de 100 conferida na hora. */
export function ScoreWeightsScreen() {
  const [config, setConfig] = useState<ScoreConfigResponse | null>(null);
  const [draft, setDraft] = useState<WeightsDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function apply(next: ScoreConfigResponse) {
    setConfig(next); setDraft(draftFromConfig(next)); setDirty(false);
  }
  useEffect(() => {
    requestJson<ScoreConfigResponse>("/api/score/config").then(apply)
      .catch((cause) => setError(describeApiError(cause, "Não foi possível carregar os pesos da Nota")));
  }, []);

  function change(next: WeightsDraft) { setDraft(next); setDirty(true); setNotice(""); setError(""); }

  async function save() {
    if (!draft) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await requestJson("/api/score/config", { method: "PUT", body: JSON.stringify(toConfigPayload(draft)) });
      apply(await requestJson<ScoreConfigResponse>("/api/score/config"));
      setNotice("Pesos salvos. Valem para as Visitas que terminarem a partir de agora.");
    } catch (cause) { setError(describeApiError(cause, "Não foi possível salvar os pesos")); }
    finally { setBusy(false); }
  }

  const total = draft ? weightsTotal(draft) : 0;
  const status = totalStatus(total);
  const problems = draft ? weightsProblems(draft) : [];
  const versionText = !config ? "" : config.isDefault ? "Pesos padrão (50, 30 e 20), ainda sem versão salva" : `Versão ${config.version}${config.createdAt ? `, salva em ${new Date(`${config.createdAt.replace(" ", "T")}Z`).toLocaleDateString("pt-BR")}` : ""}`;

  return <section className="form-fields-page">
    <header className="form-fields-header"><div><p className="eyebrow">Indicadores</p><h1><Scale aria-hidden="true" /> Pesos da Nota</h1>
      <p>A Nota de Execução Perfeita é a média dos Pilares, cada um com o seu peso. Os três Pilares do sistema (Disponibilidade, Validade e Preço) já existem. Crie Pilares do Checklist para medir o que importa na sua Empresa, marque no Checklist quais itens pontuam em cada um e distribua os pesos até somar 100. Peso 0 desliga o Pilar.</p></div></header>
    {!draft ? <div className="form-fields-loading" aria-label="Carregando pesos da Nota"><span /></div> : <section className="form-fields-card" aria-label="Pesos dos Pilares">
      <div className="form-fields-card-head"><div><p className="eyebrow">{versionText}</p><h2>Pilares</h2><p>Pesos inteiros de 0 a 100. A soma precisa ser 100 para salvar.</p></div>
        <button className="form-fields-add" type="button" disabled={draft.pillars.length >= MAX_CHECKLIST_PILLARS} onClick={() => change(addPillar(draft, newKey()))}><Plus size={18} /> Novo Pilar do Checklist</button></div>
      <div className="form-fields-table-wrap"><table className="form-fields-table score-weights-table"><thead><tr><th>Pilar</th><th>Peso (%)</th><th>Itens que pontuam</th><th>Ações</th></tr></thead><tbody>
        {SYSTEM_PILLAR_KEYS.map((key) => <tr key={key}>
          <td><div className="form-fields-label"><span>{SYSTEM_PILLAR_LABELS[key]}</span>{draft.weights[key] === 0 ? <span className="score-weights-off">desligado</span> : null}</div></td>
          <td><input type="number" min={0} max={100} step={1} aria-label={`Peso de ${SYSTEM_PILLAR_LABELS[key]}`} value={draft.weights[key]} onChange={(event) => change(setSystemWeight(draft, key, parseWeightInput(event.target.value)))} /></td>
          <td><span className="score-weights-kind">Pilar do sistema</span></td><td />
        </tr>)}
        {draft.pillars.map((pillar) => <tr key={pillar.key}>
          <td><div className="form-fields-label"><input maxLength={CHECKLIST_PILLAR_NAME_MAX} aria-label="Nome do Pilar do Checklist" placeholder="Nome do Pilar, por exemplo Espaço na gôndola" value={pillar.name} onChange={(event) => change(patchPillar(draft, pillar.key, { name: event.target.value }))} />{pillar.weight === 0 && pillar.name.trim() ? <span className="score-weights-off">desligado</span> : null}</div></td>
          <td><input type="number" min={0} max={100} step={1} aria-label={`Peso de ${pillar.name || "Pilar novo"}`} value={pillar.weight} onChange={(event) => change(patchPillar(draft, pillar.key, { weight: parseWeightInput(event.target.value) }))} /></td>
          <td><span className="score-weights-kind">{pillar.scoringItems === 0 ? "nenhum item ainda" : `${pillar.scoringItems} ${pillar.scoringItems === 1 ? "item" : "itens"}`}</span></td>
          <td><div className="form-fields-actions">{pillar.id === null ? <button type="button" aria-label="Remover Pilar novo" onClick={() => change(removeUnsavedPillar(draft, pillar.key))}><Trash2 size={17} /></button> : null}</div></td>
        </tr>)}
      </tbody></table></div>
      {draft.pillars.some((pillar) => pillar.scoringItems === 0) ? <p className="form-fields-note" style={{ margin: "14px 24px 0" }}>Um Pilar do Checklist só ganha peso depois que ao menos um item ativo da versão do Checklist em uso pontua nele. Marque os itens em Checklist, publique a versão e volte aqui para dar o peso. Um Pilar salvo não some: para parar de usá-lo, zere o peso.</p> : null}
      {problems.length ? <ul className="score-weights-problems" role="alert">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul> : null}
      <p className="score-weights-when" role="note">{APPLIES_FROM_TEXT}</p>
      <div className="form-fields-card-foot"><small className={`score-weights-total ${status.ok ? "is-ok" : "is-off"}`} role="status">{status.text}</small>
        <button className="form-fields-save" type="button" disabled={busy || !dirty || problems.length > 0} onClick={() => void save()}>{busy ? "Salvando..." : "Salvar pesos"}</button></div>
    </section>}
    {error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p className="success-banner" role="status">{notice}</p> : null}
  </section>;
}
