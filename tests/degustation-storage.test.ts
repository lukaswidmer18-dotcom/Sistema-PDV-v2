import { beforeEach, describe, expect, it } from "vitest";
import { DEGUSTATION_CHUNK_BYTES, type DegustationInput } from "../src/degustation-domain";
import { decideDegustation, degustationUsage, findDegustationByReceipt, findDegustationBySubmission, insertDegustationRequest, listDegustationRequests, purgeDegustationPdf, readDegustationPdf } from "../src/degustation-storage";
import { createTestDatabase } from "./d1-sqlite";

const input: DegustationInput = {
  supervisor: "Maria Souza", eventDate: "2026-12-20", startsAt: "09:00", endsAt: "13:00", city: "Campinas", address: "Rua das Flores, 100", storeName: "Loja Centro",
  clifor: "12345", productEvent: "Degustação de lançamento", seller: "João Lima", promoter: "Ana Costa",
  justification: "Loja pediu evento de lançamento para aumentar giro do produto neste fim de semana.",
};

function fakePdf(size: number, seed = 3) {
  const bytes = new Uint8Array(size).map((_, index) => (index * seed + 11) % 251);
  bytes.set(new TextEncoder().encode("%PDF-1.7\n"));
  return bytes;
}

let ctx: ReturnType<typeof createTestDatabase>;
beforeEach(() => {
  ctx = createTestDatabase();
  ctx.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c1','Empresa Um'),('c2','Empresa Dois');
    INSERT INTO users(id,company_id,username,role) VALUES ('a1','c1','Admin Um','admin'),('a2','c2','Admin Dois','admin');`);
});

async function add(id: string, companyId = "c1", overrides: Partial<DegustationInput> = {}, size = 2000) {
  const pdf = fakePdf(size);
  await insertDegustationRequest(ctx.d1, { id, companyId, receiptHash: `hash-${id}`, submissionId: `sub-${id}`, input: { ...input, ...overrides }, pdf: { filename: "pedidos.pdf", bytes: pdf } });
  return pdf;
}

describe("gravação do pedido com PDF", () => {
  it("guarda o PDF em várias partes e devolve idêntico byte a byte", async () => {
    const original = await add("r1", "c1", {}, DEGUSTATION_CHUNK_BYTES * 2 + 777);
    const chunks = ctx.sqlite.prepare("SELECT chunk_index,length(data_base64) AS size FROM degustation_pdf_chunks WHERE request_id='r1' ORDER BY chunk_index").all() as Array<{ chunk_index: number; size: number }>;
    expect(chunks.map((chunk) => chunk.chunk_index)).toEqual([0, 1, 2]);
    expect(Math.max(...chunks.map((chunk) => chunk.size))).toBeLessThan(1_000_000);
    const result = await readDegustationPdf(ctx.d1, "c1", "r1");
    expect(result.status).toBe("ok");
    if (result.status === "ok") expect(Buffer.from(result.bytes).equals(Buffer.from(original))).toBe(true);
  });

  it("é atômico: conflito no pedido não deixa partes órfãs", async () => {
    await add("r1");
    await expect(insertDegustationRequest(ctx.d1, { id: "r2", companyId: "c1", receiptHash: "hash-r1", submissionId: "sub-r2", input, pdf: { filename: "x.pdf", bytes: fakePdf(DEGUSTATION_CHUNK_BYTES * 2) } })).rejects.toThrow();
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get()).toEqual({ n: 1 });
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id='r2'").get()).toEqual({ n: 0 });
  });

  it("é atômico: falha numa parte posterior desfaz o pedido e as partes já gravadas", async () => {
    // O pedido e a parte 0 entram bem; a parte 1 viola o limite de 1.000.000 caracteres do banco.
    const failingDb = {
      batch: ctx.d1.batch.bind(ctx.d1),
      prepare: (sql: string) => {
        const statement = ctx.d1.prepare(sql);
        if (!sql.includes("INTO degustation_pdf_chunks")) return statement;
        return { bind: (...values: unknown[]) => statement.bind(...(values[1] === 1 ? [values[0], values[1], "x".repeat(1_000_001)] : values)) };
      },
    } as unknown as D1Database;
    await expect(insertDegustationRequest(failingDb, { id: "r9", companyId: "c1", receiptHash: "hash-r9", submissionId: "sub-r9", input, pdf: { filename: "x.pdf", bytes: fakePdf(DEGUSTATION_CHUNK_BYTES * 2 + 10) } })).rejects.toThrow();
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_requests").get()).toEqual({ n: 0 });
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_pdf_chunks").get()).toEqual({ n: 0 });
  });

  it("o mesmo formulário (submission_id) não vira dois pedidos na mesma Empresa", async () => {
    await add("r1");
    await expect(insertDegustationRequest(ctx.d1, { id: "r2", companyId: "c1", receiptHash: "hash-outro", submissionId: "sub-r1", input, pdf: { filename: "x.pdf", bytes: fakePdf(2000) } })).rejects.toThrow();
    expect(await findDegustationBySubmission(ctx.d1, "c1", "sub-r1")).toBe(true);
    expect(await findDegustationBySubmission(ctx.d1, "c2", "sub-r1")).toBe(false);
    expect(await findDegustationBySubmission(ctx.d1, "c1", "sub-nao-existe")).toBe(false);
  });

  it("recusa Empresa inexistente e justificativa curta direto no banco", async () => {
    await expect(add("r3", "nao-existe")).rejects.toThrow();
    await expect(add("r4", "c1", { justification: "curta" })).rejects.toThrow();
  });

  it("calcula uso para o teto de armazenamento", async () => {
    await add("r1", "c1", {}, 3000);
    await add("r2", "c1", {}, 4000);
    await add("r3", "c2", {}, 9000);
    expect(await degustationUsage(ctx.d1, "c1")).toEqual({ pendingCount: 2, storedBytes: 7000, recentCount: 2 });
    expect(await degustationUsage(ctx.d1, "c2")).toEqual({ pendingCount: 1, storedBytes: 9000, recentCount: 1 });
    await decideDegustation(ctx.d1, { id: "r1", companyId: "c1", actorId: "a1", supportSessionId: null, status: "APPROVED", note: "tudo certo" });
    expect(await degustationUsage(ctx.d1, "c1")).toEqual({ pendingCount: 1, storedBytes: 7000, recentCount: 2 });
  });

  it("conta só envios da última hora e devolve o espaço do anexo descartado", async () => {
    await add("r1", "c1", {}, 3000);
    await add("r2", "c1", {}, 4000);
    ctx.sqlite.exec("UPDATE degustation_requests SET created_at=datetime('now','-2 hours') WHERE id='r1'");
    expect((await degustationUsage(ctx.d1, "c1")).recentCount).toBe(1);
    await decideDegustation(ctx.d1, { id: "r2", companyId: "c1", actorId: "a1", supportSessionId: null, status: "APPROVED", note: "tudo certo" });
    expect(await purgeDegustationPdf(ctx.d1, "c1", "r2")).toBe(true);
    expect((await degustationUsage(ctx.d1, "c1")).storedBytes).toBe(3000);
  });
});

describe("descarte do anexo", () => {
  it("apaga as partes de pedido decidido, guarda o registro e responde purged na leitura", async () => {
    await add("r1", "c1", {}, DEGUSTATION_CHUNK_BYTES * 2);
    await decideDegustation(ctx.d1, { id: "r1", companyId: "c1", actorId: "a1", supportSessionId: null, status: "REJECTED", note: "Fora da política" });
    expect(await purgeDegustationPdf(ctx.d1, "c1", "r1")).toBe(true);
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id='r1'").get()).toEqual({ n: 0 });
    expect(ctx.sqlite.prepare("SELECT status,decision_note,pdf_purged_at IS NOT NULL AS purged FROM degustation_requests WHERE id='r1'").get()).toEqual({ status: "REJECTED", decision_note: "Fora da política", purged: 1 });
    expect((await readDegustationPdf(ctx.d1, "c1", "r1")).status).toBe("purged");
    expect((await listDegustationRequests(ctx.d1, { companyId: "c1", status: "REJECTED", page: 1, query: "" })).items[0].pdf_purged_at).not.toBeNull();
  });
  it("não apaga anexo de pedido pendente, de outra Empresa nem duas vezes", async () => {
    await add("r1");
    expect(await purgeDegustationPdf(ctx.d1, "c1", "r1")).toBe(false);
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id='r1'").get()).toEqual({ n: 1 });
    await decideDegustation(ctx.d1, { id: "r1", companyId: "c1", actorId: "a1", supportSessionId: null, status: "APPROVED", note: "tudo certo" });
    expect(await purgeDegustationPdf(ctx.d1, "c2", "r1")).toBe(false);
    expect(ctx.sqlite.prepare("SELECT COUNT(*) AS n FROM degustation_pdf_chunks WHERE request_id='r1'").get()).toEqual({ n: 1 });
    expect(await purgeDegustationPdf(ctx.d1, "c1", "r1")).toBe(true);
    expect(await purgeDegustationPdf(ctx.d1, "c1", "r1")).toBe(false);
  });
});

describe("integridade do anexo", () => {
  it("detecta parte ausente", async () => {
    await add("r1", "c1", {}, DEGUSTATION_CHUNK_BYTES * 2);
    ctx.sqlite.exec("DELETE FROM degustation_pdf_chunks WHERE request_id='r1' AND chunk_index=1");
    expect((await readDegustationPdf(ctx.d1, "c1", "r1")).status).toBe("corrupt");
  });
  it("detecta conteúdo alterado", async () => {
    await add("r1", "c1", {}, 3000);
    ctx.sqlite.exec(`UPDATE degustation_pdf_chunks SET data_base64='${Buffer.from(fakePdf(3000, 5)).toString("base64")}' WHERE request_id='r1'`);
    expect((await readDegustationPdf(ctx.d1, "c1", "r1")).status).toBe("corrupt");
  });
});

describe("isolamento entre Empresas", () => {
  it("não lê, lista, consulta nem decide pedido de outra Empresa", async () => {
    await add("r1", "c1");
    expect((await readDegustationPdf(ctx.d1, "c2", "r1")).status).toBe("missing");
    expect((await listDegustationRequests(ctx.d1, { companyId: "c2", status: "PENDING", page: 1, query: "" })).items).toEqual([]);
    expect(await findDegustationByReceipt(ctx.d1, "c2", "hash-r1")).toBeNull();
    expect(await decideDegustation(ctx.d1, { id: "r1", companyId: "c2", actorId: "a2", supportSessionId: null, status: "APPROVED", note: "tentativa indevida" })).toBe(false);
    expect(ctx.sqlite.prepare("SELECT status FROM degustation_requests WHERE id='r1'").get()).toEqual({ status: "PENDING" });
  });
});

describe("consulta pelo código", () => {
  it("devolve só campos públicos, sem identificadores internos, PDF ou dados do vendedor", async () => {
    await add("r1");
    const row = await findDegustationByReceipt(ctx.d1, "c1", "hash-r1") as Record<string, unknown>;
    expect(row.store_name).toBe("Loja Centro");
    expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["id", "seller", "supervisor", "promoter", "justification", "pdf_filename", "decided_by"]));
    expect(await findDegustationByReceipt(ctx.d1, "c1", "hash-outro")).toBeNull();
  });
});

describe("decisão", () => {
  it("registra quem decidiu, quando e o motivo; só decide uma vez", async () => {
    await add("r1");
    expect(await decideDegustation(ctx.d1, { id: "r1", companyId: "c1", actorId: "a1", supportSessionId: null, status: "REJECTED", note: "Fora da política" })).toBe(true);
    expect(ctx.sqlite.prepare("SELECT status,decision_note,decided_by,decided_at IS NOT NULL AS decided FROM degustation_requests WHERE id='r1'").get())
      .toEqual({ status: "REJECTED", decision_note: "Fora da política", decided_by: "a1", decided: 1 });
    expect(await decideDegustation(ctx.d1, { id: "r1", companyId: "c1", actorId: "a1", supportSessionId: null, status: "APPROVED", note: "mudei de ideia" })).toBe(false);
    expect(ctx.sqlite.prepare("SELECT status FROM degustation_requests WHERE id='r1'").get()).toEqual({ status: "REJECTED" });
  });
  it("mostra Suporte Primor quando a decisão veio de sessão de suporte", async () => {
    await add("r1");
    await decideDegustation(ctx.d1, { id: "r1", companyId: "c1", actorId: "a1", supportSessionId: "sessao-suporte-1", status: "APPROVED", note: "Aprovado pelo suporte" });
    const list = await listDegustationRequests(ctx.d1, { companyId: "c1", status: "APPROVED", page: 1, query: "" });
    expect(list.items[0].reviewer_name).toBe("Suporte Primor");
  });
  it("o banco recusa decisão sem motivo ou sem autor", async () => {
    await add("r1");
    expect(() => ctx.sqlite.exec("UPDATE degustation_requests SET status='APPROVED',decided_at=datetime('now'),decided_by='a1' WHERE id='r1'")).toThrow();
    expect(() => ctx.sqlite.exec("UPDATE degustation_requests SET status='APPROVED',decided_at=datetime('now'),decision_note='ok ok ok' WHERE id='r1'")).toThrow();
  });
});

describe("lista do Admin", () => {
  it("filtra por situação, pagina de 20 em 20 e ordena pendentes pela data do evento", async () => {
    for (let index = 1; index <= 22; index += 1) await add(`p${String(index).padStart(2, "0")}`, "c1", { eventDate: `2026-12-${String(index).padStart(2, "0")}` });
    await decideDegustation(ctx.d1, { id: "p01", companyId: "c1", actorId: "a1", supportSessionId: null, status: "APPROVED", note: "aprovado" });
    const first = await listDegustationRequests(ctx.d1, { companyId: "c1", status: "PENDING", page: 1, query: "" });
    expect(first.items).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    expect(first.items[0].event_date).toBe("2026-12-02");
    const second = await listDegustationRequests(ctx.d1, { companyId: "c1", status: "PENDING", page: 2, query: "" });
    expect(second.items).toHaveLength(1);
    expect(second.hasMore).toBe(false);
    const approved = await listDegustationRequests(ctx.d1, { companyId: "c1", status: "APPROVED", page: 1, query: "" });
    expect(approved.items.map((item) => item.id)).toEqual(["p01"]);
    expect(approved.items[0].reviewer_name).toBe("Admin Um");
  });
  it("ordena de forma estável quando data e hora de criação empatam", async () => {
    for (const id of ["p3", "p1", "p2"]) await add(id, "c1", { eventDate: "2026-12-20" });
    ctx.sqlite.exec("UPDATE degustation_requests SET created_at='2026-12-01 10:00:00'");
    const page = await listDegustationRequests(ctx.d1, { companyId: "c1", status: "PENDING", page: 1, query: "" });
    expect(page.items.map((item) => item.id)).toEqual(["p1", "p2", "p3"]);
  });
  it("busca por texto sem tratar % e _ como curingas", async () => {
    await add("r1", "c1", { storeName: "Loja Centro" });
    await add("r2", "c1", { storeName: "Mercado 100% Fresco" });
    await add("r3", "c1", { seller: "Pedro_Alves", storeName: "Padaria Sul" });
    const search = async (query: string) => (await listDegustationRequests(ctx.d1, { companyId: "c1", status: "PENDING", page: 1, query })).items.map((item) => item.id).sort();
    expect(await search("centro")).toEqual(["r1"]);
    expect(await search("100%")).toEqual(["r2"]);
    expect(await search("%")).toEqual(["r2"]);
    expect(await search("_")).toEqual(["r3"]);
    expect(await search("nada")).toEqual([]);
  });
});
