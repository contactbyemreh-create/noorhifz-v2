import { fail, json, readJson } from '../lib/http.js';
import { currentUser } from '../lib/session.js';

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
  for (const day of Object.keys(value).sort().slice(-400)) {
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
const int = (v, min, max) => Math.max(min, Math.min(max, Math.trunc(Number(v)) || 0));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
function cleanGoals(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 50).filter(g => g && typeof g === 'object').map(g => ({
    id: int(g.id, 0, Number.MAX_SAFE_INTEGER), name: String(g.name || '').slice(0, 60),
    type: ['Mémoriser', 'Réviser', 'Réciter'].includes(g.type) ? g.type : 'Mémoriser',
    s: int(g.s, 1, 114), from: int(g.from, 1, 286), next: int(g.next, 1, 1000), per: int(g.per, 1, 286),
    days: Array.isArray(g.days) ? [...new Set(g.days.map(d => int(d, 0, 6)))] : null,
    log: Array.isArray(g.log) ? g.log.filter(d => typeof d === 'string' && DAY.test(d)).slice(-400) : [],
    created: DAY.test(g.created) ? g.created : '',
  }));
}
function cleanHistory(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-100).filter(h => h && typeof h === 'object').map(h => ({ at: int(h.at, 0, Number.MAX_SAFE_INTEGER), score: int(h.score, 0, 100), type: h.type === 'examen' ? 'examen' : 'quiz' }));
}
function cleanPosition(p) {
  if (!p || typeof p !== 'object') return null;
  return { s: int(p.s, 1, 114), v: int(p.v, 0, 285), at: int(p.at, 0, Date.now() + 86_400_000) };
}
// Calendrier de révision : une carte par verset (boîte, prochaine date, réussites, oublis, dernier passage, dernier résultat).
function cleanSrs(value) {
  const out = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, c] of Object.entries(value).slice(0, 6236)) {
    if (!VERSE_KEY.test(key) || !c || typeof c !== 'object' || typeof c.d !== 'string' || !DAY.test(c.d)) continue;
    out[key] = { b: int(c.b, 0, 7), d: c.d, n: int(c.n, 0, 9999), l: int(c.l, 0, 999), t: int(c.t, 0, Date.now() + 86_400_000), e: int(c.e, 0, 2) };
  }
  return out;
}
// Historique des révisions : g = su (g), hésité (h), oublié (f). 300 entrées au plus.
function cleanReviewLog(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-300).filter(h => h && typeof h === 'object' && typeof h.k === 'string' && VERSE_KEY.test(h.k) && ['g', 'h', 'f'].includes(h.g))
    .map(h => ({ t: int(h.t, 0, Date.now() + 86_400_000), k: h.k, g: h.g }));
}
function parse(row) {
  try { const p = JSON.parse(row.progress_json); return p && typeof p === 'object' ? p : null; } catch { return null; }
}

// Lecture et enregistrement de la progression.
export async function progressRoutes({ request, env, url, path, method }) {
  if (path === '/api/progress' && method === 'GET') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    const row = await env.DB.prepare('SELECT progress_json,updated_at FROM user_progress WHERE user_id=?').bind(user.id).first();
    const progress = row ? parse(row) : null;
    return json({ ok: true, progress, updatedAt: row?.updated_at || null });
  }
  if (path === '/api/progress' && method === 'PUT') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    let body;
    try { body = await readJson(request, 1_000_000); } catch { return fail('Progression invalide ou trop volumineuse.'); }
    const progress = body.progress;
    if (!progress || typeof progress !== 'object' || Array.isArray(progress)) return fail('Objet de progression invalide.');
    const row = await env.DB.prepare('SELECT progress_json FROM user_progress WHERE user_id=?').bind(user.id).first();
    const stored = (row && parse(row)) || {};
    const storedRev = int(stored.rev, 0, Number.MAX_SAFE_INTEGER);
    const versioned = Number.isInteger(body.baseRev);
    // Écriture versionnée : refusée si un autre appareil a écrit entre-temps (le client fusionne puis renvoie).
    // Ancienne application (sans baseRev) : ancienne règle de date, sans effacer les nouveaux champs.
    const stale = versioned ? body.baseRev !== storedRev : (Number(stored.updatedAt) || 0) > (Number(progress.updatedAt) || 0);
    const conflict = () => json({ ok: false, error: 'Une version plus récente existe sur un autre appareil.', rev: storedRev }, 409);
    if (stale) return conflict();
    const keep = (name) => (progress[name] === undefined ? stored[name] : progress[name]);
    const surahs = Array.isArray(progress.memorizedSurahs)
      ? [...new Set(progress.memorizedSurahs.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 114))]
      : [];
    const allowed = {
      schema: 2,
      writeId: typeof body.writeId === 'string' ? body.writeId.slice(0, 40) : '',
      rev: storedRev + 1,
      goals: cleanGoals(keep('goals')),
      quizHistory: cleanHistory(keep('quizHistory')),
      position: cleanPosition(keep('position')),
      memorizedSurahs: surahs,
      memorizedVerses: cleanVerseList(progress.memorizedVerses, 6236),
      reviewedVerses: cleanVerseList(progress.reviewedVerses, 6236),
      bestQuizScore: Math.max(0, Math.min(100, Number(progress.bestQuizScore) || 0)),
      currentSurah: Math.max(1, Math.min(114, Number(progress.currentSurah) || 1)),
      verseErrors: cleanVerseErrors(progress.verseErrors),
      activity: cleanActivity(progress.activity),
      srs: cleanSrs(keep('srs')),
      reviewLog: cleanReviewLog(keep('reviewLog')),
      dailyGoal: Math.max(1, Math.min(200, Math.trunc(Number(progress.dailyGoal)) || 10)),
      // Horodatage (ms) de la dernière modification des listes : sert à propager décochages et suppressions.
      updatedAt: Math.max(0, Math.min(Date.now() + 86_400_000, Math.trunc(Number(progress.updatedAt)) || 0)),
    };
    // Contrôle atomique : la ligne ne doit pas avoir changé depuis sa lecture ci-dessus.
    const saved = await env.DB.prepare(`INSERT INTO user_progress (user_id,progress_json,updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(user_id) DO UPDATE SET progress_json=excluded.progress_json,updated_at=datetime('now') WHERE (CASE WHEN json_valid(user_progress.progress_json) THEN COALESCE(json_extract(user_progress.progress_json,'$.rev'),0) ELSE 0 END) = ?`).bind(user.id, JSON.stringify(allowed), storedRev).run();
    if (!saved.meta.changes) return conflict();
    return json({ ok: true, progress: allowed });
  }
  return null;
}
