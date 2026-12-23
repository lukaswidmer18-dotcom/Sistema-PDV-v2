import { afterEach, describe, expect, it, vi } from "vitest";
import {
  INITIAL_GPS_STATE, describeGps, formatAccuracy, geoFailureFromCode, geoFailureMessage, positionFields, readBestPositionResult, readPositionResult, withGpsPhase,
  type GpsState,
} from "../src/geo-position";

afterEach(() => vi.useRealTimers());

describe("códigos de erro do GPS", () => {
  it("diferencia permissão negada, posição indisponível e tempo esgotado", () => {
    expect(geoFailureFromCode(1)).toBe("denied");
    expect(geoFailureFromCode(2)).toBe("unavailable");
    expect(geoFailureFromCode(3)).toBe("timeout");
    expect(geoFailureFromCode(undefined)).toBe("unknown");
    expect(geoFailureFromCode(99)).toBe("unknown");
  });

  it("usa uma mensagem específica para cada motivo, e só a de permissão fala em liberar a permissão", () => {
    expect(geoFailureMessage("denied")).toMatch(/permissão/i);
    expect(geoFailureMessage("unavailable")).toMatch(/GPS está ligado/);
    expect(geoFailureMessage("timeout")).toMatch(/demorou/);
    expect(geoFailureMessage("unavailable")).not.toMatch(/permissão/i);
    expect(geoFailureMessage("timeout")).not.toMatch(/permissão/i);
  });
});

describe("formatAccuracy", () => {
  it("mostra metros arredondados com ±, quilômetros acima de 1 km e nada sem dado", () => {
    expect(formatAccuracy(18.4)).toBe("±18 m");
    expect(formatAccuracy(0.2)).toBe("±1 m");
    expect(formatAccuracy(1250)).toBe("±1,3 km");
    expect(formatAccuracy(null)).toBe("");
    expect(formatAccuracy(undefined)).toBe("");
    expect(formatAccuracy(Number.NaN)).toBe("");
    expect(formatAccuracy(-5)).toBe("");
  });
});

describe("readPositionResult", () => {
  it("devolve a posição lida", async () => {
    const geolocation = { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: -22.9, longitude: -47.06, accuracy: 12 } } as GeolocationPosition) };
    const result = await readPositionResult({ geolocation });
    expect(result).toEqual({ ok: true, position: { latitude: -22.9, longitude: -47.06, accuracy: 12 } });
    expect(positionFields(result)).toEqual({ latitude: -22.9, longitude: -47.06, accuracy: 12 });
  });

  it("devolve o motivo da falha em vez de engolir o erro", async () => {
    for (const [code, reason] of [[1, "denied"], [2, "unavailable"], [3, "timeout"]] as const) {
      const geolocation = { getCurrentPosition: (_ok: PositionCallback, fail?: PositionErrorCallback | null) => fail?.({ code } as GeolocationPositionError) };
      const result = await readPositionResult({ geolocation });
      expect(result).toEqual({ ok: false, reason });
      expect(positionFields(result)).toEqual({});
    }
  });

  it("informa quando o navegador não tem geolocalização", async () => {
    await expect(readPositionResult({ geolocation: undefined })).resolves.toEqual({ ok: false, reason: "unsupported" });
  });

  it("não fica pendurado se o navegador nunca chamar nenhum callback", async () => {
    vi.useFakeTimers();
    const geolocation = { getCurrentPosition: () => undefined };
    const pending = readPositionResult({ geolocation, timeoutMs: 5_000 });
    await vi.advanceTimersByTimeAsync(8_001);
    await expect(pending).resolves.toEqual({ ok: false, reason: "timeout" });
  });

  it("trata exceção síncrona do navegador como falha desconhecida", async () => {
    const geolocation = { getCurrentPosition: () => { throw new Error("boom"); } };
    await expect(readPositionResult({ geolocation })).resolves.toEqual({ ok: false, reason: "unknown" });
  });
});

/** Geolocalização falsa: o teste empurra leituras e erros na hora que quiser. */
function fakeWatch() {
  let onOk: PositionCallback = () => undefined;
  let onFail: PositionErrorCallback = () => undefined;
  const cleared: number[] = [];
  const options: PositionOptions[] = [];
  const geolocation = {
    getCurrentPosition: vi.fn(),
    watchPosition: (ok: PositionCallback, fail?: PositionErrorCallback | null, opts?: PositionOptions) => {
      onOk = ok;
      onFail = fail ?? (() => undefined);
      if (opts) options.push(opts);
      return 7;
    },
    clearWatch: (id: number) => { cleared.push(id); },
  };
  return {
    geolocation, cleared, options,
    reading: (accuracy: number, latitude = -22.9, longitude = -47.06) => onOk({ coords: { latitude, longitude, accuracy } } as GeolocationPosition),
    error: (code: number) => onFail({ code } as GeolocationPositionError),
  };
}

describe("readBestPositionResult", () => {
  it("para na hora quando uma leitura já tem a precisão suficiente e solta o GPS", async () => {
    const fake = fakeWatch();
    const pending = readBestPositionResult({ geolocation: fake.geolocation });
    fake.reading(350);
    fake.reading(18);
    await expect(pending).resolves.toEqual({ ok: true, position: { latitude: -22.9, longitude: -47.06, accuracy: 18 } });
    expect(fake.cleared).toEqual([7]);
  });

  it("sem leitura boa, espera a janela e fica com a mais precisa, não com a última", async () => {
    vi.useFakeTimers();
    const fake = fakeWatch();
    const pending = readBestPositionResult({ geolocation: fake.geolocation, windowMs: 8_000 });
    fake.reading(400, -22.1, -47.1);
    fake.reading(60, -22.2, -47.2);
    fake.reading(150, -22.3, -47.3);
    await vi.advanceTimersByTimeAsync(7_999);
    let settled = false;
    void pending.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    await expect(pending).resolves.toEqual({ ok: true, position: { latitude: -22.2, longitude: -47.2, accuracy: 60 } });
    expect(fake.cleared).toEqual([7]);
  });

  it("pede alta precisão e nunca usa posição em cache", async () => {
    const fake = fakeWatch();
    const pending = readBestPositionResult({ geolocation: fake.geolocation });
    fake.reading(5);
    await pending;
    expect(fake.options[0]).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
  });

  it("permissão negada falha na hora, sem esperar a janela", async () => {
    const fake = fakeWatch();
    const pending = readBestPositionResult({ geolocation: fake.geolocation });
    fake.error(1);
    await expect(pending).resolves.toEqual({ ok: false, reason: "denied" });
    expect(fake.cleared).toEqual([7]);
  });

  it("um erro passageiro não derruba a leitura se depois chega uma posição", async () => {
    vi.useFakeTimers();
    const fake = fakeWatch();
    const pending = readBestPositionResult({ geolocation: fake.geolocation, windowMs: 8_000 });
    fake.error(2);
    fake.reading(45);
    await vi.advanceTimersByTimeAsync(8_001);
    await expect(pending).resolves.toEqual({ ok: true, position: { latitude: -22.9, longitude: -47.06, accuracy: 45 } });
  });

  it("sem nenhuma leitura até o fim da janela devolve o último erro, ou tempo esgotado", async () => {
    vi.useFakeTimers();
    const withError = fakeWatch();
    const first = readBestPositionResult({ geolocation: withError.geolocation, windowMs: 8_000 });
    withError.error(2);
    await vi.advanceTimersByTimeAsync(8_001);
    await expect(first).resolves.toEqual({ ok: false, reason: "unavailable" });

    const silent = fakeWatch();
    const second = readBestPositionResult({ geolocation: silent.geolocation, windowMs: 8_000 });
    await vi.advanceTimersByTimeAsync(8_001);
    await expect(second).resolves.toEqual({ ok: false, reason: "timeout" });
  });

  it("ignora leitura com coordenada inválida", async () => {
    vi.useFakeTimers();
    const fake = fakeWatch();
    const pending = readBestPositionResult({ geolocation: fake.geolocation, windowMs: 8_000 });
    fake.reading(3, Number.NaN, -47);
    fake.reading(90);
    await vi.advanceTimersByTimeAsync(8_001);
    await expect(pending).resolves.toEqual({ ok: true, position: { latitude: -22.9, longitude: -47.06, accuracy: 90 } });
  });

  it("sem watchPosition cai para a leitura única", async () => {
    const geolocation = { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: -1, longitude: -2, accuracy: 30 } } as GeolocationPosition) };
    await expect(readBestPositionResult({ geolocation })).resolves.toEqual({ ok: true, position: { latitude: -1, longitude: -2, accuracy: 30 } });
  });

  it("informa quando o navegador não tem geolocalização e trata exceção síncrona", async () => {
    await expect(readBestPositionResult({ geolocation: undefined })).resolves.toEqual({ ok: false, reason: "unsupported" });
    const broken = { getCurrentPosition: vi.fn(), watchPosition: () => { throw new Error("boom"); }, clearWatch: vi.fn() };
    await expect(readBestPositionResult({ geolocation: broken })).resolves.toEqual({ ok: false, reason: "unknown" });
  });
});

describe("describeGps", () => {
  const ok: GpsState = { phase: "ok", accuracy: 18, lastOkAt: Date.UTC(2026, 11, 12, 13, 42) };

  it("mostra a precisão ±N m na pastilha quando a posição foi enviada", () => {
    const description = describeGps(ok);
    expect(description.chip).toBe("GPS ±18 m");
    expect(description.tone).toBe("ok");
    expect(description.detail).toMatch(/precisão ±18 m/);
    expect(description.detail).toMatch(/\d{2}:\d{2}/);
  });

  it("fica sem pastilha com a Jornada fechada", () => {
    expect(describeGps(INITIAL_GPS_STATE).chip).toBe("");
  });

  it("mostra mensagens diferentes para permissão negada, indisponível e tempo esgotado", () => {
    const denied = describeGps(withGpsPhase(ok, "failed", { reason: "denied" }));
    const unavailable = describeGps(withGpsPhase(ok, "failed", { reason: "unavailable" }));
    const timeout = describeGps(withGpsPhase(ok, "failed", { reason: "timeout" }));
    expect(denied.chip).toBe("GPS bloqueado");
    expect(denied.tone).toBe("error");
    expect(denied.detail).toMatch(/permissão/i);
    expect(unavailable.chip).toBe("GPS sem sinal");
    expect(unavailable.detail).not.toMatch(/permissão/i);
    expect(timeout.chip).toBe("GPS demorou");
    expect(new Set([denied.detail, unavailable.detail, timeout.detail]).size).toBe(3);
  });

  it("separa falha de leitura de falha de envio ao servidor e lembra a última posição enviada", () => {
    const description = describeGps(withGpsPhase(ok, "failed", { reason: "send_failed" }));
    expect(description.chip).toBe("GPS sem envio");
    expect(description.detail).toMatch(/Última posição enviada/);
  });

  it("explica pausa e falta de rede", () => {
    expect(describeGps(withGpsPhase(ok, "paused")).chip).toBe("GPS pausado");
    expect(describeGps(withGpsPhase(ok, "offline")).chip).toBe("GPS sem rede");
  });
});

describe("withGpsPhase", () => {
  it("não altera o estado anterior e limpa o motivo antigo", () => {
    const failed: GpsState = { phase: "failed", reason: "denied", accuracy: 20, lastOkAt: 1 };
    const next = withGpsPhase(failed, "reading");
    expect(failed.phase).toBe("failed");
    expect(next).toEqual({ phase: "reading", reason: undefined, accuracy: 20, lastOkAt: 1 });
  });
});
