import { describe, expect, it } from "vitest";
import {
  DEGUSTATION_CHUNK_BYTES, DEGUSTATION_PENDING_CAP, DEGUSTATION_STORAGE_CAP_BYTES, checkDegustationCapacity, generateReceiptCode, isPdfBytes, joinPdfChunks,
  normalizeReceiptCode, safePdfFilename, splitPdfIntoChunks, validateDecision, validateDegustationInput,
} from "../src/degustation-domain";

const valid = {
  supervisor: "Maria Souza", eventDate: "2026-12-20", startsAt: "09:00", endsAt: "13:00", city: "Campinas", address: "Rua das Flores, 100", storeName: "Loja Centro",
  clifor: "12345", productEvent: "Degustação de lançamento", seller: "João Lima", promoter: "Ana Costa",
  justification: "Loja pediu evento de lançamento para aumentar giro do produto neste fim de semana.",
};

describe("validateDegustationInput", () => {
  it("aceita dados completos e normaliza espaços", () => {
    const result = validateDegustationInput({ ...valid, supervisor: "  Maria   Souza " });
    expect(result.error).toBeUndefined();
    expect(result.value?.supervisor).toBe("Maria Souza");
  });
  it("exige justificativa de pelo menos 50 caracteres", () => {
    expect(validateDegustationInput({ ...valid, justification: "curta demais" }).error).toMatch(/pelo menos 50/);
    expect(validateDegustationInput({ ...valid, justification: "x".repeat(49) }).error).toMatch(/pelo menos 50/);
    expect(validateDegustationInput({ ...valid, justification: "x".repeat(50) }).error).toBeUndefined();
  });
  it("não conta espaços repetidos para chegar a 50 caracteres", () => {
    expect(validateDegustationInput({ ...valid, justification: `texto${" ".repeat(60)}curto` }).error).toMatch(/pelo menos 50/);
  });
  it("recusa campo vazio ou ausente com o nome do campo em português", () => {
    expect(validateDegustationInput({ ...valid, seller: "   " }).error).toBe("Preencha o campo Vendedor.");
    const { clifor: _omitted, ...withoutClifor } = valid;
    expect(validateDegustationInput(withoutClifor).error).toBe("Preencha o campo Clifor.");
    expect(validateDegustationInput({ ...valid, city: 42 }).error).toBe("Preencha o campo Cidade.");
  });
  it("recusa data inexistente, horário inválido e fim antes do início", () => {
    expect(validateDegustationInput({ ...valid, eventDate: "2026-02-30" }).error).toMatch(/data válida/);
    expect(validateDegustationInput({ ...valid, startsAt: "25:00" }).error).toMatch(/horários válidos/);
    expect(validateDegustationInput({ ...valid, startsAt: "13:00", endsAt: "13:00" }).error).toMatch(/depois do início/);
    expect(validateDegustationInput({ ...valid, startsAt: "14:00", endsAt: "09:00" }).error).toMatch(/depois do início/);
  });
  it("limita o tamanho dos campos", () => {
    expect(validateDegustationInput({ ...valid, city: "c".repeat(161) }).error).toMatch(/Cidade passa de 160/);
    expect(validateDegustationInput({ ...valid, justification: "j".repeat(2001) }).error).toMatch(/Justificativa passa de 2000/);
  });
});

describe("validateDecision", () => {
  it("exige status válido e motivo", () => {
    expect(validateDecision({ status: "PENDING", note: "motivo ok" }).error).toBeDefined();
    expect(validateDecision({ status: "APPROVED", note: "ok" }).error).toMatch(/pelo menos 5/);
    expect(validateDecision({ status: "REJECTED", note: "  fora da regra  " })).toEqual({ status: "REJECTED", note: "fora da regra" });
    expect(validateDecision({ status: "APPROVED", note: "n".repeat(1001) }).error).toMatch(/1\.000/);
  });
});

describe("código de acompanhamento", () => {
  it("gera 20 símbolos legíveis em grupos de 5", () => {
    const code = generateReceiptCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{5}(-[2-9A-HJ-NP-Z]{5}){3}$/);
  });
  it("não repete em 1000 sorteios", () => {
    expect(new Set(Array.from({ length: 1000 }, () => generateReceiptCode())).size).toBe(1000);
  });
  it("mapeia cada byte para um símbolo sem viés (resto de 32)", () => {
    const code = generateReceiptCode((bytes) => { bytes.forEach((_, index) => { bytes[index] = index + 32; }); return bytes; });
    expect(code).toBe("23456-789AB-CDEFG-HJKLM");
  });
  it("normaliza minúsculas, espaços e ausência de hífens", () => {
    const code = "ABCDE-FGHJK-LMNPQ-RSTUV";
    expect(normalizeReceiptCode("abcde fghjk lmnpq rstuv")).toBe(code);
    expect(normalizeReceiptCode("ABCDEFGHJKLMNPQRSTUV")).toBe(code);
    expect(normalizeReceiptCode(`  ${code}  `)).toBe(code);
  });
  it("recusa código curto, com símbolos ambíguos ou de outro tipo", () => {
    expect(normalizeReceiptCode("ABCDE-FGHJK")).toBeNull();
    expect(normalizeReceiptCode("ABCDE-FGHJK-LMNPQ-RSTU0")).toBeNull();
    expect(normalizeReceiptCode("ABCDE-FGHJK-LMNPQ-RSTUO")).toBeNull();
    expect(normalizeReceiptCode(undefined)).toBeNull();
    expect(normalizeReceiptCode(12345)).toBeNull();
  });
});

describe("PDF em partes", () => {
  it("reconhece o cabeçalho de PDF", () => {
    expect(isPdfBytes(new TextEncoder().encode("%PDF-1.7\n..."))).toBe(true);
    expect(isPdfBytes(new TextEncoder().encode("<html>nao pdf"))).toBe(false);
    expect(isPdfBytes(new TextEncoder().encode("%PDF"))).toBe(false);
  });
  it("divide e junta sem perder bytes e mantém cada parte abaixo do limite de linha do D1", () => {
    const bytes = new Uint8Array(DEGUSTATION_CHUNK_BYTES * 2 + 12345).map((_, index) => (index * 31 + 7) % 256);
    const chunks = splitPdfIntoChunks(bytes);
    expect(chunks).toHaveLength(3);
    expect(Math.max(...chunks.map((chunk) => chunk.length))).toBeLessThan(1_000_000);
    expect(Buffer.from(joinPdfChunks(chunks)).equals(Buffer.from(bytes))).toBe(true);
  });
  it("trata arquivo menor que uma parte", () => {
    const bytes = new TextEncoder().encode("%PDF-1.4 pequeno");
    expect(splitPdfIntoChunks(bytes)).toHaveLength(1);
    expect(joinPdfChunks(splitPdfIntoChunks(bytes))).toEqual(bytes);
  });
  it("limpa o nome do arquivo para o cabeçalho de download", () => {
    expect(safePdfFilename("Pedidos Março/Loja \"Centro\".PDF")).toBe("Pedidos-Marco-Loja-Centro.pdf");
    expect(safePdfFilename("../../..pdf")).toBe("pedidos-pdv.pdf");
    expect(safePdfFilename("ç".repeat(200) + ".pdf").length).toBeLessThanOrEqual(84);
  });
});

describe("capacidade da D1", () => {
  it("libera enquanto cabe", () => {
    expect(checkDegustationCapacity({ pendingCount: 0, storedBytes: 0 }, 5_000_000)).toEqual({ ok: true });
  });
  it("bloqueia com mensagem explícita quando há pedidos pendentes demais", () => {
    const gate = checkDegustationCapacity({ pendingCount: DEGUSTATION_PENDING_CAP, storedBytes: 0 }, 1000);
    expect(gate.ok).toBe(false);
  });
  it("bloqueia quando o PDF faria passar do teto de armazenamento", () => {
    expect(checkDegustationCapacity({ pendingCount: 1, storedBytes: DEGUSTATION_STORAGE_CAP_BYTES - 999 }, 1000).ok).toBe(false);
    expect(checkDegustationCapacity({ pendingCount: 1, storedBytes: DEGUSTATION_STORAGE_CAP_BYTES - 1000 }, 1000).ok).toBe(true);
  });
});
