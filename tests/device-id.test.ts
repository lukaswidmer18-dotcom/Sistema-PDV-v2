import { describe, expect, it } from "vitest";
import { INSTALL_ID_KEY, getInstallId } from "../src/device-id";
import { createMemoryStorage } from "../src/promoter-drafts";

describe("identificador da instalação", () => {
  it("gera um UUID na primeira vez e devolve o mesmo nas seguintes", () => {
    const storage = createMemoryStorage();
    const first = getInstallId(storage);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(storage.getItem(INSTALL_ID_KEY)).toBe(first);
    expect(getInstallId(storage)).toBe(first);
  });
  it("outro armazenamento (reinstalação, outro navegador) gera outro identificador", () => {
    expect(getInstallId(createMemoryStorage())).not.toBe(getInstallId(createMemoryStorage()));
  });
  it("troca um valor corrompido por um UUID novo", () => {
    const storage = createMemoryStorage();
    storage.setItem(INSTALL_ID_KEY, "lixo");
    expect(getInstallId(storage)).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("devolve null se o armazenamento falha ou o gerador não produz UUID", () => {
    const broken = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => undefined, removeItem: () => undefined };
    expect(getInstallId(broken)).toBeNull();
    expect(getInstallId(createMemoryStorage(), () => "nao-uuid")).toBeNull();
  });
});
