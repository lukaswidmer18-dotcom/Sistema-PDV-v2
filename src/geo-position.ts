export const GPS_PING_INTERVAL_MS = 30_000;
export const GPS_READ_TIMEOUT_MS = 12_000;
/**
 * Decisão do dono do produto (commit 82783a9, "Keep PWA GPS polling in background"): o PWA continua tentando enviar
 * a posição com a tela em segundo plano e o navegador decide se limita. Trocar para true volta ao comportamento do
 * ticket 30 (pausar enquanto oculto e enviar uma posição ao voltar).
 */
export const PAUSE_PINGS_WHEN_HIDDEN = false;

export type GeoFailure = "denied" | "unavailable" | "timeout" | "unsupported" | "unknown" | "disabled";
export type GeoPosition = { latitude: number; longitude: number; accuracy: number };
export type GeoResult = { ok: true; position: GeoPosition } | { ok: false; reason: GeoFailure };

type GeolocationLike = Pick<Geolocation, "getCurrentPosition">;

/** Códigos de GeolocationPositionError: 1 permissão negada, 2 posição indisponível, 3 tempo esgotado. */
export function geoFailureFromCode(code: number | undefined): GeoFailure {
  if (code === 1) return "denied";
  if (code === 2) return "unavailable";
  if (code === 3) return "timeout";
  return "unknown";
}

const FAILURE_MESSAGES: Record<GeoFailure, string> = {
  denied: "Localização bloqueada para o Primor. Libere a permissão de localização nas configurações do navegador.",
  unavailable: "O aparelho não conseguiu obter a posição. Confira se o GPS está ligado e tente em um lugar aberto.",
  timeout: "O GPS demorou demais para responder. Tente de novo em um lugar com melhor sinal.",
  unsupported: "Este navegador não oferece localização.",
  unknown: "Não foi possível ler a posição agora.",
  disabled: "A localização está desligada para a sua Empresa.",
};
export const geoFailureMessage = (reason: GeoFailure): string => FAILURE_MESSAGES[reason];

/** "±18 m" abaixo de 1 km, "±1,2 km" acima; vazio quando o aparelho não informou a precisão. */
export function formatAccuracy(meters: number | null | undefined): string {
  if (typeof meters !== "number" || !Number.isFinite(meters) || meters < 0) return "";
  if (meters < 1000) return `±${Math.max(1, Math.round(meters))} m`;
  return `±${(meters / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}

/** Lê a posição uma vez e diz o motivo quando falha (o chamador decide se segue sem posição). */
export function readPositionResult(options: { geolocation?: GeolocationLike | undefined | null; timeoutMs?: number; highAccuracy?: boolean } = {}): Promise<GeoResult> {
  const geolocation = "geolocation" in options ? options.geolocation : (typeof navigator === "undefined" ? undefined : navigator.geolocation);
  if (!geolocation) return Promise.resolve({ ok: false, reason: "unsupported" });
  const timeoutMs = options.timeoutMs ?? GPS_READ_TIMEOUT_MS;
  return new Promise<GeoResult>((resolve) => {
    let settled = false;
    const finish = (result: GeoResult) => { if (!settled) { settled = true; clearTimeout(guard); resolve(result); } };
    // Rede de segurança: alguns navegadores demoram a chamar o erro quando a página fica oculta.
    const guard = setTimeout(() => finish({ ok: false, reason: "timeout" }), timeoutMs + 3_000);
    try {
      geolocation.getCurrentPosition(
        (position) => finish({ ok: true, position: { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy } }),
        (error) => finish({ ok: false, reason: geoFailureFromCode(error?.code) }),
        { enableHighAccuracy: options.highAccuracy ?? true, maximumAge: 0, timeout: timeoutMs },
      );
    } catch {
      finish({ ok: false, reason: "unknown" });
    }
  });
}

/** Janela da leitura pontual: o primeiro fix do celular costuma vir impreciso (centenas de metros) e melhora em segundos. */
export const GPS_BEST_WINDOW_MS = 8_000;
/** Precisão (metros) a partir da qual a leitura pontual para de esperar. */
export const GPS_GOOD_ENOUGH_METERS = 20;

type WatchLike = Pick<Geolocation, "getCurrentPosition" | "watchPosition" | "clearWatch">;

/**
 * Leitura pontual com a melhor precisão possível (início e fim de Jornada, encerramento de Visita): escuta várias leituras por até
 * `windowMs`, fica com a mais precisa e para antes se uma chegar a `goodEnoughMeters` ou menos. O envio periódico da posição
 * (a cada 30 s) segue na leitura única, `readPositionResult`, para não gastar bateria. Sem `watchPosition`, cai na leitura única.
 * Permissão negada falha na hora; outros erros só valem se nenhuma posição chegar até o fim da janela.
 */
export function readBestPositionResult(
  options: { geolocation?: WatchLike | undefined | null; windowMs?: number; goodEnoughMeters?: number } = {},
): Promise<GeoResult> {
  const geolocation = "geolocation" in options ? options.geolocation : (typeof navigator === "undefined" ? undefined : navigator.geolocation);
  if (!geolocation) return Promise.resolve({ ok: false, reason: "unsupported" });
  if (typeof geolocation.watchPosition !== "function" || typeof geolocation.clearWatch !== "function") return readPositionResult({ geolocation });
  const windowMs = options.windowMs ?? GPS_BEST_WINDOW_MS;
  const goodEnough = options.goodEnoughMeters ?? GPS_GOOD_ENOUGH_METERS;
  return new Promise<GeoResult>((resolve) => {
    let best: GeoPosition | null = null;
    let lastFailure: GeoFailure | null = null;
    let watchId: number | null = null;
    let settled = false;
    const finish = (result: GeoResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (watchId !== null) geolocation.clearWatch(watchId);
      resolve(result);
    };
    const timer = setTimeout(() => finish(best ? { ok: true, position: best } : { ok: false, reason: lastFailure ?? "timeout" }), windowMs);
    try {
      watchId = geolocation.watchPosition(
        (position) => {
          const { latitude, longitude, accuracy } = position.coords;
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(accuracy)) return;
          if (!best || accuracy < best.accuracy) best = { latitude, longitude, accuracy };
          if (best.accuracy <= goodEnough) finish({ ok: true, position: best });
        },
        (error) => {
          const reason = geoFailureFromCode(error?.code);
          if (reason === "denied") finish({ ok: false, reason });
          else lastFailure = reason;
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: windowMs },
      );
      // Uma leitura síncrona pode ter resolvido antes de o id voltar: solta o GPS agora.
      if (settled) geolocation.clearWatch(watchId);
    } catch {
      finish({ ok: false, reason: "unknown" });
    }
  });
}

/** Campos de posição prontos para o corpo de uma requisição, ou nada quando a leitura falhou. */
export const positionFields = (result: GeoResult): Partial<GeoPosition> => result.ok ? result.position : {};

export type GpsPhase = "closed" | "disabled" | "no_notice" | "offline" | "unsupported" | "waiting" | "reading" | "sending" | "ok" | "paused" | "failed";
export type GpsFailure = GeoFailure | "send_failed";
export type GpsState = { phase: GpsPhase; reason?: GpsFailure; accuracy: number | null; lastOkAt: number | null };
export type GpsTone = "idle" | "ok" | "busy" | "warn" | "error";
export type GpsDescription = { chip: string; detail: string; tone: GpsTone };

export const INITIAL_GPS_STATE: GpsState = { phase: "closed", accuracy: null, lastOkAt: null };

const clock = (timestamp: number) => new Date(timestamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Texto curto para a pastilha do cabeçalho e texto completo para a aba Jornada. */
export function describeGps(state: GpsState): GpsDescription {
  const precision = formatAccuracy(state.accuracy);
  const last = state.lastOkAt === null ? "" : ` Última posição enviada às ${clock(state.lastOkAt)}${precision ? ` (${precision})` : ""}.`;
  switch (state.phase) {
    case "closed": return { chip: "", detail: "Jornada fechada; o GPS só funciona com a Jornada aberta.", tone: "idle" };
    case "disabled": return { chip: "", detail: "A localização está desligada para a sua Empresa; o app não lê nem envia a posição.", tone: "idle" };
    case "no_notice": return { chip: "GPS sem aviso", detail: "Aviso de localização não confirmado; a posição não é enviada.", tone: "warn" };
    case "offline": return { chip: "GPS sem rede", detail: `Sem conexão; a posição não está sendo atualizada.${last}`, tone: "warn" };
    case "unsupported": return { chip: "GPS indisponível", detail: geoFailureMessage("unsupported"), tone: "error" };
    case "waiting": return { chip: "GPS aguardando", detail: `Aguardando a primeira posição.${last}`, tone: "busy" };
    case "reading": return { chip: "Lendo GPS...", detail: `Lendo a posição do aparelho...${last}`, tone: "busy" };
    case "sending": return { chip: precision ? `Enviando ${precision}` : "Enviando GPS...", detail: `Enviando a posição${precision ? ` (${precision})` : ""}...${last}`, tone: "busy" };
    case "ok": return { chip: precision ? `GPS ${precision}` : "GPS ligado", detail: `Posição enviada${state.lastOkAt === null ? "" : ` às ${clock(state.lastOkAt)}`}${precision ? ` · precisão ${precision}` : ""}. O navegador pode limitar o GPS com a tela apagada ou o app em segundo plano.`, tone: "ok" };
    case "paused": return { chip: "GPS pausado", detail: `Pausado: o app está em segundo plano.${last}`, tone: "warn" };
    case "failed": {
      if (state.reason === "send_failed") return { chip: "GPS sem envio", detail: `Não foi possível enviar a posição ao servidor agora; o app tenta de novo sozinho.${last}`, tone: "warn" };
      const reason: GeoFailure = state.reason ?? "unknown";
      const chip = reason === "denied" ? "GPS bloqueado" : reason === "timeout" ? "GPS demorou" : reason === "unsupported" ? "GPS indisponível" : "GPS sem sinal";
      return { chip, detail: `${geoFailureMessage(reason)}${last}`, tone: reason === "denied" || reason === "unsupported" ? "error" : "warn" };
    }
  }
}

/** Atualização imutável do estado do GPS. */
export const withGpsPhase = (state: GpsState, phase: GpsPhase, extra: Partial<Pick<GpsState, "reason" | "accuracy" | "lastOkAt">> = {}): GpsState => ({
  ...state,
  phase,
  reason: undefined,
  ...extra,
});
