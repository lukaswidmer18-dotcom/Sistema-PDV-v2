import { createHmac } from "node:crypto";

const secret = process.env.PRIMOR_TOTP_SECRET;
if (!secret) throw new Error("PRIMOR_TOTP_SECRET is required");

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const bytes = [];
let buffer = 0;
let bits = 0;
for (const character of secret.replace(/=+$/, "").toUpperCase()) {
  const value = alphabet.indexOf(character);
  if (value < 0) throw new Error("Invalid base32 TOTP secret");
  buffer = (buffer << 5) | value;
  bits += 5;
  if (bits >= 8) {
    bits -= 8;
    bytes.push((buffer >>> bits) & 255);
    buffer &= (1 << bits) - 1;
  }
}

const referenceTime = Number(process.env.PRIMOR_TOTP_UNIX_SECONDS ?? Math.floor(Date.now() / 1000));
if (!Number.isFinite(referenceTime) || referenceTime < 0) throw new Error("PRIMOR_TOTP_UNIX_SECONDS must be a valid Unix timestamp");
const counter = Math.floor(referenceTime / 30);
const message = Buffer.alloc(8);
message.writeBigUInt64BE(BigInt(counter));
const digest = createHmac("sha1", Buffer.from(bytes)).update(message).digest();
const offset = digest[digest.length - 1] & 15;
const binary = ((digest[offset] & 127) << 24)
  | ((digest[offset + 1] & 255) << 16)
  | ((digest[offset + 2] & 255) << 8)
  | (digest[offset + 3] & 255);
process.stdout.write(String(binary % 1_000_000).padStart(6, "0"));
