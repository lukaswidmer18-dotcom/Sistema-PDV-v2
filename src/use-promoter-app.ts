import { useEffect } from "react";
import {
  completedPdvIds,
  lateRouteStops,
  pdvIdsWithStatusToday,
  promoterToday,
  routeLoadState,
  routesForDay,
  stalePackageNotice,
  startBlockReason,
} from "./promoter-logic";
import { browserStorage, closingPendingForVisit } from "./promoter-drafts";
import { describeGps } from "./geo-position";
import { usePromoterData } from "./use-promoter-data";
import { usePromoterFlow } from "./use-promoter-flow";
import { useConsentTerm } from "./use-consent-term";
import { APP_OUTDATED_MESSAGE } from "./app-version";
import { canStartJourney, packageAgeLabel } from "./package-age";
import { shouldShowIosNotice } from "./ios-notice";
import { storageNotice } from "./queue-status";
import { useAppUpdate } from "./use-app-update";
import { startRefusalNotice } from "./offline-journey";
import { visitProblemNotice } from "./offline-visit";
import type { User } from "./app-types";

export function usePromoterApp(user: User, onLogout: () => void, offlineStart: boolean) {
  const data = usePromoterData(user, onLogout, offlineStart);
  const consent = useConsentTerm(data.online, user.id);
  const update = useAppUpdate(data.outbox.count, data.confirm);
  // O pacote que está no aparelho decide se dá para iniciar a Jornada sem conexão (ticket 06 da fila offline): a Rota de hoje (ou "Dia sem Rota") e até 2 dias.
  const packageTimeZone = data.packageInfo?.timeZone;
  const packageToday = data.packageInfo ? promoterToday(packageTimeZone, data.packageInfo.localDate) : "";
  const hasTodayRoute = routesForDay(data.routes, packageToday).length > 0;
  const journeyStartInput = {
    packageGeneratedAt: data.packageInfo?.generatedAt ?? null,
    hasTodayRoute,
    dayOff: data.packageInfo ? data.packageInfo.dayOffDates.includes(packageToday) : false,
    now: new Date(),
    timeZone: packageTimeZone ?? "America/Sao_Paulo",
  };
  const offlineJourneyStart = canStartJourney({ ...journeyStartInput, online: false });
  const flow = usePromoterFlow(user, data, () => void consent.reloadConsent(), offlineJourneyStart);
  const {
    packageInfo,
    routes,
    visits,
    pdvs,
    loading,
    loadError,
    active,
    online,
    journeyKnown,
    journey,
    outbox,
    fieldProducts,
    error,
    tab,
    gps,
  } = data;
  const { startingPdv, visitPhase, offlineVisitStart } = flow;

  const timeZone = packageInfo?.timeZone;

  const today = packageInfo ? promoterToday(timeZone, packageInfo.localDate) : "";

  const todaysRoutes = routesForDay(routes, today);

  const lateStops = lateRouteStops(routes, visits, today, timeZone);

  const doneIds = completedPdvIds(visits, today, timeZone);

  const incompleteIds = pdvIdsWithStatusToday(visits, "INCOMPLETE", today, timeZone);

  const pdvById = new Map(pdvs.map((pdv) => [pdv.id, pdv]));

  const routeState = routeLoadState({ loading, loadError, routeCount: todaysRoutes.length });

  const staleNotice = stalePackageNotice(packageInfo?.localDate ?? null, today);

  // Fila grande demais no aparelho: aos 150 MB só avisa; aos 300 MB não inicia Visita nova (a em andamento segue).
  const queueStorage = storageNotice(outbox.bytes);
  const storageFull = queueStorage.level === "blocked";

  // Sem rede a Visita ainda começa se o pacote do aparelho serve (versão e idade); senão o motivo diz o que fazer.
  const visitStartNeedsNetwork = !online && !offlineVisitStart.allowed;
  const startNote = active ? "" : update.outdated ? APP_OUTDATED_MESSAGE : storageFull ? queueStorage.message : visitStartNeedsNetwork ? offlineVisitStart.reason : startBlockReason({ online: true, activeVisitPdvName: null, journeyKnown, hasJourney: Boolean(journey) });

  // App abaixo da versão mínima do servidor: não inicia Visita nova, mas a fila segue sendo enviada.
  const startBlocked = Boolean(active) || visitStartNeedsNetwork || (journeyKnown && !journey) || startingPdv !== null || update.outdated || storageFull;

  const packageAge = packageInfo ? packageAgeLabel(packageInfo.generatedAt, packageInfo.timeZone) : "";

  const journeyStart = canStartJourney({ ...journeyStartInput, online });

  // O servidor recusou o início da Jornada que o app tinha guardado: a Jornada some da tela e o motivo fica à vista.
  const journeyRefusal = journey ? "" : startRefusalNotice(outbox.items, today, timeZone ?? "America/Sao_Paulo");

  // Uma recusa pode vir do Termo de ciência (versão nova publicada depois da última leitura): relê o estado dele para a tela certa aparecer.
  useEffect(() => {
    if (journeyRefusal && online) void consent.reloadConsent();
  }, [journeyRefusal, online]);

  // Início ou encerramento de Visita recusado ou parado: a Visita na tela não bate com o servidor.
  const visitProblem = visitProblemNotice(outbox.items);

  const showIosNotice = typeof navigator !== "undefined" && shouldShowIosNotice({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, storage: browserStorage() });

  const closingPending = active ? closingPendingForVisit(outbox.items, active.id) : undefined;

  const activeProducts = active ? fieldProducts.filter((product) => product.pdv_id === active.pdv_id) : [];

  const history = visits.filter((visit) => visit.status !== "IN_PROGRESS");

  const topError = error || (tab === "Rota" && routeState === "error" ? "" : loadError);

  const gpsDetail = describeGps(gps).detail;

  const finishLabel = visitPhase === "reading" ? "Lendo posição..." : visitPhase === "sending" ? "Enviando..." : "Finalizar Visita";

  return {
    ...data,
    ...flow,
    ...consent,
    ...update,
    user,
    timeZone,
    today,
    todaysRoutes,
    lateStops,
    doneIds,
    incompleteIds,
    pdvById,
    routeState,
    staleNotice,
    startNote,
    startBlocked,
    queueStorage,
    packageAge,
    journeyStart,
    journeyRefusal,
    visitProblem,
    showIosNotice,
    closingPending,
    activeProducts,
    history,
    topError,
    gpsDetail,
    finishLabel,
  };
}

export type PromoterView = ReturnType<typeof usePromoterApp>;
