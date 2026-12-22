export const encoder = new TextEncoder();
// Cloudflare Workers refuse PBKDF2 au-delà de 100 000 itérations (erreur NotSupportedError en production,
// alors que « wrangler dev » l'accepte). On reste donc à cette valeur et on la stocke dans chaque hash.
const PBKDF2_ITERATIONS = 100000;
const HASH_FORMAT = 'pbkdf2-sha256';
export const OAUTH_ONLY_HASH = 'oauth-only';
const DUMMY_SALT = 'AAAAAAAAAAAAAAAAAAAAAA';
export function b64(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function unb64(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
export async function sha256(value) {
  return b64(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}
export function timingSafeEqual(a, b) {
  const x = String(a), y = String(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}
async function passwordHash(password, salt, iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(salt), iterations, hash: 'SHA-256' }, key, 256);
  return b64(bits);
}
export async function hashForStorage(password, salt) {
  return `${HASH_FORMAT}$${PBKDF2_ITERATIONS}$${await passwordHash(password, salt)}`;
}
// Vérifie un mot de passe. Fait toujours un calcul de hash, même si le compte n'existe pas,
// pour ne pas révéler par le temps de réponse quelles adresses sont inscrites.
export async function verifyPassword(password, salt, stored) {
  if (!stored || !salt || stored === OAUTH_ONLY_HASH) {
    try { await passwordHash(password, DUMMY_SALT); } catch { /* ignoré */ }
    return false;
  }
  let iterations = 310000; // ancien format sans préfixe (jamais valide sur Cloudflare)
  let expected = stored;
  const match = /^pbkdf2-sha256\$(\d+)\$(.+)$/.exec(stored);
  if (match) { iterations = Number(match[1]); expected = match[2]; }
  try {
    return timingSafeEqual(await passwordHash(password, salt, iterations), expected);
  } catch {
    return false;
  }
}
export function randomToken(bytes = 32) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return b64(data);
}
