import { fail, json, readJson } from '../lib/http.js';
import { clearCookie, countAdmins, currentUser } from '../lib/session.js';

// Export et suppression du compte (RGPD).
export async function accountRoutes({ request, env, url, path, method }) {
  // --- Données personnelles : export et suppression du compte (RGPD) ---
  if (path === '/api/account/export' && method === 'GET') {
    const user = await currentUser(request, env);
    if (!user) return fail('Connexion requise.', 401);
    const account = await env.DB.prepare('SELECT id,email,role,created_at,google_sub FROM users WHERE id=?').bind(user.id).first();
    const row = await env.DB.prepare('SELECT progress_json,updated_at FROM user_progress WHERE user_id=?').bind(user.id).first();
    let progress = null;
    try { progress = row ? JSON.parse(row.progress_json) : null; } catch { progress = null; }
    let challenges = [];
    try {
      challenges = (await env.DB.prepare('SELECT c.title,c.surah,c.from_ayah,c.to_ayah,c.due,m.pseudo,m.shares,m.joined_at FROM challenge_members m JOIN challenges c ON c.id=m.challenge_id WHERE m.user_id=?').bind(user.id).all()).results || [];
    } catch { /* migration de la phase 8 pas encore appliquée */ }
    return json({ ok: true, export: { challenges, exportedAt: new Date().toISOString(), account: { id: account.id, email: account.email, role: account.role, createdAt: account.created_at, googleLinked: !!account.google_sub }, progress, progressUpdatedAt: row?.updated_at || null } });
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
  return null;
}
