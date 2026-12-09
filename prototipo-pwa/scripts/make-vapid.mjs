// PROTOTIPO DESCARTAVEL. Gera um par VAPID de teste (P-256) e imprime os comandos de segredo.
import { webcrypto as crypto } from 'node:crypto';

const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const x = Buffer.from(jwk.x, 'base64url');
const y = Buffer.from(jwk.y, 'base64url');
const publica = b64u(Buffer.concat([Buffer.from([4]), x, y]));

console.log('Cole no .dev.vars (local) ou use "npx wrangler secret put NOME" (remoto):\n');
console.log(`VAPID_PUBLIC=${publica}`);
console.log(`VAPID_PRIVATE=${jwk.d}`);
console.log('VAPID_SUBJECT=mailto:teste@example.com');
console.log('TOKEN_TESTE=<invente uma frase longa>');
