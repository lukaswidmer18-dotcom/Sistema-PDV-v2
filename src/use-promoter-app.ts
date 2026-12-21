import {
  completedPdvIds,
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
import type { User } from "./app-types";

export function usePromoterApp(user: User, onLogout: () => void, offlineStart: boolean) {
  const data = usePromoterData(user, onLogout, offlineStart);
  const consent = useConsentTerm(data.online);
  const update = useAppUpdate(data.outbox.count, data.confirm);
  const flow = usePromoterFlow(user, data, () => void consent.reloadConsent());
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
  const { startingPdv, visitPhase } = flow;

  const timeZone = packageInfo?.timeZone;

  const today = packageInfo ? promoterToday(timeZone, packageInfo.localDate) : "";

  const todaysRoutes = routesForDay(routes, today);

  const doneIds = completedPdvIds(visits, today, timeZone);

  const incompleteIds = pdvIdsWithStatusToday(visits, "INCOMPLETE", today, timeZone);

  const pdvById = new Map(pdvs.map((pdv) => [pdv.id, pdv]));

  const routeState = routeLoadState({ loading, loadError, routeCount: todaysRoutes.length });

  const staleNotice = stalePackageNotice(packageInfo?.localDate ?? null, today);

  // Fila grande demais no aparelho: aos 150 MB só avisa; aos 300 MB não inicia Visita nova (a em andamento segue).
  const queueStorage = storageNotice(outbox.bytes);
  const storageFull = queueStorage.level === "blocked";

  const startNote = active ? "" : update.outdated ? APP_OUTDATED_MESSAGE : storageFull ? queueStorage.message : startBlockReason({ online, activeVisitPdvName: null, journeyKnown, hasJourney: Boolean(journey) });

  // App abaixo da versão mínima do servidor: não inicia Visita nova, mas a fila segue sendo enviada.
  const startBlocked = Boolean(active) || !online || (journeyKnown && !journey) || startingPdv !== null || update.outdated || storageFull;

  const packageAge = packageInfo ? packageAgeLabel(packageInfo.generatedAt, packageInfo.timeZone) : "";

  const journeyStart = canStartJourney({
    online,
    packageGeneratedAt: packageInfo?.generatedAt ?? null,
    hasTodayRoute: todaysRoutes.length > 0,
    now: new Date(),
    timeZone: packageInfo?.timeZone ?? "America/Sao_Paulo",
  });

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
