import { describe, expect, it } from "vitest";
import { decideDeviceLogin, describeDevice, formatSyncDeadline, hashInstallId, isDeviceBoundRole, isSyncOnlyRoute, parseInstallId, syncOnlyVerdict, type DeviceLoginInput } from "../src/device-binding";

const NOW = "2026-12-12 12:00:00";
const base: DeviceLoginInput = { role: "promotor", installHash: "aaa", own: null, hashHeldByOtherUser: false, retired: null, passwordChangePending: false, now: NOW };

describe("identificador da instalação", () => {
  it("aceita só UUID e normaliza para minúsculas", () => {
    expect(parseInstallId("3F2504E0-4F89-41D3-9A0C-0305E82C3301")).toBe("3f2504e0-4f89-41d3-9a0c-0305e82c3301");
    for (const bad of ["", "abc", 42, null, undefined, "3f2504e0-4f89-41d3-9a0c-0305e82c330", "x".repeat(200), { a: 1 }]) expect(parseInstallId(bad)).toBeNull();
  });
  it("guarda SHA-256 hexadecimal, nunca o UUID", async () => {
    const hash = await hashInstallId("3f2504e0-4f89-41d3-9a0c-0305e82c3301");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("3f2504e0");
    expect(await hashInstallId("3f2504e0-4f89-41d3-9a0c-0305e82c3301")).toBe(hash);
  });
  it("rotula o Aparelho de forma grosseira, sem modelo nem versão", () => {
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36")).toBe("Android · Chrome");
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1")).toBe("iPhone · Safari");
    expect(describeDevice("")).toBe("Aparelho não identificado");
    expect(describeDevice(null)).toBe("Aparelho não identificado");
  });
});

describe("decisão no login", () => {
  it("só Promotor é vinculado; os demais perfis entram sem identificador", () => {
    for (const role of ["admin", "admin_terceiro", "supervisor", "diretoria"]) {
      expect(isDeviceBoundRole(role)).toBe(false);
      expect(decideDeviceLogin({ ...base, role, installHash: null })).toEqual({ kind: "allow", bind: false });
    }
    expect(isDeviceBoundRole("promotor_terceiro")).toBe(true);
  });
  it("Promotor sem identificador é recusado", () => {
    expect(decideDeviceLogin({ ...base, installHash: null })).toEqual({ kind: "id_required" });
  });
  it("primeiro login vincula; com senha provisória só adia o vínculo", () => {
    expect(decideDeviceLogin(base)).toEqual({ kind: "allow", bind: true });
    expect(decideDeviceLogin({ ...base, passwordChangePending: true })).toEqual({ kind: "allow", bind: false });
  });
  it("o mesmo Aparelho entra sem vincular de novo", () => {
    expect(decideDeviceLogin({ ...base, own: { hash: "aaa" } })).toEqual({ kind: "allow", bind: false });
  });
  it("outro Aparelho é bloqueado enquanto houver vínculo", () => {
    expect(decideDeviceLogin({ ...base, own: { hash: "bbb" } })).toEqual({ kind: "blocked", reason: "other_device" });
  });
  it("Aparelho ativo de outro usuário exige Liberação", () => {
    expect(decideDeviceLogin({ ...base, hashHeldByOtherUser: true })).toEqual({ kind: "blocked", reason: "device_in_use" });
  });
  it("Aparelho substituído entra só para enviar pendências dentro do prazo, e é bloqueado depois", () => {
    expect(decideDeviceLogin({ ...base, own: { hash: "bbb" }, retired: { syncUntil: "2026-12-15 00:00:00" } })).toEqual({ kind: "sync_only", until: "2026-12-15 00:00:00" });
    expect(decideDeviceLogin({ ...base, own: { hash: "bbb" }, retired: { syncUntil: "2026-12-12 12:00:00" } })).toEqual({ kind: "blocked", reason: "retired" });
    expect(decideDeviceLogin({ ...base, retired: { syncUntil: null } })).toEqual({ kind: "blocked", reason: "retired" });
  });
  it("Aparelho desvinculado não revincula sozinho", () => {
    expect(decideDeviceLogin({ ...base, retired: { syncUntil: "2020-01-01 00:00:00" } })).toEqual({ kind: "blocked", reason: "retired" });
  });
});

describe("sessão de Aparelho substituído", () => {
  it("lista só o envio de registros de Visitas existentes", () => {
    for (const [method, path] of [["GET", "/api/me"], ["POST", "/api/visits/v1/form-records"], ["POST", "/api/visits/v1/photos"], ["POST", "/api/visits/v1/photo-records"], ["PUT", "/api/visits/v1/photos/c1/bytes"], ["DELETE", "/api/visits/v1/photo-records/c1"], ["POST", "/api/visits/v1/checklist-answers"], ["DELETE", "/api/visits/v1/form-records/r1"], ["POST", "/api/queue/batch"], ["PATCH", "/api/visits/v1/finish"], ["PATCH", "/api/visits/v1/incomplete"], ["PATCH", "/api/visits/v1/finish/"]]) expect(isSyncOnlyRoute(method, path), `${method} ${path}`).toBe(true);
    for (const [method, path] of [["POST", "/api/visits"], ["GET", "/api/field/package"], ["POST", "/api/journeys"], ["POST", "/api/journeys/location"], ["DELETE", "/api/visits/v1/photos/f1"], ["GET", "/api/visits/v1/photos/c1/bytes"], ["POST", "/api/visits/v1/photos/c1/bytes"], ["PUT", "/api/visits/v1/photos"], ["GET", "/api/queue/refusals"], ["GET", "/api/visits/v1/photos"], ["POST", "/api/users"], ["GET", "/api/visits/v1/finish"]]) expect(isSyncOnlyRoute(method, path), `${method} ${path}`).toBe(false);
  });
  it("sessão comum passa; restrita expira no prazo", () => {
    expect(syncOnlyVerdict(null, "POST", "/api/visits", NOW)).toEqual({ kind: "free" });
    expect(syncOnlyVerdict("2026-12-15 00:00:00", "POST", "/api/visits/v1/photos", NOW)).toEqual({ kind: "allowed" });
    expect(syncOnlyVerdict("2026-12-15 00:00:00", "POST", "/api/visits", NOW)).toEqual({ kind: "forbidden", until: "2026-12-15 00:00:00" });
    expect(syncOnlyVerdict("2026-12-12 12:00:00", "POST", "/api/visits/v1/photos", NOW)).toEqual({ kind: "expired" });
  });
  it("formata o prazo em português", () => { expect(formatSyncDeadline("2026-12-19 10:30:00")).toBe("19/12/2026"); });
});
