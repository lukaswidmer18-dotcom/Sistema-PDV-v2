import { describe, expect, it } from "vitest";
import {
  canonicalRecord, canonicalJson, generateDeviceKeyPair, keyIdOf, parsePublicKey, signRecord, verifyRecord, type SignableRecord,
} from "../src/device-signature";

const record = (overrides: Partial<SignableRecord> = {}): SignableRecord => ({
  id: "6f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11", kind: "form-record", visitId: "visita-1", sequence: 3, formatVersion: 2,
  rawAt: "2026-12-20T12:00:00.000Z", correctedAt: "2026-12-20T12:00:02.000Z", payload: { kind: "validity", productId: "p", quantity: 2 }, ...overrides,
});

describe("canonicalJson: a mesma forma para o mesmo conteúdo", () => {
  it("ordena as chaves em qualquer profundidade, então a ordem em que o conteúdo foi montado não muda a assinatura", () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } })).toBe(canonicalJson({ a: { c: null, d: [1, { y: 2, z: 1 }] }, b: 1 }));
  });

  it("mantém a ordem de uma lista, porque ela faz parte do conteúdo", () => {
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });

  it("não deixa dois conteúdos diferentes virarem o mesmo texto", () => {
    expect(canonicalJson({ a: "1" })).not.toBe(canonicalJson({ a: 1 }));
    expect(canonicalJson({ a: null })).not.toBe(canonicalJson({}));
    expect(canonicalJson({ a: "b,c" })).not.toBe(canonicalJson({ a: "b", c: "c" }));
  });

  it("uma chave __proto__ no conteúdo entra no texto assinado, em vez de ser engolida", () => {
    const hostile = JSON.parse('{"a":1,"__proto__":{"admin":true}}') as Record<string, unknown>;
    expect(canonicalJson(hostile)).not.toBe(canonicalJson({ a: 1 }));
    expect(canonicalJson(hostile)).toContain("admin");
  });

  it("descarta o que o JSON descartaria, igual nos dois lados do envio", () => {
    expect(canonicalJson({ a: undefined, b: 1 })).toBe(canonicalJson({ b: 1 }));
  });
});

describe("canonicalRecord: o que a assinatura cobre", () => {
  it("muda quando qualquer campo do registro muda", () => {
    const base = canonicalRecord("chave", record());
    const changes: Partial<SignableRecord>[] = [
      { id: "7f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11" }, { kind: "finish" }, { visitId: "visita-2" }, { sequence: 4 }, { formatVersion: 1 },
      { rawAt: "2026-12-20T12:00:01.000Z" }, { correctedAt: null }, { payload: { kind: "validity", productId: "p", quantity: 3 } },
    ];
    for (const change of changes) expect(canonicalRecord("chave", record(change))).not.toBe(base);
  });

  it("muda com a chave do Aparelho, então a assinatura de um Aparelho não vale para outro", () => {
    expect(canonicalRecord("chave-a", record())).not.toBe(canonicalRecord("chave-b", record()));
  });

  it("não depende da ordem das chaves do conteúdo", () => {
    expect(canonicalRecord("k", record({ payload: { a: 1, b: 2 } }))).toBe(canonicalRecord("k", record({ payload: { b: 2, a: 1 } })));
  });
});

describe("chave do Aparelho e assinatura", () => {
  it("assina e confere um registro com a chave pública, e o identificador da chave é o mesmo dos dois lados", async () => {
    const pair = await generateDeviceKeyPair();
    const keyId = await keyIdOf(pair.publicKey);
    const signature = await signRecord(pair.privateKey, keyId, record());
    const parsed = await parsePublicKey(pair.publicKey);
    expect(parsed).not.toBeNull();
    expect(await keyIdOf(parsed!.jwk)).toBe(keyId);
    expect(await verifyRecord(parsed!.key, keyId, record(), signature)).toBe(true);
  });

  it("a chave privada não sai do Aparelho: não é exportável", async () => {
    const pair = await generateDeviceKeyPair();
    expect(pair.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("jwk", pair.privateKey)).rejects.toThrow();
  });

  it("recusa registro adulterado em qualquer campo", async () => {
    const pair = await generateDeviceKeyPair();
    const keyId = await keyIdOf(pair.publicKey);
    const signature = await signRecord(pair.privateKey, keyId, record());
    const parsed = (await parsePublicKey(pair.publicKey))!;
    expect(await verifyRecord(parsed.key, keyId, record({ payload: { kind: "validity", productId: "p", quantity: 99 } }), signature)).toBe(false);
    expect(await verifyRecord(parsed.key, keyId, record({ visitId: "outra" }), signature)).toBe(false);
    expect(await verifyRecord(parsed.key, keyId, record({ correctedAt: "2026-12-21T12:00:00.000Z" }), signature)).toBe(false);
  });

  it("recusa assinatura de outro Aparelho", async () => {
    const mine = await generateDeviceKeyPair();
    const other = await generateDeviceKeyPair();
    const keyId = await keyIdOf(mine.publicKey);
    const forged = await signRecord(other.privateKey, keyId, record());
    expect(await verifyRecord((await parsePublicKey(mine.publicKey))!.key, keyId, record(), forged)).toBe(false);
  });

  it("recusa assinatura ausente, vazia ou que não é base64 sem lançar erro", async () => {
    const pair = await generateDeviceKeyPair();
    const keyId = await keyIdOf(pair.publicKey);
    const parsed = (await parsePublicKey(pair.publicKey))!;
    for (const bad of [undefined, null, "", "###", "AAAA", 42, {}]) expect(await verifyRecord(parsed.key, keyId, record(), bad)).toBe(false);
  });
});

describe("parsePublicKey: só entra uma chave pública P-256 bem formada", () => {
  it("recusa o que não é chave, chave de outra curva e chave que traz a parte privada", async () => {
    const pair = await generateDeviceKeyPair();
    for (const bad of [null, undefined, "x", 1, {}, { kty: "RSA", n: "a", e: "b" }, { kty: "EC", crv: "P-384", x: "a", y: "b" }, { kty: "EC", crv: "P-256", x: "a" }]) {
      expect(await parsePublicKey(bad)).toBeNull();
    }
    expect(await parsePublicKey({ ...pair.publicKey, d: "segredo" })).toBeNull();
  });

  it("devolve só os campos da chave, descartando o que mais vier no objeto", async () => {
    const pair = await generateDeviceKeyPair();
    const parsed = await parsePublicKey({ ...pair.publicKey, extra: "x", key_ops: ["verify"], ext: true });
    expect(Object.keys(parsed!.jwk).sort()).toEqual(["crv", "kty", "x", "y"]);
  });
});
