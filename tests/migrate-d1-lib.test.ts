import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sem tipos
import { listDatabases, parsePendingMigrations, readControlDatabase } from "../scripts/migrate-d1-lib.mjs";

const configText = `
const productionDatabase = {
  id: "d798e3ac-d102-4df7-a8f0-377e144454dd",
  name: "sistema-pdv-v2-control",
};
const stagingDatabase = {
  id: "ab281915-7e45-4328-a5e8-1b7d7eaf3c3f",
  name: "sistema-pdv-v2-staging",
};
`;

const companies = {
  production: [{ binding: "COMPANY_A", id: "e66fd98f-60c3-4801-b00f-cde2b0cb167c", name: "prod-empresa-teste" }],
  staging: [
    { binding: "COMPANY_B", id: "c68ea072-b6ae-40ce-bbf7-cbe9c7a8e0e4", name: "stg-homologacao" },
    { binding: "COMPANY_C", id: "5dead980-88b0-4d14-aa56-b80bbc725f83", name: "stg-sabor-terra" },
  ],
};

describe("readControlDatabase", () => {
  it("lê o banco de controle de cada ambiente em cloudflare.config.ts", () => {
    expect(readControlDatabase(configText, "production")).toEqual({ id: "d798e3ac-d102-4df7-a8f0-377e144454dd", name: "sistema-pdv-v2-control" });
    expect(readControlDatabase(configText, "staging").id).toBe("ab281915-7e45-4328-a5e8-1b7d7eaf3c3f");
  });

  it("falha quando o banco do ambiente não está no arquivo", () => {
    expect(() => readControlDatabase("const outra = 1;", "production")).toThrow(/controle/);
  });

  it("rejeita ambiente desconhecido", () => {
    expect(() => readControlDatabase(configText, "dev")).toThrow(/production|staging/);
  });
});

describe("listDatabases", () => {
  it("põe o banco de controle primeiro e depois as Empresas, na ordem do arquivo", () => {
    const names = listDatabases(configText, companies, "staging").map((db: { name: string }) => db.name);
    expect(names).toEqual(["sistema-pdv-v2-staging", "stg-homologacao", "stg-sabor-terra"]);
  });

  it("produção não mistura bancos da homologação", () => {
    const ids = listDatabases(configText, companies, "production").map((db: { id: string }) => db.id);
    expect(ids).toEqual(["d798e3ac-d102-4df7-a8f0-377e144454dd", "e66fd98f-60c3-4801-b00f-cde2b0cb167c"]);
  });

  it("rejeita id de Empresa que não seja UUID (não vira argumento do CLI)", () => {
    const bad = { staging: [{ binding: "X", id: "--local", name: "x" }] };
    expect(() => listDatabases(configText, bad, "staging")).toThrow(/UUID/);
  });

  it("falha quando o ambiente não tem lista de Empresas", () => {
    expect(() => listDatabases(configText, { production: [] }, "staging")).toThrow(/Empresas/);
  });
});

describe("parsePendingMigrations", () => {
  it("lista vazia significa nada pendente", () => {
    expect(parsePendingMigrations("[]")).toEqual([]);
    expect(parsePendingMigrations("\n[]\n")).toEqual([]);
  });

  it("devolve os nomes pendentes", () => {
    expect(parsePendingMigrations('[{"name":"0049_x.sql"}]')).toEqual(["0049_x.sql"]);
  });

  it("saída que não é JSON de lista vira erro, nunca 'nada pendente'", () => {
    expect(() => parsePendingMigrations("")).toThrow();
    expect(() => parsePendingMigrations("erro qualquer")).toThrow();
    expect(() => parsePendingMigrations('{"error":{"kind":"usage"}}')).toThrow();
  });
});
