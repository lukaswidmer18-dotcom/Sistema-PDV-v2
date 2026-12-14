import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, decryptSecret, encryptSecret, generateRecoveryCodes, generateTotpSecret, hashRecoveryCode, importCipherKey, matchTotpStep, normalizeRecoveryCode, otpauthUri, roleNeedsSecondFactor, totpCode } from "../src/second-factor";

const KEY = Buffer.alloc(32, 7).toString("base64");

describe("TOTP", () => {
  // Vetor do RFC 6238 (SHA-1, segredo ASCII "12345678901234567890"), tempo 59 s: código de 8 dígitos 94287082, de 6 dígitos 287082.
  const rfcSecret = base32Encode(new TextEncoder().encode("12345678901234567890"));

  it("calcula o código do vetor do RFC 6238", async () => {
    expect(await totpCode(rfcSecret, 1)).toBe("287082");
    expect(await totpCode(rfcSecret, 37_037_036)).toBe("081804");
  });

  it("devolve o passo do código e tolera um passo para cada lado", async () => {
    const now = 59_000;
    expect(await matchTotpStep(rfcSecret, "287082", now)).toBe(1);
    expect(await matchTotpStep(rfcSecret, await totpCode(rfcSecret, 0), now)).toBe(0);
    expect(await matchTotpStep(rfcSecret, await totpCode(rfcSecret, 2), now)).toBe(2);
    expect(await matchTotpStep(rfcSecret, await totpCode(rfcSecret, 3), now)).toBeNull();
    expect(await matchTotpStep(rfcSecret, await totpCode(rfcSecret, -1), now + 30_000 * 3)).toBeNull();
  });

  it.each([["12345"], ["1234567"], ["abcdef"], [" 287082"], [287082], [null], [undefined]])("recusa formato inválido %j", async (code) => {
    expect(await matchTotpStep(rfcSecret, code, 59_000)).toBeNull();
  });

  it("gera semente de 160 bits em base32 que volta aos mesmos bytes", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
    expect(generateTotpSecret()).not.toBe(secret);
    expect(() => base32Decode("1!")).toThrow();
  });

  it("monta o endereço otpauth com o nome da conta e o emissor", () => {
    const uri = otpauthUri("ana@exemplo.com", "Primor", "ABCDEFGH");
    expect(uri).toBe("otpauth://totp/ana%40exemplo.com%20(Primor)?secret=ABCDEFGH&issuer=Primor&algorithm=SHA1&digits=6&period=30");
  });
});

describe("códigos de recuperação", () => {
  it("gera 10 códigos únicos de 80 bits, legíveis", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/);
  });

  it("normaliza maiúsculas, traços e espaços e recusa o resto", () => {
    expect(normalizeRecoveryCode("abcd-efgh-ijkl-mnop")).toBe("ABCDEFGHIJKLMNOP");
    expect(normalizeRecoveryCode(" abcd efgh  ijkl mnop ")).toBe("ABCDEFGHIJKLMNOP");
    expect(normalizeRecoveryCode("ABCD-EFGH-IJKL")).toBeNull();
    expect(normalizeRecoveryCode("ABCD-EFGH-IJKL-MNO1")).toBeNull();
    expect(normalizeRecoveryCode(12)).toBeNull();
  });

  it("o resumo é estável e não devolve o código", async () => {
    const hash = await hashRecoveryCode("ABCDEFGHIJKLMNOP");
    expect(hash).toBe(await hashRecoveryCode("ABCDEFGHIJKLMNOP"));
    expect(hash).not.toContain("ABCDEFGH");
    expect(hash).not.toBe(await hashRecoveryCode("ABCDEFGHIJKLMNOQ"));
  });
});

describe("cifra da semente", () => {
  it("cifra e decifra com a mesma chave e o mesmo dono; o texto cifrado não contém a semente", async () => {
    const key = (await importCipherKey(KEY, "k1"))!;
    const packed = await encryptSecret(key, "SEMENTE", "user:u1");
    expect(packed.startsWith("k1.")).toBe(true);
    expect(packed).not.toContain("SEMENTE");
    expect(await decryptSecret(key, packed, "user:u1")).toBe("SEMENTE");
    expect(await encryptSecret(key, "SEMENTE", "user:u1")).not.toBe(packed);
  });

  it("recusa outro dono, outra chave, outro identificador e texto adulterado", async () => {
    const key = (await importCipherKey(KEY, "k1"))!;
    const packed = await encryptSecret(key, "SEMENTE", "user:u1");
    await expect(decryptSecret(key, packed, "user:u2")).rejects.toThrow();
    const otherKey = (await importCipherKey(Buffer.alloc(32, 9).toString("base64"), "k1"))!;
    await expect(decryptSecret(otherKey, packed, "user:u1")).rejects.toThrow();
    const renamed = (await importCipherKey(KEY, "k2"))!;
    await expect(decryptSecret(renamed, packed, "user:u1")).rejects.toThrow(/chave/);
    const tampered = packed.slice(0, -4) + (packed.endsWith("AAAA") ? "BBBB" : "AAAA");
    await expect(decryptSecret(key, tampered, "user:u1")).rejects.toThrow();
  });

  it("lê o formato antigo do Master (base64 puro, sem identificador nem contexto)", async () => {
    const raw = Buffer.alloc(32, 7);
    const aes = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode("ANTIGA")));
    const legacy = Buffer.from([...iv, ...sealed]).toString("base64");
    expect(await decryptSecret((await importCipherKey(KEY, "master"))!, legacy, "master:m1")).toBe("ANTIGA");
  });

  it("chave ausente, curta ou com identificador inválido vira null", async () => {
    expect(await importCipherKey(undefined, undefined)).toBeNull();
    expect(await importCipherKey("", "k1")).toBeNull();
    expect(await importCipherKey(Buffer.alloc(16).toString("base64"), "k1")).toBeNull();
    expect(await importCipherKey("não é base64!", "k1")).toBeNull();
    expect(await importCipherKey(KEY, "id com espaço")).toBeNull();
    expect((await importCipherKey(KEY, undefined))?.id).toBe("k1");
  });
});

describe("papéis cobertos", () => {
  it("só Admin, Admin Terceiro e Diretoria", () => {
    for (const role of ["admin", "admin_terceiro", "diretoria"]) expect(roleNeedsSecondFactor(role)).toBe(true);
    for (const role of ["supervisor", "promotor", "promotor_terceiro", "master", ""]) expect(roleNeedsSecondFactor(role)).toBe(false);
  });
});
