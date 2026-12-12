import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api-client";
import type { PendingItem } from "../src/promoter-drafts";
import { describeResend, outcomeForFailure, resendAll, sendPending, type RequestFn } from "../src/pending-sync";

const record = (overrides: Partial<PendingItem> = {}): PendingItem => ({
  id: "c1", kind: "form-record", visitId: "v1", createdAt: "2026-12-12T10:00:00.000Z", label: "Validade · Leite", payload: { kind: "validity", clientId: "c1" }, attempts: 0, ...overrides,
});
const finish = (overrides: Partial<PendingItem> = {}): PendingItem => record({ id: "finish:v1", kind: "finish", payload: { boxesGenerated: 2 }, createdAt: "2026-12-12T09:00:00.000Z", ...overrides });
const client = (status: number, message = "erro", code?: string) => new ApiError(message, { status, kind: "client", payload: code ? { code } : null });
const network = () => new ApiError("Sem conexão. Seus dados continuam na tela; tente de novo.", { kind: "network" });

describe("sendPending", () => {
  it("monta a chamada certa para cada tipo de envio guardado", async () => {
    const request = vi.fn().mockResolvedValue({});
    await sendPending(record(), request as unknown as RequestFn);
    await sendPending(finish(), request as unknown as RequestFn);
    await sendPending(finish({ id: "incomplete:v1", kind: "incomplete", payload: { reason: "Loja fechada" } }), request as unknown as RequestFn);
    expect(request.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
      "POST /api/visits/v1/form-records", "PATCH /api/visits/v1/finish", "PATCH /api/visits/v1/incomplete",
    ]);
    expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({ clientId: "c1" });
  });
});

describe("outcomeForFailure", () => {
  it("mantém o item quando a rede caiu, a conexão está lenta ou a sessão venceu", () => {
    expect(outcomeForFailure(record(), network()).status).toBe("retry");
    expect(outcomeForFailure(record(), new ApiError("lento", { kind: "timeout" })).status).toBe("retry");
    expect(outcomeForFailure(record(), new ApiError("Sua sessão expirou", { kind: "auth", status: 401 })).status).toBe("retry");
    expect(outcomeForFailure(record(), new ApiError("500", { kind: "server", status: 500 })).status).toBe("retry");
    expect(outcomeForFailure(record(), new TypeError("Failed to fetch")).status).toBe("retry");
  });

  it("descarta o encerramento guardado quando a Visita já estava encerrada (404)", () => {
    const outcome = outcomeForFailure(finish(), client(404, "Visita não encontrada ou já encerrada"));
    expect(outcome.status).toBe("already");
  });

  it("recusa o registro quando a Visita não existe mais e quando o servidor o rejeita", () => {
    expect(outcomeForFailure(record(), client(404)).status).toBe("rejected");
    const outcome = outcomeForFailure(record(), client(409, "Este Produto já foi registrado", "product_already_recorded"));
    expect(outcome).toEqual({ status: "rejected", message: "Este Produto já foi registrado" });
    expect(outcomeForFailure(record(), client(422, "Preencha Lote")).status).toBe("rejected");
  });
});

describe("resendAll", () => {
  it("envia registros antes do encerramento e remove o que foi enviado", async () => {
    const calls: string[] = [];
    const request = (async (url: string) => { calls.push(url); return {}; }) as RequestFn;
    const summary = await resendAll([finish(), record({ id: "c2", createdAt: "2026-12-12T10:05:00.000Z" }), record()], request);
    expect(calls).toEqual(["/api/visits/v1/form-records", "/api/visits/v1/form-records", "/api/visits/v1/finish"]);
    expect(summary).toMatchObject({ sent: 3, items: [], stopped: false });
  });

  it("para na primeira falha de rede, guarda o motivo e não envia o encerramento fora de ordem", async () => {
    const request = vi.fn().mockRejectedValue(network());
    const summary = await resendAll([finish(), record()], request as unknown as RequestFn);
    expect(request).toHaveBeenCalledTimes(1);
    expect(summary.stopped).toBe(true);
    expect(summary.items).toHaveLength(2);
    expect(summary.items.find((item) => item.id === "c1")).toMatchObject({ attempts: 1, error: expect.stringMatching(/Sem conexão/) });
    expect(summary.items.find((item) => item.id === "finish:v1")?.attempts).toBe(0);
  });

  it("marca como recusado o que o servidor rejeita e segue com os demais", async () => {
    const request = vi.fn()
      .mockRejectedValueOnce(client(422, "Preencha Lote"))
      .mockResolvedValueOnce({});
    const summary = await resendAll([record(), record({ id: "c2", createdAt: "2026-12-12T10:05:00.000Z" })], request as unknown as RequestFn);
    expect(summary).toMatchObject({ sent: 1, rejected: 1, stopped: false });
    expect(summary.items).toEqual([expect.objectContaining({ id: "c1", rejected: true, error: "Preencha Lote" })]);
  });

  it("não reenvia item já recusado", async () => {
    const request = vi.fn().mockResolvedValue({});
    const summary = await resendAll([record({ rejected: true, error: "Preencha Lote" })], request as unknown as RequestFn);
    expect(request).not.toHaveBeenCalled();
    expect(summary.items).toHaveLength(1);
  });
});

describe("describeResend", () => {
  const base = { sent: 0, already: 0, rejected: 0, stopped: false, message: "" };

  it("resume enviados, já presentes e recusados com singular e plural", () => {
    expect(describeResend({ ...base, sent: 1 })).toBe("1 envio concluído.");
    expect(describeResend({ ...base, sent: 3, already: 2 })).toBe("3 envios concluídos. 2 envios já estavam no servidor e foram dispensados.");
    expect(describeResend({ ...base, rejected: 1 })).toBe("1 envio foi recusado pelo servidor; veja o motivo e descarte.");
    expect(describeResend({ ...base, rejected: 2 })).toBe("2 envios foram recusados pelo servidor; veja o motivo e descarte.");
  });

  it("explica que o restante ficou guardado quando o envio parou", () => {
    expect(describeResend({ ...base, sent: 1, stopped: true, message: "Sem conexão." })).toBe("1 envio concluído. Sem conexão. O restante continua guardado.");
  });

  it("devolve texto vazio quando não havia nada a relatar", () => {
    expect(describeResend(base)).toBe("");
  });
});
