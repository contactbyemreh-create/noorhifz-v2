import { appOrigin, clientIp, fail, isSameOrigin, json, maskIp } from './lib/http.js';
import { accountRoutes } from './routes/account.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { bookRoutes } from './routes/books.js';
import { challengeRoutes } from './routes/challenges.js';
import { blockedSet, routeInsights } from './routes/insights.js';
import { progressRoutes } from './routes/progress.js';

async function routeApi(request, env) {
  const url = new URL(request.url);
  const context = { request, env, url, path: url.pathname, method: request.method.toUpperCase() };
  // Google OAuth revient par navigation depuis accounts.google.com : l'état + PKCE protègent cette route.
  if (context.path !== '/api/auth/google/callback' && !isSameOrigin(request, env)) return fail('Origine non autorisée.', 403);
  if (context.path === '/api/health' && context.method === 'GET') {
    return json({
      ok: true,
      service: 'NoorHifz API',
      configured: { origin: !!appOrigin(env) && !appOrigin(env).includes('REMPLACER'), google: !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET && !env.GOOGLE_CLIENT_ID.includes('REMPLACER') },
    });
  }
  for (const route of [authRoutes, accountRoutes, progressRoutes, adminRoutes, bookRoutes, challengeRoutes]) {
    const response = await route(context);
    if (response) return response;
  }
  return fail('Route API inconnue.', 404);
}

// Modèle de récitation servi depuis R2 (public, même origine) : le téléphone n'a plus besoin de joindre Hugging Face.
async function serveModel(request, env, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail('Méthode non autorisée.', 405);
  const name = pathname.slice('/api/models/'.length);
  if (!/^whisper-quran\/(onnx\/)?[\w.-]+$/.test(name)) return fail('Fichier inconnu.', 404);
  const object = await env.FILES.get(`models/${name}`);
  if (!object) return fail('Fichier du modèle absent.', 404);
  return new Response(request.method === 'HEAD' ? null : object.body, {
    headers: {
      'content-type': name.endsWith('.json') ? 'application/json' : 'application/octet-stream',
      'content-length': String(object.size),
      'cache-control': 'public, max-age=86400',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/models/')) return serveModel(request, env, url.pathname);
    if (url.pathname.startsWith('/api/')) {
      try {
        const ip = clientIp(request);
        const blocked = ip ? await blockedSet(env) : null;
        if (blocked && (blocked.has(ip) || blocked.has(maskIp(ip)))) return fail('Accès refusé.', 403);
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
