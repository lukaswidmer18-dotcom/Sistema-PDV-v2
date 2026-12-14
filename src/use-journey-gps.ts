import { useEffect, useState } from "react";
import { requestJson } from "./api-client";
import {
  GPS_PING_INTERVAL_MS, INITIAL_GPS_STATE, PAUSE_PINGS_WHEN_HIDDEN, readPositionResult, withGpsPhase, type GpsState,
} from "./geo-position";

type GpsJourney = { id: string; location_notice_accepted_at?: string | null };

/** Envia a posição à Jornada aberta: agora, a cada 30 s e de novo quando o app volta a ficar visível. */
export function useJourneyGps(journey: GpsJourney | null, online: boolean, locationEnabled = true): GpsState {
  const [state, setState] = useState<GpsState>(INITIAL_GPS_STATE);
  const journeyId = journey?.id ?? null;
  const noticeAccepted = Boolean(journey?.location_notice_accepted_at);

  useEffect(() => {
    if (!journeyId) { setState(INITIAL_GPS_STATE); return; }
    if (!locationEnabled) { setState((current) => withGpsPhase(current, "disabled")); return; }
    if (!noticeAccepted) { setState((current) => withGpsPhase(current, "no_notice")); return; }
    if (!online) { setState((current) => withGpsPhase(current, "offline")); return; }
    if (!navigator.geolocation) { setState((current) => withGpsPhase(current, "unsupported")); return; }

    let cancelled = false;
    let capturing = false;
    const capture = async () => {
      if (capturing || cancelled) return;
      if (PAUSE_PINGS_WHEN_HIDDEN && document.visibilityState !== "visible") { setState((current) => withGpsPhase(current, "paused")); return; }
      capturing = true;
      setState((current) => withGpsPhase(current, "reading"));
      try {
        const result = await readPositionResult();
        if (cancelled) return;
        if (!result.ok) { setState((current) => withGpsPhase(current, "failed", { reason: result.reason })); return; }
        const { latitude, longitude, accuracy } = result.position;
        setState((current) => withGpsPhase(current, "sending", { accuracy }));
        try {
          await requestJson("/api/journeys/location", { method: "POST", body: JSON.stringify({ journeyId, latitude, longitude, accuracy }) });
          if (!cancelled) setState((current) => withGpsPhase(current, "ok", { accuracy, lastOkAt: Date.now() }));
        } catch {
          if (!cancelled) setState((current) => withGpsPhase(current, "failed", { reason: "send_failed" }));
        }
      } finally {
        capturing = false;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void capture();
      else if (PAUSE_PINGS_WHEN_HIDDEN) setState((current) => withGpsPhase(current, "paused"));
    };

    setState((current) => withGpsPhase(current, "waiting"));
    void capture();
    const timer = window.setInterval(() => { void capture(); }, GPS_PING_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [journeyId, noticeAccepted, online, locationEnabled]);

  return state;
}
