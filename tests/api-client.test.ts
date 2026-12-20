import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, describeApiError, isNetworkFailure, requestJson } from "../src/api-client";

afterEach(() => vi.unstubAllGlobals());

describe("requestJson", () => {
  it("shares concurrent identical GET requests", async () => {
    let finish!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => { finish = resolve; });
    const fetchMock = vi.fn(() => response);
    vi.stubGlobal("fetch", fetchMock);

    const first = requestJson<{ count: number }>("/api/deduplicated");
    const second = requestJson<{ count: number }>("/api/deduplicated");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    finish(new Response(JSON.stringify({ count: 7 }), { headers: { "Content-Type": "application/json" } }));
    await expect(Promise.all([first, second])).resolves.toEqual([{ count: 7 }, { count: 7 }]);
  });

  it("does not cache completed GET responses", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ count: 1 })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ count: 2 })));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson<{ count: number }>("/api/fresh")).resolves.toEqual({ count: 1 });
    await expect(requestJson<{ count: number }>("/api/fresh")).resolves.toEqual({ count: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("erros da API", () => {
  it("carrega status, código e detalhes sem quebrar quem lê só a mensagem", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "A Visita ainda não pode ser concluída", details: ["Foto de fachada obrigatória", "Preencha o Checklist"], code: "incomplete" }), { status: 422 })));
    const error = await requestJson("/api/visits/1/finish", { method: "PATCH", body: "{}" }).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: "A Visita ainda não pode ser concluída", status: 422, code: "incomplete", details: ["Foto de fachada obrigatória", "Preencha o Checklist"] });
    expect(describeApiError(error, "falhou")).toBe("A Visita ainda não pode ser concluída: Foto de fachada obrigatória; Preencha o Checklist");
  });

  it("usa mensagem em português quando o corpo do erro não é JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Payload Too Large</html>", { status: 413 })));
    await expect(requestJson("/api/visits/1/photos", { method: "POST", body: "x" })).rejects.toMatchObject({ status: 413, message: "O arquivo é grande demais para enviar" });
  });

  it("falha de conexão vira ApiError de rede (isNetworkFailure) e guarda o TypeError original como causa", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const error = await requestJson("/api/qualquer").catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "network" });
    expect((error as ApiError).cause).toBeInstanceOf(TypeError);
    expect(isNetworkFailure(error)).toBe(true);
  });

  it("não força Content-Type JSON em FormData e mantém JSON nos demais", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal("fetch", fetchMock);
    await requestJson("/api/visits/1/photos", { method: "POST", body: new FormData() });
    await requestJson("/api/outra", { method: "POST", body: "{}" });
    expect(new Headers(fetchMock.mock.calls[0][1].headers).has("Content-Type")).toBe(false);
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get("Content-Type")).toBe("application/json");
  });

  it("respeita o Content-Type que o chamador pediu (bytes de foto), sem somar o JSON padrão", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal("fetch", fetchMock);
    await requestJson("/api/visits/1/photos/2/bytes", { method: "PUT", body: new ArrayBuffer(2), headers: { "Content-Type": "image/jpeg" } });
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get("Content-Type")).toBe("image/jpeg");
  });

  it("describeApiError usa o texto padrão para erros que não são da API", () => {
    expect(describeApiError("estranho", "Não foi possível")).toBe("Não foi possível");
    expect(describeApiError(new Error("simples"), "Não foi possível")).toBe("simples");
  });
});
