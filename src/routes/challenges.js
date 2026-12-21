import { fail, json, readJson } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { currentUser } from '../lib/session.js';

const AYAH_COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_OWNED = 10, MAX_MEMBERS = 30;

function newCode() {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
}
function cleanPseudo(value) {
  const pseudo = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
  return pseudo.includes('@') ? '' : pseudo; // jamais d'adresse e-mail visible par les autres
}
function knownInRange(progressJson, challenge) {
  let progress;
  try { progress = JSON.parse(progressJson || '{}'); } catch { return 0; }
  const verses = new Set(Array.isArray(progress.memorizedVerses) ? progress.memorizedVerses : []);
  const whole = Array.isArray(progress.memorizedSurahs) && progress.memorizedSurahs.includes(challenge.surah)
    && ![...verses].some((key) => key.startsWith(`${challenge.surah}:`));
  let n = 0;
  for (let a = challenge.from_ayah; a <= challenge.to_ayah; a += 1) if (whole || verses.has(`${challenge.surah}:${a}`)) n += 1;
  return n;
}
async function listFor(env, userId) {
  const { results: challenges = [] } = await env.DB.prepare('SELECT c.*, m.shares AS my_shares FROM challenges c JOIN challenge_members m ON m.challenge_id=c.id WHERE m.user_id=? ORDER BY c.created_at DESC').bind(userId).all();
  const out = [];
  for (const c of challenges) {
    const { results: members = [] } = await env.DB.prepare('SELECT m.user_id,m.pseudo,m.shares,p.progress_json FROM challenge_members m LEFT JOIN user_progress p ON p.user_id=m.user_id WHERE m.challenge_id=? ORDER BY m.joined_at').bind(c.id).all();
    out.push({
      id: c.id, code: c.code, title: c.title, surah: c.surah, from: c.from_ayah, to: c.to_ayah, due: c.due, total: c.to_ayah - c.from_ayah + 1,
      owner: c.owner_id === userId, shares: !!c.my_shares,
      members: members.map((m) => {
        const me = m.user_id === userId;
        return { pseudo: m.pseudo, me, known: me || m.shares ? knownInRange(m.progress_json, c) : null, shares: !!m.shares };
      }),
    });
  }
  return out;
}

export async function challengeRoutes({ request, env, path, method }) {
  if (path !== '/api/challenges' && !path.startsWith('/api/challenges/')) return null;
  const user = await currentUser(request, env);
  if (!user) return fail('Connexion requise pour les défis.', 401);
  if (path === '/api/challenges' && method === 'GET') return json({ ok: true, challenges: await listFor(env, user.id) });
  let body = {};
  if (method !== 'GET' && method !== 'DELETE') {
    try { body = await readJson(request, 4000); } catch { return fail('Données invalides.'); }
  }
  if (path === '/api/challenges' && method === 'POST') {
    const surah = Number(body.surah), from = Number(body.from), to = Number(body.to);
    const pseudo = cleanPseudo(body.pseudo);
    const title = String(body.title ?? '').trim().slice(0, 80);
    const due = /^\d{4}-\d{2}-\d{2}$/.test(body.due || '') ? body.due : null;
    if (!pseudo) return fail('Choisissez un pseudo (sans adresse e-mail).');
    if (!title || !Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > AYAH_COUNTS[surah - 1]) return fail('Objectif invalide : vérifiez le titre et les versets.');
    const owned = await env.DB.prepare('SELECT COUNT(*) AS n FROM challenges WHERE owner_id=?').bind(user.id).first();
    if (Number(owned.n) >= MAX_OWNED) return fail(`Vous avez déjà ${MAX_OWNED} défis. Supprimez-en un avant d’en créer un autre.`, 409);
    const id = crypto.randomUUID(), code = newCode();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO challenges (id,code,owner_id,title,surah,from_ayah,to_ayah,due) VALUES (?,?,?,?,?,?,?,?)').bind(id, code, user.id, title, surah, from, to, due),
      env.DB.prepare('INSERT INTO challenge_members (challenge_id,user_id,pseudo,shares) VALUES (?,?,?,?)').bind(id, user.id, pseudo, body.shares ? 1 : 0),
    ]);
    return json({ ok: true, code }, 201);
  }
  if (path === '/api/challenges/join' && method === 'POST') {
    if (!(await rateLimit(env, request, 'challenge-join', user.id, 10, 600))) return fail('Trop d’essais. Réessayez dans quelques minutes.', 429);
    const pseudo = cleanPseudo(body.pseudo);
    if (!pseudo) return fail('Choisissez un pseudo (sans adresse e-mail).');
    const challenge = await env.DB.prepare('SELECT id FROM challenges WHERE code=?').bind(String(body.code || '').trim().toUpperCase()).first();
    if (!challenge) return fail('Code de défi introuvable.', 404);
    // Comptage et ajout en une seule requête pour respecter la limite de participants.
    await env.DB.prepare('INSERT OR IGNORE INTO challenge_members (challenge_id,user_id,pseudo,shares) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM challenge_members WHERE challenge_id=?) < ?')
      .bind(challenge.id, user.id, pseudo, body.shares ? 1 : 0, challenge.id, MAX_MEMBERS).run();
    const joined = await env.DB.prepare('SELECT 1 AS x FROM challenge_members WHERE challenge_id=? AND user_id=?').bind(challenge.id, user.id).first();
    return joined ? json({ ok: true }) : fail('Ce défi est complet.', 409);
  }
  const match = path.match(/^\/api\/challenges\/([a-f0-9-]+)$/i);
  if (match && method === 'PATCH') {
    const result = await env.DB.prepare('UPDATE challenge_members SET shares=? WHERE challenge_id=? AND user_id=?').bind(body.shares ? 1 : 0, match[1], user.id).run();
    return result.meta.changes ? json({ ok: true }) : fail('Défi introuvable.', 404);
  }
  if (match && method === 'DELETE') {
    const challenge = await env.DB.prepare('SELECT owner_id FROM challenges WHERE id=?').bind(match[1]).first();
    if (!challenge) return fail('Défi introuvable.', 404);
    if (challenge.owner_id === user.id) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM challenge_members WHERE challenge_id=?').bind(match[1]),
        env.DB.prepare('DELETE FROM challenges WHERE id=?').bind(match[1]),
      ]);
    } else await env.DB.prepare('DELETE FROM challenge_members WHERE challenge_id=? AND user_id=?').bind(match[1], user.id).run();
    return json({ ok: true });
  }
  return fail('Route API inconnue.', 404);
}
