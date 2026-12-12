import { describe, expect, it } from "vitest";
import {
  batchWithSequenceRetry, classifyFormRecordInsertError, findFormRecordById, parseClientId, removeFormRecord,
} from "../src/form-record-storage";
import { createTestDatabase } from "./d1-sqlite";

const CLIENT_ID = "6f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11";

function seed() {
  const { sqlite, d1 } = createTestDatabase();
  sqlite.exec(`
    INSERT INTO companies(id,name) VALUES ('c','Empresa de teste'),('outra','Outra empresa');
    INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r','c','Campinas','America/Sao_Paulo');
    INSERT INTO users(id,company_id,username,role,region_id) VALUES ('u','c','Promotor Teste','promotor','r'),('u2','c','Outro Promotor','promotor','r');
    INSERT INTO pdvs(id,company_id,name,clifor,address,neighborhood,city,state,channel,network,region_id)
      VALUES ('p','c','Loja Teste','123','Rua A','Centro','Campinas','SP','Loja','Rede','r');
    INSERT INTO products(id,company_id,name,brand,sku) VALUES ('pr','c','Produto Teste','Marca','SKU'),('pr2','c','Produto Dois','Marca','SKU2');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('pr','p'),('pr2','p');
    INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,no_products_found,local_date,time_zone)
      VALUES ('v','c','u','p','IN_PROGRESS','2026-12-11 12:00:00',0,'2026-12-11','America/Sao_Paulo');
    INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
      VALUES ('e1','c','v',1,'validity_recorded','2026-12-11T12:00:00Z',1,'{}'),('e2','c','v',2,'stockout_recorded','2026-12-11T12:01:00Z',1,'{}');
    INSERT INTO visit_validities(id,company_id,visit_id,event_id,product_id,pdv_id,expiration_date,quantity) VALUES ('${CLIENT_ID}','c','v','e1','pr','p','2027-01-10',3);
    INSERT INTO visit_form_extra_answers(id,company_id,visit_id,event_id,form_kind,field_key,label_snapshot,answer_type,answer_json)
      VALUES ('x','c','v','e1','validity','extra_lote','Lote','text','"A1"');
    INSERT INTO visit_stockouts(id,company_id,visit_id,event_id,product_id,pdv_id,observation) VALUES ('s1','c','v','e2','pr2','p','acabou');
  `);
  return { sqlite, d1 };
}
const count = (sqlite: ReturnType<typeof seed>["sqlite"], sql: string) => (sqlite.prepare(sql).get() as { n: number }).n;

describe("removeFormRecord", () => {
  it("remove o registro e as respostas extras e deixa o rastro record_removed", async () => {
    const { sqlite, d1 } = seed();
    const result = await removeFormRecord(d1, { companyId: "c", promoterId: "u", visitId: "v", recordId: CLIENT_ID });
    expect(result).toMatchObject({ status: "removed", kind: "validity" });
    expect(count(sqlite, "SELECT COUNT(*) AS n FROM visit_validities")).toBe(0);
    expect(count(sqlite, "SELECT COUNT(*) AS n FROM visit_form_extra_answers")).toBe(0);
    const removal = sqlite.prepare("SELECT sequence_number,payload_json,state FROM visit_events WHERE event_type='record_removed'").get() as { sequence_number: number; payload_json: string; state: string };
    expect(removal.sequence_number).toBe(3);
    expect(removal.state).toBe("ACCEPTED");
    expect(JSON.parse(removal.payload_json)).toEqual({ recordId: CLIENT_ID, eventId: "e1", kind: "validity", productId: "pr" });
    expect(count(sqlite, "SELECT COUNT(*) AS n FROM visit_events WHERE id='e1'")).toBe(1); // o log original é de acréscimo
    sqlite.close();
  });

  it("remove também registros de ruptura", async () => {
    const { sqlite, d1 } = seed();
    expect(await removeFormRecord(d1, { companyId: "c", promoterId: "u", visitId: "v", recordId: "s1" })).toMatchObject({ status: "removed", kind: "stockout" });
    expect(count(sqlite, "SELECT COUNT(*) AS n FROM visit_stockouts")).toBe(0);
    expect(count(sqlite, "SELECT COUNT(*) AS n FROM visit_validities")).toBe(1);
    sqlite.close();
  });

  it("só o Promotor dono, em Visita em andamento e da mesma Empresa, remove", async () => {
    const { sqlite, d1 } = seed();
    expect(await removeFormRecord(d1, { companyId: "c", promoterId: "u2", visitId: "v", recordId: CLIENT_ID })).toEqual({ status: "visit_not_found" });
    expect(await removeFormRecord(d1, { companyId: "outra", promoterId: "u", visitId: "v", recordId: CLIENT_ID })).toEqual({ status: "visit_not_found" });
    sqlite.exec("UPDATE visits SET status='INCOMPLETE',incomplete_reason='x',completed_at='2026-12-11 13:00:00' WHERE id='v'");
    expect(await removeFormRecord(d1, { companyId: "c", promoterId: "u", visitId: "v", recordId: CLIENT_ID })).toEqual({ status: "visit_not_found" });
    expect(count(sqlite, "SELECT COUNT(*) AS n FROM visit_validities")).toBe(1);
    sqlite.close();
  });

  it("responde 'registro não encontrado' para id inexistente ou de outra Visita", async () => {
    const { sqlite, d1 } = seed();
    expect(await removeFormRecord(d1, { companyId: "c", promoterId: "u", visitId: "v", recordId: "nao-existe" })).toEqual({ status: "record_not_found" });
    expect(count(sqlite, "SELECT COUNT(*) AS n FROM visit_events WHERE event_type='record_removed'")).toBe(0);
    sqlite.close();
  });
});

describe("colisões UNIQUE ao salvar", () => {
  it("distingue produto já registrado, envio simultâneo e identificador repetido nas mensagens reais do SQLite", () => {
    const { sqlite } = seed();
    const failure = (sql: string) => { try { sqlite.exec(sql); } catch (cause) { return classifyFormRecordInsertError(cause); } throw new Error("deveria falhar"); };
    expect(failure(`INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json) VALUES ('e9','c','v',1,'validity_recorded','2026-12-11T12:00:00Z',1,'{}')`)).toBe("concurrent_submit");
    sqlite.exec(`INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json) VALUES ('e3','c','v',3,'stockout_recorded','2026-12-11T12:02:00Z',1,'{}')`);
    expect(failure(`INSERT INTO visit_stockouts(id,company_id,visit_id,event_id,product_id,pdv_id,observation) VALUES ('s2','c','v','e3','pr2','p','de novo')`)).toBe("product_already_recorded");
    sqlite.exec(`INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json) VALUES ('e4','c','v',4,'validity_recorded','2026-12-11T12:03:00Z',1,'{}')`);
    expect(failure(`INSERT INTO visit_validities(id,company_id,visit_id,event_id,product_id,pdv_id,expiration_date,quantity) VALUES ('${CLIENT_ID}','c','v','e4','pr','p','2027-02-01',1)`)).toBe("duplicate_client_id");
    sqlite.close();
  });

  it("classifica erros que não são UNIQUE como desconhecidos", () => {
    expect(classifyFormRecordInsertError(new Error("D1_ERROR: network down"))).toBe("unknown");
    expect(classifyFormRecordInsertError(new Error("UNIQUE constraint failed: users.email"))).toBe("unknown");
  });

  it("refaz o envio quando dois chegam juntos, até 3 tentativas", async () => {
    let calls = 0;
    const db = { batch: async () => { calls += 1; if (calls < 3) throw new Error("UNIQUE constraint failed: visit_events.visit_id, visit_events.sequence_number"); return []; } } as unknown as D1Database;
    await batchWithSequenceRetry(db, () => []);
    expect(calls).toBe(3);
    calls = -10;
    await expect(batchWithSequenceRetry(db, () => [])).rejects.toThrow(/sequence_number/);
    expect(calls).toBe(-7);
  });

  it("não repete quando o erro é outro", async () => {
    let calls = 0;
    const db = { batch: async () => { calls += 1; throw new Error("UNIQUE constraint failed: visit_stockouts.visit_id, visit_stockouts.product_id"); } } as unknown as D1Database;
    await expect(batchWithSequenceRetry(db, () => [])).rejects.toThrow();
    expect(calls).toBe(1);
  });
});

describe("idempotência por identificador do envio", () => {
  it("valida o UUID e encontra o registro já salvo da mesma Visita", async () => {
    expect(parseClientId(undefined)).toBeUndefined();
    expect(parseClientId("")).toBeUndefined();
    expect(parseClientId("não-é-uuid")).toBeNull();
    expect(parseClientId(42)).toBeNull();
    expect(parseClientId(CLIENT_ID.toUpperCase())).toBe(CLIENT_ID);
    const { sqlite, d1 } = seed();
    expect(await findFormRecordById(d1, "c", "v", "validity", CLIENT_ID)).toEqual({ id: CLIENT_ID, eventId: "e1" });
    expect(await findFormRecordById(d1, "c", "outra-visita", "validity", CLIENT_ID)).toBeNull();
    expect(await findFormRecordById(d1, "c", "v", "price", CLIENT_ID)).toBeNull();
    sqlite.close();
  });
});
