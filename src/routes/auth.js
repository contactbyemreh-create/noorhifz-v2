import { OAUTH_ONLY_HASH, b64, encoder, hashForStorage, randomToken, sha256, timingSafeEqual, verifyPassword } from '../lib/crypto.js';
import { appOrigin, fail, getCookie, json, readJson, redirectWithCookies, textWithCookies } from '../lib/http.js';
import { clearAttempts, rateLimit } from '../lib/rate-limit.js';
import { SESSION_COOKIE, clearCookie, cookieHeader, createSession, currentUser } from '../lib/session.js';

const OAUTH_STATE_COOKIE = 'noorhifz_google_state';
const OAUTH_VERIFIER_COOKIE = 'noorhifz_google_verifier';
// Inscription, connexion, Google, déconnexion.
export async function authRoutes({ request, env, url, path, method }) {
  if (path === '/api/auth/google/start' && method === 'GET') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !appOrigin(env) || env.GOOGLE_CLIENT_ID.includes('REMPLACER')) return fail('Connexion Google non configurée sur le serveur.', 503);
    const state = randomToken(24);
    const verifier = randomToken(32);
    const challenge = b64(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)));
    const redirectUri = `${appOrigin(env)}/api/auth/google/callback`;
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' }).toString();
    return redirectWithCookies(authUrl.toString(), [
      `${OAUTH_STATE_COOKIE}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=600`,
      `${OAUTH_VERIFIER_COOKIE}=${verifier}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=600`,
    ]);
  }
  if (path === '/api/auth/google/callback' && method === 'GET') {
    const state = url.searchParams.get('state') || '';
    const code = url.searchParams.get('code') || '';
    const savedState = getCookie(request, OAUTH_STATE_COOKIE);
    const verifier = getCookie(request, OAUTH_VERIFIER_COOKIE);
    const clearOauth = [
      `${OAUTH_STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=0`,
      `${OAUTH_VERIFIER_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=0`,
    ];
    if (!state || !savedState || !timingSafeEqual(state, savedState) || !code || !verifier) return textWithCookies('Connexion Google invalide. Réessayez.', 400, clearOauth);
    const redirectUri = `${appOrigin(env)}/api/auth/google/callback`;
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }) });
    const tokenData = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenData.id_token) return textWithCookies('Google n’a pas validé la connexion. Réessayez.', 401, clearOauth);
    const verifyResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenData.id_token)}`);
    const claims = await verifyResponse.json().catch(() => ({}));
    const expiry = Number(claims.exp || 0);
    if (!verifyResponse.ok || claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || expiry <= Math.floor(Date.now() / 1000) || !(claims.email_verified === 'true' || claims.email_verified === true) || !claims.email || !claims.sub) {
      return textWithCookies('Le compte Google n’a pas pu être vérifié.', 401, clearOauth);
    }
    const email = String(claims.email).toLowerCase();
    let user = await env.DB.prepare('SELECT id,email,role,google_sub FROM users WHERE google_sub=?').bind(claims.sub).first();
    if (!user) {
      user = await env.DB.prepare('SELECT id,email,role,google_sub FROM users WHERE email=?').bind(email).first();
      if (user && user.google_sub && user.google_sub !== claims.sub) return textWithCookies('Cette adresse est déjà liée à un autre compte Google.', 409, clearOauth);
      if (user) {
        // Compte e-mail/mot de passe existant (adresse non vérifiée à l'inscription) : on le rattache à Google,
        // mais on invalide son mot de passe et ses sessions. Sans cela, quelqu'un ayant créé un compte avec
        // l'adresse d'autrui à l'avance garderait un accès après la première connexion Google du vrai titulaire.
        await env.DB.batch([
          env.DB.prepare('UPDATE users SET google_sub=?, password_hash=?, password_salt=? WHERE id=?').bind(claims.sub, OAUTH_ONLY_HASH, randomToken(16), user.id),
          env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id),
        ]);
      } else {
        const id = crypto.randomUUID();
        await env.DB.prepare('INSERT INTO users (id,email,password_salt,password_hash,google_sub,role) VALUES (?,?,?,?,?,?)').bind(id, email, randomToken(16), OAUTH_ONLY_HASH, claims.sub, 'user').run();
        user = { id, email, role: 'user' };
      }
    }
    const { token, ttl } = await createSession(env, user.id);
    return redirectWithCookies('/', [...clearOauth, cookieHeader(token, ttl)]);
  }

  if (path === '/api/auth/register' && method === 'POST') {
    let body;
    try { body = await readJson(request, 12000); } catch { return fail('Données invalides.'); }
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return fail('Adresse e-mail invalide.');
    if (password.length < 10 || password.length > 200) return fail('Le mot de passe doit contenir entre 10 et 200 caractères.');
    if (!(await rateLimit(env, request, 'register', '', 5, 3600))) return fail('Trop de créations de compte depuis cette connexion. Réessayez dans une heure.', 429, { 'retry-after': '3600' });
    const existing = await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
    if (existing) return fail('Un compte existe déjà avec cette adresse.', 409);
    const id = crypto.randomUUID();
    const salt = randomToken(16);
    const hash = await hashForStorage(password, salt);
    await env.DB.prepare('INSERT INTO users (id,email,password_salt,password_hash,role) VALUES (?,?,?,?,?)').bind(id, email, salt, hash, 'user').run();
    const { token, ttl } = await createSession(env, id);
    return json({ ok: true, user: { id, email, role: 'user' } }, 201, { 'set-cookie': cookieHeader(token, ttl) });
  }

  if (path === '/api/auth/login' && method === 'POST') {
    let body;
    try { body = await readJson(request, 12000); } catch { return fail('Données invalides.'); }
    const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
    const password = String(body.password || '').slice(0, 200);
    const limited = !(await rateLimit(env, request, 'login-ip', '', 40, 900)) || !(await rateLimit(env, request, 'login-acct', email, 8, 900));
    if (limited) return fail('Trop de tentatives. Réessayez dans quelques minutes.', 429, { 'retry-after': '900' });
    const row = await env.DB.prepare('SELECT id,email,password_salt,password_hash,role FROM users WHERE email=?').bind(email).first();
    const ok = await verifyPassword(password, row?.password_salt, row?.password_hash);
    if (!row || !ok) return fail('E-mail ou mot de passe incorrect.', 401);
    await clearAttempts(env, request, 'login-acct', email);
    const { token, ttl } = await createSession(env, row.id);
    return json({ ok: true, user: { id: row.id, email: row.email, role: row.role } }, 200, { 'set-cookie': cookieHeader(token, ttl) });
  }

  if (path === '/api/auth/me' && method === 'GET') {
    const user = await currentUser(request, env);
    return json({ ok: true, user });
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    const token = getCookie(request, SESSION_COOKIE);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  }

  if (path === '/api/auth/logout-all' && method === 'POST') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id).run();
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  }
  return null;
}
