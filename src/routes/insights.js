import { clientIp, fail, isSameOrigin, json, maskIp, readJson } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { requireAdmin } from '../lib/session.js';

// ---- Suivi des visites, liste de blocage et statistiques (réservé à l'administrateur) ----
const BOT_UA = /bot|crawl|spider|slurp|headless|curl|wget|python|scrapy|httpclient|java\/|go-http|lighthouse|facebookexternalhit|monitor/i;
const blockCache = { at: 0, set: new Set() };
export async function blockedSet(env) {
  if (Date.now() - blockCache.at > 30_000) {
    try { const { results } = await env.DB.prepare('SELECT ip FROM blocked_ips').all(); blockCache.set = new Set(results.map((r) => r.ip)); } catch (_) {}
    blockCache.at = Date.now();
  }
  return blockCache.set;
}
export async function routeInsights(request, env, path) {
  const method = request.method, now = Math.floor(Date.now() / 1000);
  if (path === '/api/track' && method === 'POST') {
    if (!isSameOrigin(request, env)) return fail('Origine refusée.', 403);
    let b; try { b = await readJson(request, 4000); } catch { return fail('Requête invalide.'); }
    const sid = String(b?.sid || '');
    if (!/^[a-f0-9-]{16,40}$/i.test(sid)) return fail('Requête invalide.');
    if (b.event === 'ping') { await env.DB.prepare('UPDATE visits SET last_seen=? WHERE sid=?').bind(now, sid).run(); return json({ ok: true }); }
    if (!(await rateLimit(env, request, 'track', '', 60, 3600))) return fail('Trop de requêtes.', 429);
    const ua = (request.headers.get('User-Agent') || '').slice(0, 200), cf = request.cf || {};
    let ref = ''; try { ref = b.ref ? new URL(String(b.ref)).hostname.slice(0, 80) : ''; } catch (_) {}
    await env.DB.prepare('INSERT OR IGNORE INTO visits (sid,started_at,last_seen,ip,country,region,city,ua,is_bot,referrer,path) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(sid, now, now, maskIp(clientIp(request)), cf.country || '', '', '', ua, BOT_UA.test(ua) || !ua ? 1 : 0, ref, String(b.path || '/').slice(0, 120)).run();
    return json({ ok: true });
  }
  if (!path.startsWith('/api/admin/stats') && path !== '/api/admin/ip-block') return null;
  if (!(await requireAdmin(request, env))) return fail('Accès administrateur requis.', 403);
  if (path === '/api/admin/ip-block' && method === 'POST') {
    if (!isSameOrigin(request, env)) return fail('Origine refusée.', 403);
    let b; try { b = await readJson(request, 2000); } catch { return fail('Requête invalide.'); }
    const ip = String(b?.ip || '').trim();
    if (!/^[0-9a-f:.]{3,45}$/i.test(ip)) return fail('Adresse IP invalide.');
    if (ip === clientIp(request) || ip === maskIp(clientIp(request))) return fail('Vous ne pouvez pas bloquer votre propre adresse.');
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
  return json({ ok: true, days, totals, byDay, countries, referrers, topIps, recent, blocked, users: users?.n || 0, you: maskIp(clientIp(request)) });
}
