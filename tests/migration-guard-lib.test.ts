import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sem tipos
import { FIRST_GUARDED_MIGRATION, checkMigrations, migrationNumber } from "../scripts/migration-guard-lib.mjs";

const file = (name: string, sql: string) => ({ name, sql });

describe("migrationNumber", () => {
  it("lê o número no começo do nome", () => {
    expect(migrationNumber("0048_device_signing_key.sql")).toBe(48);
    expect(migrationNumber("0100_x.sql")).toBe(100);
  });

  it("nome sem número vira erro", () => {
    expect(() => migrationNumber("sem_numero.sql")).toThrow(/número/);
  });
});

describe("checkMigrations", () => {
  it("migration que só adiciona passa", () => {
    const sql = "ALTER TABLE users ADD COLUMN x TEXT;\nCREATE INDEX IF NOT EXISTS i ON users(x);";
    expect(checkMigrations([file("0049_add.sql", sql)])).toEqual([]);
  });

  it.each([
    ["DROP TABLE old;"],
    ["alter table users drop column x;"],
    ["DELETE FROM sessions;"],
    ["ALTER TABLE a RENAME TO b;"],
    ["ALTER TABLE a RENAME COLUMN x TO y;"],
  ])("sem marcador, barra: %s", (sql) => {
    const problems = checkMigrations([file("0049_x.sql", sql)]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("0049_x.sql");
  });

  it("com marcador e motivo, passa", () => {
    const sql = "-- destructive-ok: tabela sem uso desde 20/11, código removido na 0.9\nDROP TABLE old;";
    expect(checkMigrations([file("0049_x.sql", sql)])).toEqual([]);
  });

  it("marcador sem motivo não vale", () => {
    expect(checkMigrations([file("0049_x.sql", "-- destructive-ok:\nDROP TABLE old;")])).toHaveLength(1);
  });

  it("comentário que só cita DROP não dispara", () => {
    const sql = "-- no futuro: DROP TABLE old (contrair, 30 dias depois)\nALTER TABLE users ADD COLUMN x TEXT;";
    expect(checkMigrations([file("0049_x.sql", sql)])).toEqual([]);
  });

  it("migrations anteriores ao guard não são cobradas", () => {
    expect(FIRST_GUARDED_MIGRATION).toBe(49);
    expect(checkMigrations([file("0013_old.sql", "DROP TABLE x;"), file("0048_old.sql", "DELETE FROM y;")])).toEqual([]);
  });

  it("aponta cada arquivo problemático", () => {
    const problems = checkMigrations([file("0049_a.sql", "DROP TABLE a;"), file("0050_b.sql", "SELECT 1;"), file("0051_c.sql", "DELETE FROM c;")]);
    expect(problems).toHaveLength(2);
  });
});
