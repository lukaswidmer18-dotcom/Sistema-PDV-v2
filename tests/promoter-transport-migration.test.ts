import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

/** Migration 0055 (spec agentes-planejador-de-rotas, ficha 09): o meio "não se aplica" entra na tabela criada pela 0054, sem perder o que já foi cadastrado. */
const migrations = new URL("../db/migrations/", import.meta.url);
const files = readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort();
const upTo = (last: string) => files.filter((file) => file <= last);
const apply = (db: DatabaseSync, names: string[]) => { for (const name of names) db.exec(readFileSync(new URL(name, migrations), "utf8")); };

function databaseAt0054(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  apply(db, upTo("0054_promoter_transport.sql"));
  db.exec("INSERT INTO companies(id,name) VALUES ('c1','Empresa')");
  for (const id of ["u1", "u2", "u3", "u4"]) {
    db.prepare("INSERT INTO users(id,company_id,username,password_hash,role,active) VALUES (?,?,?,?,?,1)").run(id, "c1", id, "x", "promotor");
  }
  const insert = db.prepare("INSERT INTO promoter_transport(company_id,user_id,mode,fuel_type,km_per_liter_tenths,fuel_price_cents,fare_cents,updated_by,updated_at) VALUES ('c1',?,?,?,?,?,?,'u1','2026-12-20 10:00:00')");
  insert.run("u1", "carro", "gasolina", 115, 619, null);
  insert.run("u2", "moto", "etanol", 300, 449, null);
  insert.run("u3", "a_pe", null, null, null, null);
  insert.run("u4", "transporte_publico", null, null, null, 550);
  return db;
}

describe("migration 0055: transporte \"não se aplica\"", () => {
  const next = files.find((file) => file.startsWith("0055_"));

  it("existe, depois da 0054", () => {
    expect(next).toBeDefined();
  });

  it("guarda tudo o que já estava cadastrado, linha por linha", () => {
    const db = databaseAt0054();
    const before = db.prepare("SELECT * FROM promoter_transport ORDER BY user_id").all();
    apply(db, [next as string]);
    expect(db.prepare("SELECT * FROM promoter_transport ORDER BY user_id").all()).toEqual(before);
    expect(before).toHaveLength(4);
  });

  it("antes da migration o banco recusa o meio novo; depois aceita, só com o modo", () => {
    const db = databaseAt0054();
    const insert = (fuel: string | null = null, fare: number | null = null) =>
      db.prepare("INSERT INTO promoter_transport(company_id,user_id,mode,fuel_type,fare_cents) VALUES ('c1','u9','nao_se_aplica',?,?)").run(fuel, fare);
    db.prepare("INSERT INTO users(id,company_id,username,password_hash,role,active) VALUES ('u9','c1','u9','x','promotor',1)").run();
    expect(() => insert()).toThrow();
    apply(db, [next as string]);
    expect(() => insert()).not.toThrow();
    db.prepare("DELETE FROM promoter_transport WHERE user_id='u9'").run();
    expect(() => insert("gasolina")).toThrow();
    expect(() => insert(null, 550)).toThrow();
  });

  it("mantém as regras dos outros meios, a chave estrangeira com CASCADE e a chave primária", () => {
    const db = databaseAt0054();
    apply(db, [next as string]);
    const insert = (mode: string, fuel: string | null, km: number | null, price: number | null, fare: number | null, user = "u9") =>
      db.prepare("INSERT INTO promoter_transport(company_id,user_id,mode,fuel_type,km_per_liter_tenths,fuel_price_cents,fare_cents) VALUES ('c1',?,?,?,?,?,?)").run(user, mode, fuel, km, price, fare);
    expect(() => insert("a_pe", null, null, null, 550)).toThrow();
    expect(() => insert("carro", "gasolina", null, 619, null)).toThrow();
    expect(() => insert("transporte_publico", null, null, null, null)).toThrow();
    expect(() => insert("bicicleta", null, null, null, null)).toThrow();
    expect(() => insert("a_pe", null, null, null, null, "sem-usuario")).toThrow(/FOREIGN KEY/i);
    expect(() => insert("a_pe", null, null, null, null, "u1")).toThrow(/UNIQUE|PRIMARY/i);
    db.prepare("DELETE FROM users WHERE id='u1'").run();
    expect(db.prepare("SELECT COUNT(*) AS n FROM promoter_transport WHERE user_id='u1'").get()).toEqual({ n: 0 });
  });

  it("o código antigo, que só conhece quatro meios, ainda lê as linhas antigas e ignora a nova", () => {
    const db = databaseAt0054();
    apply(db, [next as string]);
    db.prepare("INSERT INTO users(id,company_id,username,password_hash,role,active) VALUES ('u9','c1','u9','x','promotor',1)").run();
    db.prepare("INSERT INTO promoter_transport(company_id,user_id,mode) VALUES ('c1','u9','nao_se_aplica')").run();
    expect(db.prepare("SELECT user_id,mode FROM promoter_transport WHERE mode IN ('carro','moto','a_pe','transporte_publico') ORDER BY user_id").all()).toHaveLength(4);
  });
});
