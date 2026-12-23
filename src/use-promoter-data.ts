import { useEffect, useMemo, useRef, useState } from "react";
import { type PromoterTab } from "./promoter-types";
import { warmPromoterChunks } from "./offline-shell";
import { type Journey, type RouteRow, type Visit } from "./app-types";
import type { LunchState } from "./lunch";
import { type FieldPackage, readFieldPackage, saveFieldPackage } from "./field-package";
import { deletedRouteNotice } from "./promoter-logic";
import { coreFields } from "./form-fields-model";
import { describePersistentStorage, ensurePersistentStorage, ensurePersistentStorageOnOpen, type PersistentStorageStatus } from "./persistent-storage";
import { useOutbox } from "./use-outbox";
import { useJourneyGps } from "./use-journey-gps";
import { useSystemConfirm } from "./system-dialog";
import { useBackLayer, useBeforeUnloadGuard, useRootBackGuard } from "./use-back-layer";
import { browserStorage, clearFinishDraft, pruneDrafts, type PendingItem } from "./promoter-drafts";
import { requestJson } from "./app-helpers";
import { errorMessage, isAuthError, isNetworkFailure } from "./api-client";
import { describeResend, startAutoSend, type SendTrigger } from "./queue-sender";
import { overlayJourney } from "./offline-journey";
import { leftTheQueue, overlayVisits, visitIdsWithPendingFacts } from "./offline-visit";
import type { User } from "./app-types";

export function usePromoterData(user: User, onLogout: () => void, offlineStart: boolean) {
  const [tab, setTab] = useState<PromoterTab>("Rota");

  const [scoreVisitId, setScoreVisitId] = useState<string | null>(null);

  useEffect(() => {
    warmPromoterChunks([() => import("./visit-forms")]);
  }, []);

  const [routes, setRoutes] = useState<RouteRow[]>([]);

  const [serverVisits, setVisits] = useState<Visit[]>([]);

  const [pdvs, setPdvs] = useState<FieldPackage["pdvs"]>([]);

  /** Checklist do pacote: as etapas de uma Visita iniciada sem rede. */
  const [fieldChecklist, setFieldChecklist] = useState<FieldPackage["checklist"]>(null);

  const [packageInfo, setPackageInfo] = useState<{ localDate: string; timeZone: string; generatedAt: string; packageId: string | null; dayOffDates: string[] } | null>(null);

  const [fieldProducts, setFieldProducts] = useState<FieldPackage["products"]>([]);

  const [formFields, setFormFields] = useState<FieldPackage["formFields"]>(coreFields);

  const [formRecords, setFormRecords] = useState<FieldPackage["formRecords"]>([]);

  const [journey, setJourney] = useState<Journey | null>(null);

  const [journeyKnown, setJourneyKnown] = useState(false);

  /** Almoço: opção ligada na Empresa e o Almoço da Jornada aberta (só horários). */
  const [lunchEnabled, setLunchEnabled] = useState(false);

  const [lunch, setLunch] = useState<LunchState | null>(null);

  /** Chave "Localização" da Empresa: desligada, o app não lê nem envia posição. Ligada até o servidor dizer o contrário. */
  const [locationEnabled, setLocationEnabled] = useState(true);

  const [journeyWarning, setJourneyWarning] = useState("");

  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [loadError, setLoadError] = useState("");

  const [sessionVerified, setSessionVerified] = useState(!offlineStart);

  const [error, setError] = useState("");

  const [notice, setNotice] = useState("");

  const [, setActive] = useState<Visit | null>(null);

  const [showPending, setShowPending] = useState(false);

  const [pendingNotice, setPendingNotice] = useState("");

  const [online, setOnline] = useState(navigator.onLine);

  const [cacheNotice, setCacheNotice] = useState("");

  const [persistentStorage, setPersistentStorage] = useState<PersistentStorageStatus | null>(null);

  const outbox = useOutbox(user.id);

  // Início e fim de Jornada e de Visita que acabaram de sair da fila: ficam valendo na tela até a releitura do servidor, para nada piscar nem reaparecer.
  const [settlingItems, setSettlingItems] = useState<PendingItem[]>([]);
  const settlingRef = useRef<PendingItem[]>([]);
  settlingRef.current = settlingItems;
  const previousItems = useRef<PendingItem[]>([]);
  /** Itens que a própria pessoa descartou: saíram da fila sem o servidor receber, então não ficam segurando a tela. */
  const discarding = useRef(new Set<string>());
  const overlayItems = useMemo(() => {
    const queued = new Set(outbox.items.map((item) => item.id));
    return [...settlingItems.filter((item) => !queued.has(item.id)), ...outbox.items];
  }, [outbox.items, settlingItems]);
  const viewTimeZone = packageInfo?.timeZone ?? "America/Sao_Paulo";
  // A releitura da Rota apaga rascunhos de Visitas que não estão em andamento no servidor; a que só existe no aparelho (ou tem encerramento guardado) mantém os dela.
  const keepDraftIds = useRef<string[]>([]);
  keepDraftIds.current = visitIdsWithPendingFacts(overlayItems);

  // O que o servidor sabe da Jornada e das Visitas, mais o que a fila diz ter começado ou terminado neste aparelho (ainda não enviado).
  const journeyView = useMemo(() => overlayJourney(journey, overlayItems, viewTimeZone), [journey, overlayItems, viewTimeZone]);
  const visitsView = useMemo(
    () => overlayVisits(serverVisits, overlayItems, { pdvs, promoterName: user.username, timeZone: viewTimeZone }),
    [serverVisits, overlayItems, pdvs, user.username, viewTimeZone],
  );
  const { visits, active, startPendingIds: visitStartPendingIds } = visitsView;

  // A posição só vai a uma Jornada que o servidor já conhece e que o Promotor não encerrou: depois do encerramento (mesmo guardado) não se rastreia mais.
  const gps = useJourneyGps(journeyView.finishPending ? null : journey, online, locationEnabled);

  const { confirm, dialog } = useSystemConfirm();

  const actions = useRef({ resendPending: async (_trigger?: SendTrigger) => {}, refreshQuietly: async () => true });
  /** Falso depois que este usuário saiu da tela: um ciclo de envio que ainda termina não pode mexer na Rota nem nos rascunhos de quem entrar em seguida. */
  const alive = useRef(true);

  // Voltar (Android) fecha a aba aberta e volta à central (Rota); com Visita em andamento nunca sai do app.
  useBackLayer(tab !== "Rota", () => {
    setTab("Rota");
  });

  useRootBackGuard(Boolean(active), () =>
    setNotice("Há uma Visita em andamento. Use Continuar ou encerre a Visita; o botão Voltar não sai do app."),
  );

  useBeforeUnloadGuard(outbox.count > 0);

  function applyPackage(data: FieldPackage, fromNetwork = false) {
    setRoutes(data.routes);
    setVisits(data.visits);
    setPdvs(data.pdvs ?? []);
    setFieldChecklist(data.checklist ?? null);
    setPackageInfo({ localDate: data.promoter.localDate, timeZone: data.promoter.timeZone, generatedAt: data.generatedAt, packageId: data.packageId ?? null, dayOffDates: data.dayOffDates ?? [] });
    setFieldProducts(data.products);
    setFormFields(data.formFields ?? coreFields);
    setFormRecords(data.formRecords ?? []);
    const inProgress = data.visits.find((visit) => visit.status === "IN_PROGRESS") ?? null;
    setActive(inProgress);
    if (fromNetwork) {
      pruneDrafts(browserStorage(), user.id, [...(inProgress ? [inProgress.id] : []), ...keepDraftIds.current]);
      const removed = deletedRouteNotice(data.deletedRoutes, data.promoter.localDate);
      if (removed) setNotice(removed);
    }
  }

  /** Consulta a Jornada aberta. Se falhar, mantém o último estado conhecido em vez de apagá-lo. */
  async function refreshJourney() {
    try {
      const current = await requestJson<{ journey: Journey | null; lunchEnabled?: boolean; lunch?: LunchState | null; locationEnabled?: boolean }>("/api/journeys/current");
      setJourney(current.journey);
      setLunchEnabled(current.lunchEnabled === true);
      setLocationEnabled(current.locationEnabled !== false);
      setLunch(current.journey ? (current.lunch ?? null) : null);
      setJourneyKnown(true);
      setJourneyWarning("");
    } catch (cause) {
      if (!isAuthError(cause)) setJourneyWarning("Não foi possível confirmar sua Jornada agora; mostrando o último estado conhecido.");
    }
  }

  async function load(options: { allowCache?: boolean } = {}) {
    setError("");
    try {
      const data = await requestJson<FieldPackage>("/api/field/package");
      applyPackage(data, true);
      setLoadError("");
      setSessionVerified(true);
      try {
        await saveFieldPackage(data);
        setCacheNotice("");
      } catch {
        setCacheNotice("Rota carregada, mas não foi possível salvá-la neste aparelho.");
      }
      await refreshJourney();
    } catch (cause) {
      if (options.allowCache === false || (navigator.onLine && !isNetworkFailure(cause))) throw cause;
      const cached = await readFieldPackage(user.id);
      if (!cached) throw new Error("Sem conexão e sem uma Rota salva válida para este usuário.");
      applyPackage(cached);
      setLoadError("");
      const savedAt = new Date(cached.generatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
      setCacheNotice(
        `Sem resposta do servidor. Você está vendo a Rota salva em ${savedAt}. Iniciar Visitas exige conexão; registros e encerramentos ficam guardados e são enviados depois.`,
      );
    }
  }

  /** Atualiza depois de uma gravação bem-sucedida: uma falha aqui não pode parecer falha da gravação. */
  async function refreshQuietly(): Promise<boolean> {
    try {
      await load({ allowCache: false });
      return true;
    } catch {
      setNotice("Salvo no servidor, mas a tela não atualizou agora. Toque em Atualizar na Rota para conferir.");
      return false;
    }
  }

  async function refreshNow() {
    setRefreshing(true);
    setNotice("");
    try {
      await load();
    } catch (cause) {
      setLoadError(errorMessage(cause, "Erro ao atualizar sua Rota"));
    } finally {
      setRefreshing(false);
    }
  }

  async function resendPending(trigger?: SendTrigger) {
    let summary: Awaited<ReturnType<typeof outbox.resend>>;
    try {
      summary = await outbox.resend(trigger);
    } catch {
      setPendingNotice("Não foi possível ler os envios guardados neste aparelho. Tente de novo.");
      return;
    }
    if (!summary || !alive.current) return;
    const message = describeResend(summary);
    setPendingNotice(message);
    if (summary.sent > 0 || summary.already > 0) {
      setNotice(message);
      await refreshQuietly();
    } else if (summary.problems > 0 || summary.rejected > 0) {
      // Item parado não aparece sozinho: o chip segue "N a enviar". Avisa na tela, uma vez, quando o ciclo o tira do caminho.
      setNotice(message);
    }
  }

  // Início e fim de Jornada e de Visita que saíram da fila (de qualquer caminho de envio): ficam valendo na tela até a releitura do servidor dar certo.
  // Se a releitura falhar, o overlay continua: a Visita recém-enviada não some e a encerrada não reabre.
  useEffect(() => {
    const gone = leftTheQueue(previousItems.current, outbox.items).filter((item) => !discarding.current.has(item.id));
    previousItems.current = outbox.items;
    if (gone.length === 0 || !alive.current) return;
    for (const item of gone) if (item.kind === "finish" || item.kind === "incomplete") clearFinishDraft(browserStorage(), user.id, item.visitId);
    const held = new Set([...settlingRef.current, ...gone].map((item) => item.id));
    setSettlingItems((current) => [...current, ...gone.filter((item) => !current.some((known) => known.id === item.id))]);
    void actions.current.refreshQuietly().then((refreshed) => {
      if (refreshed) setSettlingItems((current) => current.filter((item) => !held.has(item.id)));
    });
  }, [outbox.items]);

  useEffect(() => {
    actions.current = { resendPending, refreshQuietly };
  });

  useEffect(() => {
    alive.current = true;
    void checkPersistentStorage();
    setLoading(true);
    // O envio da fila não depende de a Rota ter carregado: falhar em carregar não pode deixar o que está guardado sem tentar.
    // A tela sai de "carregando" quando a Rota termina (ou falha), sem esperar o ciclo de envio, que com fotos pode levar minutos.
    load()
      .catch((cause) => setLoadError(errorMessage(cause, "Erro ao carregar sua Rota")))
      .finally(() => setLoading(false))
      .then(() => actions.current.resendPending("open"));
    const onlineHandler = () => {
      setOnline(true);
      load()
        .catch((cause) => setLoadError(errorMessage(cause, "Erro ao atualizar sua Rota")))
        .then(() => actions.current.resendPending("online"));
    };
    const offlineHandler = () => setOnline(false);
    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);
    return () => {
      alive.current = false;
      window.removeEventListener("online", onlineHandler);
      window.removeEventListener("offline", offlineHandler);
    };
  }, [user.id]);

  // Envio automático (fila-offline/02): ao voltar a ficar visível e a cada 60 s com o app aberto e rede. Os dois respeitam a espera
  // crescente e a pausa do envio; só um ciclo roda por vez.
  useEffect(() => startAutoSend({
    send: (trigger) => { void actions.current.resendPending(trigger); },
    isOnline: () => navigator.onLine,
    document,
  }), [user.id]);

  /** Ao abrir o app já pede ao navegador que não apague a fila; o resultado, inclusive a negativa, aparece em Perfil. */
  async function checkPersistentStorage() {
    setPersistentStorage(await ensurePersistentStorageOnOpen());
  }

  async function requestPersistentStorage() {
    const status = await ensurePersistentStorage();
    setPersistentStorage(status);
    setCacheNotice(status === "granted" ? "O navegador marcou os dados do Primor como persistentes." : describePersistentStorage(status));
  }

  /** Devolve um item "com problema" à fila, com as tentativas zeradas, e já tenta enviar. */
  async function retryPending(item: { id: string; label: string }) {
    if (!(await outbox.retry(item.id))) {
      setPendingNotice("Não foi possível devolver este envio à fila neste aparelho. Tente de novo.");
      return;
    }
    await resendPending("manual");
  }

  async function discardPending(item: { id: string; label: string; kind?: string; problem?: boolean; rejected?: boolean; registered?: boolean }) {
    // Recusa já lida: o aviso sai da tela; o servidor guarda a cópia do que recusou e o Administrador a vê.
    const dismissal = item.rejected === true;
    const accepted = await confirm({
      title: dismissal ? "Dispensar este aviso?" : "Descartar este envio?",
      description: dismissal
        ? `${item.label}: o servidor recusou este envio e ele não entra mais na fila. O aviso sai desta tela; a cópia continua guardada no servidor com o Administrador.${item.registered ? " Como o servidor já tinha o registro da foto, o app pede a remoção dele (aparece em Envios até chegar)." : ""}`
        : item.problem
          ? `${item.label}: este envio ficou com problema e não será mais enviado. O servidor pode já ter recebido parte dele; confira a Visita antes de refazer o registro.`
          : item.kind === "journey-start"
            ? `${item.label}: este envio não será mais enviado ao servidor. Se o encerramento desta Jornada também estiver na fila, o servidor vai recusá-lo.`
            : item.kind === "journey-finish"
              ? `${item.label}: este envio não será mais enviado ao servidor. A Jornada volta a aparecer aberta; encerre-a de novo se precisar.`
              : item.kind === "stop-justification"
                ? `${item.label}: esta Justificativa não será mais enviada ao servidor. A parada continua sem Justificativa; escreva de novo se ainda estiver no prazo.`
                : `${item.label}: este envio não será mais enviado ao servidor. Confira a Visita e refaça o registro se precisar.`,
      confirmLabel: dismissal ? "Dispensar aviso" : "Descartar",
      destructive: !dismissal,
    });
    if (accepted) discarding.current.add(item.id);
    if (accepted && !(await outbox.discard(item.id))) setPendingNotice(dismissal ? "Não foi possível dispensar este aviso neste aparelho. Tente de novo." : "Não foi possível descartar este envio neste aparelho. Tente de novo.");
  }

  async function requestLogout() {
    if (outbox.count > 0) {
      const accepted = await confirm({
        title: "Sair com envios pendentes?",
        description: `${outbox.count === 1 ? "1 envio ainda não chegou" : `${outbox.count} envios ainda não chegaram`} ao servidor. Eles ficam guardados neste aparelho e voltam a aparecer quando você entrar de novo; nada é apagado.`,
        confirmLabel: "Sair mesmo assim",
      });
      if (!accepted) return;
    }
    onLogout();
  }

  return {
    tab,
    setTab,
    scoreVisitId,
    setScoreVisitId,
    routes,
    visits,
    setVisits,
    visitStartPendingIds,
    pdvs,
    fieldChecklist,
    packageInfo,
    fieldProducts,
    formFields,
    formRecords,
    journey: journeyView.journey,
    journeyStartPending: journeyView.startPending,
    journeyFinishPending: journeyView.finishPending,
    setJourney,
    journeyKnown,
    setJourneyKnown,
    lunchEnabled,
    locationEnabled,
    lunch,
    setLunch,
    journeyWarning,
    loading,
    refreshing,
    loadError,
    sessionVerified,
    error,
    setError,
    notice,
    setNotice,
    active,
    setActive,
    showPending,
    setShowPending,
    pendingNotice,
    setPendingNotice,
    online,
    cacheNotice,
    persistentStorage,
    outbox,
    gps,
    dialog,
    confirm,
    refreshJourney,
    load,
    refreshQuietly,
    refreshNow,
    resendPending,
    retryPending,
    requestPersistentStorage,
    discardPending,
    requestLogout,
  };
}

export type PromoterData = ReturnType<typeof usePromoterData>;
