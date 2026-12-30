/**
 * O que o agente sabe sobre a Empresa: transporte de cada Promotor (ficha 08), combustível de reserva (ficha 01) e as
 * informações importantes (ficha 05). Lê e grava nos cadastros; a IA não grava nada aqui.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { AgentNotesRecord } from "./agent-catalog";
import { AgentNotesPanel } from "./agent-notes-panel";
import { AgentQuestionCard } from "./agent-question-card";
import { knowledgeSummary, pendingQuestions, transportKey, type AgentKnowledgeData, type AgentScope } from "./agent-questions";
import { AgentScopePicker } from "./agent-scope-picker";
import { requestJson } from "./api-client";
import { RoutePlannerSettingsPanel, type RoutePlannerSettingsResponse } from "./route-planner-settings-panel";
import { RoutePlannerTransportPanel, type TransportListResponse } from "./route-planner-transport-panel";

const SETTINGS_URL = "/api/route-planner/settings";
const TRANSPORT_URL = "/api/route-planner/promoters";
const NOTES_URL = "/api/agents/route-planner/notes";
const reason = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);

type Loaded = { transport: TransportListResponse; settings: RoutePlannerSettingsResponse; notes: AgentNotesRecord };

/** `onSaved` avisa que os números mudaram (as informações importantes não mudam número). */
export function useAgentKnowledge(onSaved: () => void) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  /** Separado de `loaded`: a escolha "Sobre quem?" não espera o combustível nem as regras, e sobrevive à falha deles. */
  const [promoters, setPromoters] = useState<TransportListResponse["promoters"]>([]);
  const [loadError, setLoadError] = useState("");
  const [savingKeys, setSavingKeys] = useState<readonly string[]>([]);
  const [saved, setSaved] = useState<{ key: string; at: number } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);

  const reading = useRef<AbortController | null>(null);

  // Com `signal`, o pedido não é compartilhado com um igual ainda em voo, que pode ter saído antes do que acabou de ser salvo.
  const load = useCallback(async () => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    const { signal } = controller;
    try {
      const transportRead = requestJson<TransportListResponse>(`${TRANSPORT_URL}/transport`, { signal });
      // A falha é tratada uma vez só, no `Promise.all` abaixo.
      transportRead.then((response) => { if (!signal.aborted) setPromoters(response.promoters); }).catch(() => undefined);
      const [transport, settings, notes] = await Promise.all([
        transportRead,
        requestJson<RoutePlannerSettingsResponse>(SETTINGS_URL, { signal }),
        requestJson<AgentNotesRecord>(NOTES_URL, { signal }),
      ]);
      if (!signal.aborted) { setLoaded({ transport, settings, notes }); setLoadError(""); }
    } catch (cause) { if (!signal.aborted) setLoadError(reason(cause, "Não foi possível ler o que o agente sabe")); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(key: string, url: string, body: unknown, changesNumbers: boolean) {
    setSavingKeys((current) => [...current, key]); setFailure(null); setSaved(null);
    try {
      await requestJson(url, { method: "PUT", body: JSON.stringify(body) });
      if (changesNumbers) onSaved();
      await load();
      setSaved({ key, at: Date.now() });
    } catch (cause) { setFailure({ key, message: reason(cause, "Não foi possível salvar") }); }
    finally { setSavingKeys((current) => current.filter((item) => item !== key)); }
  }

  return {
    loaded, promoters, loadError, savingKeys, saved, failure, reload: load,
    saveTransport: (promoterId: string, body: Record<string, unknown>) => void save(transportKey(promoterId), `${TRANSPORT_URL}/${encodeURIComponent(promoterId)}/transport`, body, true),
    saveFuel: (settings: unknown) => void save("fuel", SETTINGS_URL, settings, true),
    saveNotes: (notes: string) => void save("notes", NOTES_URL, { notes }, false),
  };
}

const dataOf = ({ transport, settings, notes }: Loaded): AgentKnowledgeData => ({ promoters: transport.promoters, fuel: settings.settings, notes: notes.notes });

/** "Sobre quem?", a lista guardada (fechada até pedir, com edição) e a próxima pergunta que falta sobre a escolha. */
export function AgentKnowledge({ scope, onScope, onSaved }: { scope: AgentScope | null; onScope: (scope: AgentScope) => void; onSaved: () => void }) {
  const knowledge = useAgentKnowledge(onSaved);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  /** Passa a valer na primeira resposta: ao abrir a tela ou trocar a escolha o foco não é roubado. */
  const [answered, setAnswered] = useState(false);
  const { loaded, promoters, loadError, savingKeys, saved, failure } = knowledge;

  const readError = loadError ? <p className="form-error" role="alert">{loadError} <button type="button" className="ghost-button compact-button" onClick={() => { void knowledge.reload(); }}>Tentar de novo</button></p> : null;
  const picker = <AgentScopePicker promoters={promoters} scope={scope} onScope={(next) => { setAnswered(false); onScope(next); }} />;
  if (!loaded) return <>{picker}{readError ?? <p className="route-planner-help" role="status">Carregando...</p>}</>;

  const data = dataOf(loaded);
  const queue = pendingQuestions(data, skipped, scope);
  const question = queue[0];
  const errorOf = (key: string) => (failure?.key === key ? failure.message : "");
  const transportKeyNow = (key: string | null | undefined) => (key?.startsWith("transport:") ? key.slice("transport:".length) : null);
  const savingTransport = savingKeys.map(transportKeyNow).find(Boolean) ?? null;
  const savedTransport = transportKeyNow(saved?.key);
  const failedTransport = failure && transportKeyNow(failure.key) ? failure.message : "";

  return (
    <>
      {picker}
      {readError}
      <details className="agent-knowledge">
        <summary><strong>O que o agente já sabe</strong> <span>{knowledgeSummary(data)}</span> <span className="agent-knowledge-hint">Ver e editar <ChevronDown size={18} aria-hidden="true" /></span></summary>
        <div className="route-planner-page">
          <RoutePlannerTransportPanel data={loaded.transport} error={failedTransport} savingId={savingTransport}
            savedId={saved && savedTransport ? `${savedTransport}#${saved.at}` : null} onSave={knowledge.saveTransport} />
          <RoutePlannerSettingsPanel key={loaded.settings.updatedAt ?? "novo"} record={loaded.settings} saving={savingKeys.includes("fuel")} saved={saved?.key === "fuel"} error={errorOf("fuel")} onSave={knowledge.saveFuel} />
          <AgentNotesPanel key={loaded.notes.updatedAt ?? "vazio"} record={loaded.notes} saving={savingKeys.includes("notes")} saved={saved?.key === "notes"} error={errorOf("notes")} onSave={knowledge.saveNotes} />
        </div>
      </details>
      <div className="agent-saved" role="status">{saved ? <p className="success-banner">Anotado. Para mudar, abra “O que o agente já sabe”.</p> : null}</div>
      {question ? (
        <AgentQuestionCard key={question.key} question={question} remaining={queue.length} saving={savingKeys.includes(question.key)} error={errorOf(question.key)} takeFocus={answered}
          onTransport={(promoterId, body) => { setAnswered(true); knowledge.saveTransport(promoterId, body); }}
          onFuel={(settings) => { setAnswered(true); knowledge.saveFuel(settings); }}
          onNotes={(notes) => { setAnswered(true); knowledge.saveNotes(notes); }}
          onSkip={(key) => { setAnswered(true); setSkipped((current) => new Set([...current, key])); }} />
      ) : null}
    </>
  );
}
