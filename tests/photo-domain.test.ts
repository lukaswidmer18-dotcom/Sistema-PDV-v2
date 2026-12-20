import { describe, expect, it } from "vitest";
import {
  PHOTO_COMPANY_CAP_BYTES, PHOTO_MAX_BYTES, PHOTO_MIN_BYTES, evaluatePhotoRules, fitWithin, inspectJpeg, parsePhotoFields, parsePhotoRecordFields, photoStorageLevel, validatePhotoBytes,
  type PhotoRuleContext,
} from "../src/photo-domain";
import { makeJpeg } from "./photo-fixture";

const uuid = "3f1b7c0e-5d2a-4c8b-9e61-0a1b2c3d4e5f";
const baseRules: PhotoRuleContext = { kind: "checklist", hasChecklist: true, item: { active: true, maxPhotos: 2, acceptsPhotos: true }, facadeCount: 1, itemPhotoCount: 0, usedBytes: 0, incomingBytes: 1000, capBytes: 10_000 };

describe("inspectJpeg", () => {
  it("aceita JPEG com marcador de fim, mesmo com zeros de preenchimento", () => {
    expect(inspectJpeg(makeJpeg(2000))).toBe("ok");
    const padded = new Uint8Array(2004); padded.set(makeJpeg(2000)); expect(inspectJpeg(padded)).toBe("ok");
  });
  it("recusa PNG, texto, arquivo vazio, pequeno demais e cortado", () => {
    expect(inspectJpeg(new Uint8Array())).toBe("not_jpeg");
    expect(inspectJpeg(new TextEncoder().encode("%PDF-1.7".repeat(300)))).toBe("not_jpeg");
    expect(inspectJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBe("too_small");
    expect(inspectJpeg(makeJpeg(3000).slice(0, 2000))).toBe("truncated");
  });
});

describe("validatePhotoBytes", () => {
  it("aceita até o limite e recusa 1 byte acima com a mensagem em MB", () => {
    expect(validatePhotoBytes(makeJpeg(PHOTO_MAX_BYTES))).toBeNull();
    expect(validatePhotoBytes(makeJpeg(PHOTO_MAX_BYTES + 1))).toMatchObject({ status: 413, code: "too_large" });
  });
});

describe("parsePhotoFields", () => {
  it("exige tipo, clientId UUID e item só para foto de checklist", () => {
    expect(parsePhotoFields({ kind: "facade", checklistItemId: null, clientId: uuid, capturedAt: null, sha256: null })).toMatchObject({ ok: true });
    expect(parsePhotoFields({ kind: "galeria", checklistItemId: null, clientId: uuid, capturedAt: null, sha256: null })).toMatchObject({ ok: false });
    expect(parsePhotoFields({ kind: "facade", checklistItemId: null, clientId: "123", capturedAt: null, sha256: null })).toMatchObject({ ok: false });
    expect(parsePhotoFields({ kind: "checklist", checklistItemId: "", clientId: uuid, capturedAt: null, sha256: null })).toMatchObject({ ok: false });
    expect(parsePhotoFields({ kind: "facade", checklistItemId: "item", clientId: uuid, capturedAt: null, sha256: null })).toMatchObject({ ok: false });
    expect(parsePhotoFields({ kind: "facade", checklistItemId: null, clientId: uuid, capturedAt: "ontem", sha256: null })).toMatchObject({ ok: false });
    expect(parsePhotoFields({ kind: "facade", checklistItemId: null, clientId: uuid, capturedAt: null, sha256: "abc" })).toMatchObject({ ok: false });
  });
  it("normaliza horário e checksum", () => {
    const result = parsePhotoFields({ kind: "checklist", checklistItemId: " item-1 ", clientId: uuid, capturedAt: "2026-12-12T10:00:00-03:00", sha256: "A".repeat(64) });
    expect(result).toEqual({ ok: true, value: { kind: "checklist", checklistItemId: "item-1", clientId: uuid, capturedAtClient: "2026-12-12T13:00:00.000Z", declaredSha256: "a".repeat(64) } });
  });
});

describe("parsePhotoRecordFields (registro da foto, antes dos bytes)", () => {
  const sha = "a".repeat(64);
  const valid = { kind: "checklist", checklistItemId: " item-1 ", clientId: uuid, capturedAt: "2026-12-20T12:00:00Z", sha256: sha.toUpperCase(), byteSize: 4096 };

  it("aceita os campos do envio completo mais o hash e o tamanho dos bytes", () => {
    expect(parsePhotoRecordFields(valid)).toEqual({
      ok: true, value: { kind: "checklist", checklistItemId: "item-1", clientId: uuid, capturedAtClient: "2026-12-20T12:00:00.000Z", declaredSha256: sha, byteSize: 4096 },
    });
    expect(parsePhotoRecordFields({ ...valid, kind: "facade", checklistItemId: null, capturedAt: undefined })).toMatchObject({ ok: true, value: { capturedAtClient: null } });
  });

  it("herda as recusas do envio completo (tipo, identificador, item, horário)", () => {
    for (const patch of [{ kind: "x" }, { clientId: "nao-uuid" }, { checklistItemId: null }, { capturedAt: "ontem" }]) {
      expect(parsePhotoRecordFields({ ...valid, ...patch }), JSON.stringify(patch)).toMatchObject({ ok: false, rejection: { status: 400, code: "invalid_request" } });
    }
  });

  it("exige o hash e o tamanho, porque os bytes só serão aceitos se baterem com os dois", () => {
    expect(parsePhotoRecordFields({ ...valid, sha256: undefined })).toMatchObject({ ok: false, rejection: { status: 400, code: "invalid_request" } });
    expect(parsePhotoRecordFields({ ...valid, sha256: "" })).toMatchObject({ ok: false, rejection: { status: 400 } });
    for (const byteSize of [undefined, "4096", 4096.5, Number.NaN, null]) {
      expect(parsePhotoRecordFields({ ...valid, byteSize }), String(byteSize)).toMatchObject({ ok: false, rejection: { status: 400, code: "invalid_request" } });
    }
  });

  it("recusa o tamanho fora da faixa, no limite exato e um byte além", () => {
    expect(parsePhotoRecordFields({ ...valid, byteSize: PHOTO_MIN_BYTES })).toMatchObject({ ok: true });
    expect(parsePhotoRecordFields({ ...valid, byteSize: PHOTO_MAX_BYTES })).toMatchObject({ ok: true });
    expect(parsePhotoRecordFields({ ...valid, byteSize: PHOTO_MIN_BYTES - 1 })).toMatchObject({ ok: false, rejection: { status: 422, code: "too_small" } });
    const huge = parsePhotoRecordFields({ ...valid, byteSize: PHOTO_MAX_BYTES + 1 });
    expect(huge).toMatchObject({ ok: false, rejection: { status: 413, code: "too_large" } });
    if (!huge.ok) expect(huge.rejection.message).toContain("1,4 MB");
  });
});

describe("evaluatePhotoRules", () => {
  it("libera foto de item dentro das regras", () => {
    expect(evaluatePhotoRules(baseRules)).toBeNull();
  });
  it("fachada primeiro, uma só fachada, item existente e ativo, máximo por item", () => {
    expect(evaluatePhotoRules({ ...baseRules, facadeCount: 0 })).toMatchObject({ code: "facade_required", status: 409 });
    expect(evaluatePhotoRules({ ...baseRules, kind: "facade", facadeCount: 1 })).toMatchObject({ code: "max_photos" });
    expect(evaluatePhotoRules({ ...baseRules, kind: "facade", facadeCount: 0 })).toBeNull();
    expect(evaluatePhotoRules({ ...baseRules, item: null })).toMatchObject({ code: "item_not_found" });
    expect(evaluatePhotoRules({ ...baseRules, item: { active: false, maxPhotos: 2, acceptsPhotos: true } })).toMatchObject({ code: "item_inactive" });
    expect(evaluatePhotoRules({ ...baseRules, itemPhotoCount: 2 })).toMatchObject({ code: "max_photos", message: "Este item aceita no máximo 2 fotos." });
    expect(evaluatePhotoRules({ ...baseRules, item: { active: true, maxPhotos: 1, acceptsPhotos: true }, itemPhotoCount: 1 })?.message).toBe("Este item aceita no máximo 1 foto.");
    expect(evaluatePhotoRules({ ...baseRules, hasChecklist: false })).toMatchObject({ code: "no_checklist" });
  });
  it("recusa com 507 e mensagem em português ao passar do teto, sem truncar", () => {
    expect(evaluatePhotoRules({ ...baseRules, usedBytes: 9_000, incomingBytes: 1_000 })).toBeNull();
    const refused = evaluatePhotoRules({ ...baseRules, usedBytes: 9_001, incomingBytes: 1_000 });
    expect(refused).toMatchObject({ status: 507, code: "storage_full" });
    expect(refused?.message).toContain("cheio");
  });
});

describe("armazenamento e dimensões", () => {
  it("classifica o uso da Empresa", () => {
    expect(photoStorageLevel({ usedBytes: 0, photoCount: 0, capBytes: PHOTO_COMPANY_CAP_BYTES })).toBe("ok");
    expect(photoStorageLevel({ usedBytes: PHOTO_COMPANY_CAP_BYTES * 0.8, photoCount: 1, capBytes: PHOTO_COMPANY_CAP_BYTES })).toBe("warning");
    expect(photoStorageLevel({ usedBytes: PHOTO_COMPANY_CAP_BYTES, photoCount: 1, capBytes: PHOTO_COMPANY_CAP_BYTES })).toBe("full");
  });
  it("reduz só o lado maior, sem ampliar nem deformar", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(0, 10)).toEqual({ width: 1, height: 1 });
  });
});
