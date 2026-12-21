import { describe, expect, it } from "vitest";
import {
  BYTES_PER_MB, QUEUE_BLOCK_BYTES, QUEUE_WARN_BYTES, formatMegabytes, itemSendState, journeyEndPendingNotice, lastSendKey, lastSendLabel,
  countSendable, queueBytes, readLastSend, recordBytes, sendStateInfo, storageLevel, storageNotice, visitSendStatus, writeLastSend,
} from "../src/queue-status";
import { QUEUE_STATES, buildRecord, type QueueRecord } from "../src/offline-queue";
import type { StorageLike } from "../src/promoter-drafts";

const ZONE = "America/Sao_Paulo";
const make = (overrides: Partial<Parameters<typeof buildRecord>[0]> = {}): QueueRecord => buildRecord({
  id: "r1", userId: "u1", visitId: "v1", kind: "form-record", label: "Validade · Leite 1 L", payload: { quantity: 3 }, sequence: 1, order: 1,
  now: new Date("2026-12-21T12:00:00.000Z"), offset: null, ...overrides,
});
const memoryStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: (key) => { data.delete(key); } };
};

describe("tamanho da fila: bytes guardados de fato", () => {
  it("o registro de texto pesa o que o JSON dele pesa em UTF-8, acento incluído", () => {
    const plain = make({ label: "Validade" });
    const accented = make({ label: "Validação" });
    expect(recordBytes(plain)).toBe(new TextEncoder().encode(JSON.stringify(plain)).length);
    // "ç" e "ã" ocupam 2 bytes cada em UTF-8; as duas palavras têm 8 e 9 letras.
    expect(recordBytes(accented)).toBe(recordBytes(plain) + 3);
  });

  it("a foto soma os bytes medidos quando foi guardada, além do registro", () => {
    const photo = make({ kind: "photo", payload: { byteSize: 400_000, sha256: "abc" } });
    const withoutBytes = make({ kind: "photo", payload: { sha256: "abc" } });
    expect(recordBytes(photo)).toBeGreaterThan(400_000);
    expect(recordBytes(photo) - 400_000).toBeLessThan(1_000);
    expect(recordBytes(withoutBytes)).toBeLessThan(1_000);
  });

  it("tamanho da foto inválido não conta (nem negativo, nem texto, nem infinito)", () => {
    for (const byteSize of [-5, "grande", Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(recordBytes(make({ kind: "photo", payload: { byteSize } }))).toBeLessThan(1_000);
    }
  });

  it("byteSize em registro que não é foto não infla a conta", () => {
    expect(recordBytes(make({ kind: "form-record", payload: { byteSize: 9_000_000 } }))).toBeLessThan(1_000);
  });

  it("a fila soma todos os registros; fila vazia pesa zero", () => {
    const a = make({ id: "a" });
    const b = make({ id: "b", kind: "photo", payload: { byteSize: 1_000_000 } });
    expect(queueBytes([a, b])).toBe(recordBytes(a) + recordBytes(b));
    expect(queueBytes([])).toBe(0);
  });
});

describe("limites de 150 e 300 MB", () => {
  it("os limites são os do ticket, em constantes únicas", () => {
    expect(QUEUE_WARN_BYTES).toBe(150 * BYTES_PER_MB);
    expect(QUEUE_BLOCK_BYTES).toBe(300 * BYTES_PER_MB);
  });

  it("abaixo de 150 MB está tudo certo e a mensagem é vazia", () => {
    expect(storageLevel(0)).toBe("ok");
    expect(storageLevel(QUEUE_WARN_BYTES - 1)).toBe("ok");
    expect(storageNotice(QUEUE_WARN_BYTES - 1)).toMatchObject({ level: "ok", message: "" });
  });

  it("de 150 MB até 299,9 MB avisa, sem bloquear", () => {
    expect(storageLevel(QUEUE_WARN_BYTES)).toBe("warn");
    expect(storageLevel(QUEUE_BLOCK_BYTES - 1)).toBe("warn");
    const notice = storageNotice(180 * BYTES_PER_MB);
    expect(notice.level).toBe("warn");
    expect(notice.message).toContain("180,0 MB");
    expect(notice.message).toContain("Conecte-se à internet");
    expect(notice.message).toContain("300 MB");
  });

  it("a partir de 300 MB bloqueia Visita nova e explica o que fazer, dizendo que a Visita em andamento continua", () => {
    expect(storageLevel(QUEUE_BLOCK_BYTES)).toBe("blocked");
    const notice = storageNotice(QUEUE_BLOCK_BYTES + 5 * BYTES_PER_MB);
    expect(notice.level).toBe("blocked");
    expect(notice.message).toContain("305,0 MB");
    expect(notice.message).toContain("Não dá para iniciar nova Visita");
    expect(notice.message).toContain("Visita em andamento");
  });

  it("formatMegabytes usa uma casa e vírgula, e não mostra tamanho negativo", () => {
    expect(formatMegabytes(1_572_864)).toBe("1,5 MB");
    expect(formatMegabytes(0)).toBe("0,0 MB");
    expect(formatMegabytes(-10)).toBe("0,0 MB");
  });
});

describe("estado de cada item na tela Envios", () => {
  it("cada estado da fila tem ícone e texto em português", () => {
    expect(sendStateInfo("saved")).toEqual({ icon: "clock", text: "Salvo no aparelho" });
    expect(sendStateInfo("sending")).toEqual({ icon: "cloud", text: "Enviando" });
    expect(sendStateInfo("confirmed")).toEqual({ icon: "check", text: "Confirmado" });
    expect(sendStateInfo("rejected")).toEqual({ icon: "alert", text: "Recusado pelo servidor" });
    expect(sendStateInfo("problem")).toEqual({ icon: "alert", text: "Com problema, fora da fila" });
  });

  it("nenhum estado da fila fica sem texto", () => {
    for (const state of QUEUE_STATES) expect(sendStateInfo(state).text).not.toBe("");
  });

  it("as marcas do item voltam ao estado; recusado vence problema e problema vence enviando", () => {
    expect(itemSendState({})).toBe("saved");
    expect(itemSendState({ sending: true })).toBe("sending");
    expect(itemSendState({ problem: true, sending: true })).toBe("problem");
    expect(itemSendState({ rejected: true, problem: true })).toBe("rejected");
  });
});

describe("visitSendStatus: quando a Visita aparece como enviada", () => {
  const item = (visitId: string, rejected = false) => ({ visitId, ...(rejected ? { rejected: true } : {}) });

  it("sem nada guardado no aparelho para a Visita, aparece como enviada", () => {
    expect(visitSendStatus([], [], "v1")).toEqual({ sent: true, label: "Enviada" });
  });

  it("pendência de outra Visita não atrapalha esta", () => {
    expect(visitSendStatus([item("v2")], [item("v2")], "v1")).toEqual({ sent: true, label: "Enviada" });
  });

  it("com registros por enviar diz quantos, no singular e no plural", () => {
    expect(visitSendStatus([item("v1")], [], "v1")).toEqual({ sent: false, label: "1 item a enviar" });
    expect(visitSendStatus([item("v1"), item("v1"), item("v2")], [], "v1")).toEqual({ sent: false, label: "2 itens a enviar" });
  });

  it("foto atrasada vira \"N fotos a chegar\", mesmo com os registros já confirmados", () => {
    expect(visitSendStatus([], [item("v1")], "v1")).toEqual({ sent: false, label: "1 foto a chegar" });
    expect(visitSendStatus([], [item("v1"), item("v1")], "v1")).toEqual({ sent: false, label: "2 fotos a chegar" });
  });

  it("itens e fotos juntos aparecem na mesma frase", () => {
    expect(visitSendStatus([item("v1"), item("v1")], [item("v1")], "v1").label).toBe("2 itens a enviar · 1 foto a chegar");
  });

  it("item ou foto \"com problema\" também está parado: não conta como \"a enviar\" nem deixa a Visita \"enviada\"", () => {
    const stuck = { visitId: "v1", problem: true };
    expect(visitSendStatus([stuck], [], "v1")).toEqual({ sent: false, label: "1 com problema (veja em Envios)" });
    expect(visitSendStatus([item("v1")], [stuck, stuck], "v1").label).toBe("1 item a enviar · 2 com problema (veja em Envios)");
  });

  it("o que o servidor recusou não é \"a enviar\", mas também não deixa a Visita \"enviada\"", () => {
    expect(visitSendStatus([item("v1", true)], [], "v1")).toEqual({ sent: false, label: "1 recusado (veja em Envios)" });
    expect(visitSendStatus([item("v1"), item("v1", true)], [item("v1", true)], "v1").label).toBe("1 item a enviar · 2 recusados (veja em Envios)");
  });
});

describe("countSendable: o que o envio ainda vai mandar", () => {
  it("conta salvos e em envio; recusado, com problema e confirmado ficam de fora", () => {
    const records = (["saved", "sending", "rejected", "problem", "confirmed"] as const).map((state, index) => make({ id: `r${index}`, state }));
    expect(countSendable(records)).toBe(2);
    expect(countSendable([])).toBe(0);
  });
});

describe("lastSendLabel: o último envio às hh:mm", () => {
  const now = new Date("2026-12-21T18:00:00.000Z");

  it("no mesmo dia mostra só a hora, no fuso da Região", () => {
    // 14:07 UTC = 11:07 em São Paulo
    expect(lastSendLabel("2026-12-21T14:07:00.000Z", now, ZONE)).toBe("Último envio às 11:07");
  });

  it("de outro dia mostra a data junto", () => {
    expect(lastSendLabel("2026-12-19T22:30:00.000Z", now, ZONE)).toBe("Último envio em 19/12 às 19:30");
  });

  it("a virada de dia segue o fuso da Região, não o UTC", () => {
    // 01:30 UTC de 22/12 ainda é 21/12 em São Paulo; agora é 21/12 em São Paulo
    expect(lastSendLabel("2026-12-22T01:30:00.000Z", now, ZONE)).toBe("Último envio às 22:30");
  });

  it("sem envio ou com instante ilegível devolve vazio", () => {
    expect(lastSendLabel(null, now, ZONE)).toBe("");
    expect(lastSendLabel("ontem", now, ZONE)).toBe("");
  });
});

describe("journeyEndPendingNotice: encerrar a Jornada com pendência", () => {
  it("sem pendência não diz nada", () => {
    expect(journeyEndPendingNotice(0)).toBe("");
    expect(journeyEndPendingNotice(-2)).toBe("");
  });

  it("com pendência diz quantos itens e pede para abrir com internet, sem exigir fila vazia", () => {
    expect(journeyEndPendingNotice(1)).toBe("Ainda há 1 item a enviar. Abra o app com internet para ele chegar ao servidor.");
    expect(journeyEndPendingNotice(4)).toBe("Ainda há 4 itens a enviar. Abra o app com internet para eles chegarem ao servidor.");
  });
});

describe("último envio guardado por usuário", () => {
  it("grava e lê de volta; cada usuário tem o seu", () => {
    const storage = memoryStorage();
    const at = new Date("2026-12-21T14:07:00.000Z");
    expect(writeLastSend(storage, "u1", at)).toBe("2026-12-21T14:07:00.000Z");
    expect(readLastSend(storage, "u1")).toBe("2026-12-21T14:07:00.000Z");
    expect(readLastSend(storage, "u2")).toBeNull();
    expect(lastSendKey("u1")).not.toBe(lastSendKey("u2"));
  });

  it("valor guardado que não é data é ignorado", () => {
    const storage = memoryStorage();
    storage.setItem(lastSendKey("u1"), "lixo");
    expect(readLastSend(storage, "u1")).toBeNull();
  });

  it("armazenamento que falha não derruba a tela", () => {
    const broken: StorageLike = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("cheio"); }, removeItem: () => undefined };
    expect(readLastSend(broken, "u1")).toBeNull();
    expect(() => writeLastSend(broken, "u1", new Date())).not.toThrow();
  });
});
