import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

/**
 * Autenticador de mentira para os testes: faz o que o celular faria (par de chaves ES256, dados do autenticador e assinatura),
 * para o Worker conferir uma credencial de verdade, sem navegador. Só o que o WebAuthn pede; atestado "none".
 */
const UP = 0x01;
const UV = 0x04;
const AT = 0x40;

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest();

function head(major: number, value: number): Buffer {
  if (value < 24) return Buffer.from([(major << 5) | value]);
  if (value < 256) return Buffer.from([(major << 5) | 24, value]);
  return Buffer.from([(major << 5) | 25, value >> 8, value & 255]);
}
type Cbor = number | string | Buffer | Map<number | string, Cbor>;
function cbor(value: Cbor): Buffer {
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === "string") return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  return Buffer.concat([head(5, value.size), ...[...value].flatMap(([key, item]) => [cbor(key), cbor(item)])]);
}

export type FakeOptions = { origin?: string; rpId?: string; userVerified?: boolean };

export function createFakeAuthenticator() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const credentialId = randomBytes(16);
  const id = credentialId.toString("base64url");
  let counter = 0;

  const clientData = (type: string, challenge: string, options: FakeOptions) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: options.origin ?? "http://localhost", crossOrigin: false }));

  function authenticatorData(flags: number, options: FakeOptions, attested?: Buffer) {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    const verified = options.userVerified === false ? 0 : UV;
    return Buffer.concat([sha256(options.rpId ?? "localhost"), Buffer.from([flags | UP | verified]), count, ...(attested ? [attested] : [])]);
  }

  /** Resposta que `navigator.credentials.create` daria para o desafio do cadastro. */
  function register(challenge: string, options: FakeOptions = {}) {
    const coseKey = cbor(new Map<number, Cbor>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x as string, "base64url")], [-3, Buffer.from(jwk.y as string, "base64url")]]));
    const length = Buffer.alloc(2);
    length.writeUInt16BE(credentialId.length);
    const authData = authenticatorData(AT, options, Buffer.concat([Buffer.alloc(16), length, credentialId, coseKey]));
    const attestation = cbor(new Map<string, Cbor>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
    return {
      id, rawId: id, type: "public-key" as const, clientExtensionResults: {},
      response: { clientDataJSON: clientData("webauthn.create", challenge, options).toString("base64url"), attestationObject: attestation.toString("base64url"), transports: ["internal"] },
    };
  }

  /** Resposta que `navigator.credentials.get` daria para o desafio da entrada. */
  function authenticate(challenge: string, options: FakeOptions = {}) {
    counter += 1;
    const authData = authenticatorData(0, options);
    const data = clientData("webauthn.get", challenge, options);
    const signature = sign("sha256", Buffer.concat([authData, sha256(data)]), privateKey);
    return {
      id, rawId: id, type: "public-key" as const, clientExtensionResults: {},
      response: { clientDataJSON: data.toString("base64url"), authenticatorData: authData.toString("base64url"), signature: signature.toString("base64url") },
    };
  }

  return { id, register, authenticate };
}
export type FakeAuthenticator = ReturnType<typeof createFakeAuthenticator>;
