import { randomToken, sha256 } from './crypto.js';
import { getCookie } from './http.js';

export const SESSION_COOKIE = 'noorhifz_session';
export function cookieHeader(token, maxAge) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
export function clearCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}
function sessionTtl(env) {
  return Math.max(1, Math.min(90, Number(env.SESSION_DAYS || 30))) * 86400;
}
export async function createSession(env, userId) {
  const token = randomToken();
  const ttl = sessionTtl(env);
  await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)')
    .bind(await sha256(token), userId, Math.floor(Date.now() / 1000) + ttl).run();
  return { token, ttl };
}
export async function currentUser(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(`SELECT u.id, u.email, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`).bind(tokenHash, Math.floor(Date.now() / 1000)).first();
  return row || null;
}
export async function requireAdmin(request, env) {
  const user = await currentUser(request, env);
  return user?.role === 'admin' ? user : null;
}
export async function countAdmins(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin'").first();
  return Number(row?.count || 0);
}
