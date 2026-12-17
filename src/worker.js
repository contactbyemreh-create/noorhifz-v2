const encoder = new TextEncoder();
const SESSION_COOKIE = 'noorhifz_session';
const OAUTH_STATE_COOKIE = 'noorhifz_google_state';
const OAUTH_VERIFIER_COOKIE = 'noorhifz_google_verifier';

// Cloudflare Workers refuse PBKDF2 au-delà de 100 000 itérations (erreur NotSupportedError en production,
// alors que « wrangler dev » l'accepte). On reste donc à cette valeur et on la stocke dans chaque hash.
const PBKDF2_ITERATIONS = 100000;
const HASH_FORMAT = 'pbkdf2-sha256';
const OAUTH_ONLY_HASH = 'oauth-only';
const DUMMY_SALT = 'AAAAAAAAAAAAAAAAAAAAAA';

const SECURITY_HEADERS = { 'x-content-type-options': 'nosniff' };

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS, ...headers },
  });
}
function fail(message, status = 400, headers = {}) { return json({ ok: false, error: message }, status, headers); }
function b64(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function unb64(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function sha256(value) {
  return b64(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}
function timingSafeEqual(a, b) {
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
async function hashForStorage(password, salt) {
  return `${HASH_FORMAT}$${PBKDF2_ITERATIONS}$${await passwordHash(password, salt)}`;
}
// Vérifie un mot de passe. Fait toujours un calcul de hash, même si le compte n'existe pas,
// pour ne pas révéler par le temps de réponse quelles adresses sont inscrites.
async function verifyPassword(password, salt, stored) {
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
function randomToken(bytes = 32) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return b64(data);
}
function cookieHeader(token, maxAge) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
function clearCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}
function redirectWithCookies(location, cookies) {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status: 302, headers });
}
function textWithCookies(message, status, cookies) {
  const headers = new Headers({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(message, { status, headers });
}
function getCookie(request, name) {
  const cookies = request.headers.get('Cookie') || '';
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  if (!match) return '';
  try { return decodeURIComponent(match[1]); } catch { return ''; }
}
async function readJson(request, maxBytes = 2_000_000) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > maxBytes) throw new Error('Requête trop volumineuse.');
  const text = await request.text();
  if (encoder.encode(text).length > maxBytes) throw new Error('Requête trop volumineuse.');
  const data = JSON.parse(text || '{}');
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Corps JSON invalide.');
  return data;
}
function sessionTtl(env) {
  return Math.max(1, Math.min(90, Number(env.SESSION_DAYS || 30))) * 86400;
}
async function createSession(env, userId) {
  const token = randomToken();
  const ttl = sessionTtl(env);
  await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)')
    .bind(await sha256(token), userId, Math.floor(Date.now() / 1000) + ttl).run();
  return { token, ttl };
}
async function currentUser(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(`SELECT u.id, u.email, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`).bind(tokenHash, Math.floor(Date.now() / 1000)).first();
  return row || null;
}
// Protection CSRF : une requête qui modifie des données doit venir du site lui-même.
function isSameOrigin(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase());
  if (!origin) return !unsafe || request.headers.get('Sec-Fetch-Site') === 'same-origin';
  return origin === url.origin || (!!appOrigin(env) && origin === appOrigin(env));
}
async function requireAdmin(request, env) {
  const user = await currentUser(request, env);
  return user?.role === 'admin' ? user : null;
}
async function countAdmins(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin'").first();
  return Number(row?.count || 0);
}
function publicBook(row) {
  let items = [];
  try { items = JSON.parse(row.items_json || '[]'); } catch { items = []; }
  return { id: row.id, title: row.title, category: row.category, items, hasPdf: !!row.pdf_key, published: !!row.published, updatedAt: row.updated_at };
}

// Limitation des tentatives (stockée dans D1). Les clés sont hachées : ni IP ni e-mail en clair.
async function rateLimit(env, request, bucket, extra, limit, windowSec) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const key = `${bucket}:${(await sha256(`${ip}|${extra || ''}`)).slice(0, 24)}`;
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare('DELETE FROM auth_attempts WHERE k=? AND ts<?').bind(key, now - windowSec).run();
    const row = await env.DB.prepare('SELECT COUNT(*) AS c FROM auth_attempts WHERE k=?').bind(key).first();
    if (Number(row?.c || 0) >= limit) return false;
    await env.DB.prepare('INSERT INTO auth_attempts (k,ts) VALUES (?,?)').bind(key, now).run();
    return true;
  } catch (error) {
    console.error('Limitation de débit indisponible (schema.sql à rejouer ?) :', error?.message || error);
    return true;
  }
}
async function clearAttempts(env, request, bucket, extra) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const key = `${bucket}:${(await sha256(`${ip}|${extra || ''}`)).slice(0, 24)}`;
    await env.DB.prepare('DELETE FROM auth_attempts WHERE k=?').bind(key).run();
  } catch { /* ignoré */ }
}

const VERSE_KEY = /^\d{1,3}:\d{1,3}$/;
function cleanVerseErrors(value) {
  const out = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, n] of Object.entries(value).slice(0, 6236)) {
    const count = Math.min(999, Math.trunc(Number(n)) || 0);
    if (VERSE_KEY.test(key) && count > 0) out[key] = count;
  }
  return out;
}
function cleanActivity(value) {
  const out = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const day of Object.keys(value).sort().slice(-60)) {
    const row = value[day] || {};
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) out[day] = { m: Math.min(6236, Math.max(0, Math.trunc(Number(row.m)) || 0)), r: Math.min(6236, Math.max(0, Math.trunc(Number(row.r)) || 0)) };
  }
  return out;
}
function cleanVerseList(value, max) {
  if (!Array.isArray(value)) return [];
  const out = new Set();
  for (const item of value) {
    if (typeof item === 'string' && VERSE_KEY.test(item)) out.add(item);
    if (out.size >= max) break;
  }
  return [...out];
}

async function routeApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  // Google OAuth revient par navigation depuis accounts.google.com : l'état + PKCE protègent cette route.
  if (path !== '/api/auth/google/callback' && !isSameOrigin(request, env)) return fail('Origine non autorisée.', 403);

  if (path === '/api/health' && method === 'GET') {
    return json({
      ok: true,
      service: 'NoorHifz API',
      configured: { origin: !!appOrigin(env) && !appOrigin(env).includes('REMPLACER'), google: !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET && !env.GOOGLE_CLIENT_ID.includes('REMPLACER') },
    });
  }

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

  // --- Données personnelles : export et suppression du compte (RGPD) ---
  if (path === '/api/account/export' && method === 'GET') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    const account = await env.DB.prepare('SELECT id,email,role,created_at,google_sub FROM users WHERE id=?').bind(user.id).first();
    const row = await env.DB.prepare('SELECT progress_json,updated_at FROM user_progress WHERE user_id=?').bind(user.id).first();
    let progress = null;
    try { progress = row ? JSON.parse(row.progress_json) : null; } catch { progress = null; }
    return json({ ok: true, export: { exportedAt: new Date().toISOString(), account: { id: account.id, email: account.email, role: account.role, createdAt: account.created_at, googleLinked: !!account.google_sub }, progress, progressUpdatedAt: row?.updated_at || null } });
  }
  if (path === '/api/account' && method === 'DELETE') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    let body; try { body = await readJson(request, 2000); } catch { return fail('Données invalides.'); }
    if (body.confirm !== 'SUPPRIMER') return fail('Confirmation requise.');
    if (user.role === 'admin' && (await countAdmins(env)) <= 1) return fail('Vous êtes le seul administrateur. Nommez d’abord un autre administrateur avant de supprimer ce compte.', 409);
    await env.DB.batch([
      env.DB.prepare('UPDATE books SET created_by=NULL WHERE created_by=?').bind(user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id),
      env.DB.prepare('DELETE FROM user_progress WHERE user_id=?').bind(user.id),
      env.DB.prepare('DELETE FROM users WHERE id=?').bind(user.id),
    ]);
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  }

  if (path === '/api/progress' && method === 'GET') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    const row = await env.DB.prepare('SELECT progress_json,updated_at FROM user_progress WHERE user_id=?').bind(user.id).first();
    let progress = null;
    try { progress = row ? JSON.parse(row.progress_json) : null; } catch { progress = null; }
    return json({ ok: true, progress, updatedAt: row?.updated_at || null });
  }
  if (path === '/api/progress' && method === 'PUT') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    let body;
    try { body = await readJson(request, 500_000); } catch { return fail('Progression invalide ou trop volumineuse.'); }
    const progress = body.progress;
    if (!progress || typeof progress !== 'object' || Array.isArray(progress)) return fail('Objet de progression invalide.');
    const surahs = Array.isArray(progress.memorizedSurahs)
      ? [...new Set(progress.memorizedSurahs.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 114))]
      : [];
    const allowed = {
      memorizedSurahs: surahs,
      memorizedVerses: cleanVerseList(progress.memorizedVerses, 6236),
      reviewedVerses: cleanVerseList(progress.reviewedVerses, 6236),
      bestQuizScore: Math.max(0, Math.min(100, Number(progress.bestQuizScore) || 0)),
      currentSurah: Math.max(1, Math.min(114, Number(progress.currentSurah) || 1)),
      verseErrors: cleanVerseErrors(progress.verseErrors),
      activity: cleanActivity(progress.activity),
      dailyGoal: Math.max(1, Math.min(200, Math.trunc(Number(progress.dailyGoal)) || 10)),
      // Horodatage (ms) de la dernière modification des listes : sert à propager décochages et suppressions.
      updatedAt: Math.max(0, Math.min(Date.now() + 86_400_000, Math.trunc(Number(progress.updatedAt)) || 0)),
    };
    await env.DB.prepare(`INSERT INTO user_progress (user_id,progress_json,updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(user_id) DO UPDATE SET progress_json=excluded.progress_json,updated_at=datetime('now')`).bind(user.id, JSON.stringify(allowed)).run();
    return json({ ok: true, progress: allowed });
  }

  if (path === '/api/books' && method === 'GET') {
    const { results = [] } = await env.DB.prepare('SELECT * FROM books WHERE published=1 ORDER BY updated_at DESC').all();
    return json({ ok: true, books: results.map(publicBook) });
  }

  if (path.startsWith('/api/admin/')) {
    const admin = await requireAdmin(request, env);
    if (!admin) return fail('Accès administrateur requis.', 403);
    if (path === '/api/admin/users' && method === 'GET') {
      const { results = [] } = await env.DB.prepare('SELECT id,email,role,created_at FROM users ORDER BY created_at DESC LIMIT 500').all();
      return json({ ok: true, users: results });
    }
    const userRoleMatch = path.match(/^\/api\/admin\/users\/([a-f0-9-]+)\/role$/i);
    if (userRoleMatch && method === 'PATCH') {
      let body; try { body = await readJson(request, 12000); } catch { return fail('Données invalides.'); }
      if (!['user', 'admin'].includes(body.role)) return fail('Rôle invalide.');
      const target = await env.DB.prepare('SELECT id,role FROM users WHERE id=?').bind(userRoleMatch[1]).first();
      if (!target) return fail('Utilisateur introuvable.', 404);
      if (target.role === 'admin' && body.role === 'user' && (await countAdmins(env)) <= 1) return fail('Impossible de retirer le dernier administrateur.', 409);
      await env.DB.prepare('UPDATE users SET role=? WHERE id=?').bind(body.role, target.id).run();
      return json({ ok: true });
    }
    if (path === '/api/admin/books' && method === 'GET') {
      const { results = [] } = await env.DB.prepare('SELECT * FROM books ORDER BY updated_at DESC').all();
      return json({ ok: true, books: results.map(publicBook) });
    }
    if (path === '/api/admin/books' && method === 'POST') {
      let body;
      try { body = await readJson(request, 1_000_000); } catch { return fail('Données invalides ou trop volumineuses.'); }
      const title = String(body.title || '').trim().slice(0, 180);
      const category = String(body.category || 'Mémorisation').trim().slice(0, 80);
      if (!title || !Array.isArray(body.items) || !body.items.length || body.items.length > 5000) return fail('Titre et liste de textes valides requis.');
      const id = crypto.randomUUID();
      await env.DB.prepare('INSERT INTO books (id,title,category,items_json,published,created_by) VALUES (?,?,?,?,?,?)').bind(id, title, category, JSON.stringify(body.items), body.published ? 1 : 0, admin.id).run();
      const row = await env.DB.prepare('SELECT * FROM books WHERE id=?').bind(id).first();
      return json({ ok: true, book: publicBook(row) }, 201);
    }
    const bookMatch = path.match(/^\/api\/admin\/books\/([a-f0-9-]+)(?:\/(publish|pdf))?$/i);
    if (bookMatch) {
      const [, id, action] = bookMatch;
      const row = await env.DB.prepare('SELECT * FROM books WHERE id=?').bind(id).first();
      if (!row) return fail('Livre introuvable.', 404);
      if (action === 'publish' && method === 'PATCH') {
        let body; try { body = await readJson(request, 12000); } catch { return fail('Données invalides.'); }
        await env.DB.prepare("UPDATE books SET published=?,updated_at=datetime('now') WHERE id=?").bind(body.published ? 1 : 0, id).run();
        return json({ ok: true });
      }
      if (action === 'pdf' && method === 'PUT') {
        const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (type !== 'application/pdf') return fail('Seuls les fichiers PDF sont acceptés.', 415);
        const max = Math.min(20 * 1024 * 1024, Number(env.MAX_PDF_BYTES || 20 * 1024 * 1024));
        const bytes = await request.arrayBuffer();
        if (!bytes.byteLength || bytes.byteLength > max) return fail('PDF vide ou supérieur à 20 Mo.', 413);
        const magic = new TextDecoder().decode(new Uint8Array(bytes.slice(0, 5)));
        if (magic !== '%PDF-') return fail('Ce fichier n’est pas un PDF valide.', 415);
        const key = `books/${id}/${Date.now()}.pdf`;
        await env.FILES.put(key, bytes, { httpMetadata: { contentType: 'application/pdf', cacheControl: 'private, max-age=3600' } });
        if (row.pdf_key) await env.FILES.delete(row.pdf_key);
        await env.DB.prepare("UPDATE books SET pdf_key=?,updated_at=datetime('now') WHERE id=?").bind(key, id).run();
        return json({ ok: true, hasPdf: true });
      }
      if (method === 'DELETE' && !action) {
        if (row.pdf_key) await env.FILES.delete(row.pdf_key);
        await env.DB.prepare('DELETE FROM books WHERE id=?').bind(id).run();
        return json({ ok: true });
      }
    }
    return fail('Route API inconnue.', 404);
  }

  const pdfMatch = path.match(/^\/api\/books\/([a-f0-9-]+)\/pdf$/i);
  if (pdfMatch && method === 'GET') {
    const row = await env.DB.prepare('SELECT pdf_key,published FROM books WHERE id=?').bind(pdfMatch[1]).first();
    if (!row?.pdf_key || !row.published) return fail('PDF introuvable.', 404);
    const object = await env.FILES.get(row.pdf_key);
    if (!object) return fail('Fichier introuvable.', 404);
    return new Response(object.body, { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="noorhifz-livre.pdf"', 'cache-control': 'private, max-age=3600', ...SECURITY_HEADERS } });
  }
  return fail('Route API inconnue.', 404);
}

// APP_ORIGIN sans slash final (évite « // » dans l'URL Google et un contrôle d'origine qui échoue)
function appOrigin(env) { return String((env && env.APP_ORIGIN) || '').trim().replace(/\/+$/, ''); }

// ---- Suivi des visites, liste de blocage et statistiques (réservé à l'administrateur) ----
const BOT_UA = /bot|crawl|spider|slurp|headless|curl|wget|python|scrapy|httpclient|java\/|go-http|lighthouse|facebookexternalhit|monitor/i;
const blockCache = { at: 0, set: new Set() };
async function blockedSet(env) {
  if (Date.now() - blockCache.at > 30_000) {
    try { const { results } = await env.DB.prepare('SELECT ip FROM blocked_ips').all(); blockCache.set = new Set(results.map((r) => r.ip)); } catch (_) {}
    blockCache.at = Date.now();
  }
  return blockCache.set;
}
function clientIp(request) { return request.headers.get('CF-Connecting-IP') || ''; }
async function routeInsights(request, env, path) {
  const method = request.method, now = Math.floor(Date.now() / 1000);
  if (path === '/api/track' && method === 'POST') {
    if (!isSameOrigin(request, env)) return fail('Origine refusée.', 403);
    const b = await readJson(request, 4000);
    const sid = String(b?.sid || '');
    if (!/^[a-f0-9-]{16,40}$/i.test(sid)) return fail('Requête invalide.');
    if (b.event === 'ping') { await env.DB.prepare('UPDATE visits SET last_seen=? WHERE sid=?').bind(now, sid).run(); return json({ ok: true }); }
    const ua = (request.headers.get('User-Agent') || '').slice(0, 200), cf = request.cf || {};
    let ref = ''; try { ref = b.ref ? new URL(String(b.ref)).hostname.slice(0, 80) : ''; } catch (_) {}
    await env.DB.prepare('INSERT OR IGNORE INTO visits (sid,started_at,last_seen,ip,country,region,city,ua,is_bot,referrer,path) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(sid, now, now, clientIp(request), cf.country || '', String(cf.region || '').slice(0, 60), String(cf.city || '').slice(0, 60), ua, BOT_UA.test(ua) || !ua ? 1 : 0, ref, String(b.path || '/').slice(0, 120)).run();
    return json({ ok: true });
  }
  if (!path.startsWith('/api/admin/stats') && path !== '/api/admin/ip-block') return null;
  if (!(await requireAdmin(request, env))) return fail('Accès administrateur requis.', 403);
  if (path === '/api/admin/ip-block' && method === 'POST') {
    if (!isSameOrigin(request, env)) return fail('Origine refusée.', 403);
    const b = await readJson(request, 2000), ip = String(b?.ip || '').trim();
    if (!/^[0-9a-f:.]{3,45}$/i.test(ip)) return fail('Adresse IP invalide.');
    if (ip === clientIp(request)) return fail('Vous ne pouvez pas bloquer votre propre adresse.');
    if (b.action === 'unblock') await env.DB.prepare('DELETE FROM blocked_ips WHERE ip=?').bind(ip).run();
    else await env.DB.prepare('INSERT OR REPLACE INTO blocked_ips (ip,reason,created_at) VALUES (?,?,?)').bind(ip, String(b.reason || '').slice(0, 120), now).run();
    blockCache.at = 0;
    return json({ ok: true });
  }
  const days = Math.min(90, Math.max(1, Math.trunc(Number(new URL(request.url).searchParams.get('days'))) || 30)), since = now - days * 86400;
  const q = (sql, ...args) => env.DB.prepare(sql).bind(since, ...args).all().then((r) => r.results);
  const [totals] = await q("SELECT COUNT(*) n, COUNT(DISTINCT ip) ips, COALESCE(SUM(is_bot),0) bots, ROUND(AVG(CASE WHEN last_seen>started_at AND is_bot=0 THEN last_seen-started_at END)) avg, MIN(CASE WHEN last_seen>started_at AND is_bot=0 THEN last_seen-started_at END) min, MAX(CASE WHEN is_bot=0 THEN last_seen-started_at END) max, COALESCE(SUM(CASE WHEN last_seen=started_at THEN 1 ELSE 0 END),0) bounces FROM visits WHERE started_at>=?");
  const [byDay, countries, referrers, topIps, recent, blocked, users] = await Promise.all([
    q("SELECT date(started_at,'unixepoch') day, COUNT(*) visits, COUNT(DISTINCT ip) uniques FROM visits WHERE started_at>=? GROUP BY day ORDER BY day"),
    q("SELECT COALESCE(NULLIF(country,''),'?') k, COUNT(*) n FROM visits WHERE started_at>=? GROUP BY k ORDER BY n DESC LIMIT 10"),
    q("SELECT COALESCE(NULLIF(referrer,''),'(direct)') k, COUNT(*) n FROM visits WHERE started_at>=? GROUP BY k ORDER BY n DESC LIMIT 10"),
    q("SELECT ip, COUNT(*) n, MAX(is_bot) bot, MAX(country) country, MAX(city) city, MAX(started_at) last FROM visits WHERE started_at>=? GROUP BY ip ORDER BY n DESC LIMIT 25"),
    q("SELECT started_at, last_seen, ip, country, city, is_bot, referrer, substr(ua,1,60) ua FROM visits WHERE started_at>=? ORDER BY started_at DESC LIMIT 30"),
    env.DB.prepare('SELECT ip,reason,created_at FROM blocked_ips ORDER BY created_at DESC').all().then((r) => r.results),
    env.DB.prepare('SELECT COUNT(*) n FROM users').first(),
  ]);
  return json({ ok: true, days, totals, byDay, countries, referrers, topIps, recent, blocked, users: users?.n || 0, you: clientIp(request) });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        const ip = clientIp(request);
        if (ip && (await blockedSet(env)).has(ip)) return fail('Accès refusé.', 403);
        const insight = await routeInsights(request, env, url.pathname);
        if (insight) return insight;
        return await routeApi(request, env);
      }
      catch (error) { console.error('NoorHifz API error:', error?.message || error); return fail('Erreur serveur. Réessayez plus tard.', 500); }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(_event, env, ctx) {
    const now = Math.floor(Date.now() / 1000);
    ctx.waitUntil(Promise.all([
      env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run(),
      env.DB.prepare('DELETE FROM auth_attempts WHERE ts < ?').bind(now - 86400).run().catch(() => {}),
      env.DB.prepare('DELETE FROM visits WHERE started_at < ?').bind(now - 90 * 86400).run().catch(() => {}),
    ]));
  },
};
