import { sha256 } from './crypto.js';

// Limitation des tentatives (stockée dans D1). Les clés sont hachées : ni IP ni e-mail en clair.
export async function rateLimit(env, request, bucket, extra, limit, windowSec) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const key = `${bucket}:${(await sha256(`${ip}|${extra || ''}`)).slice(0, 24)}`;
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare('DELETE FROM auth_attempts WHERE k=? AND ts<?').bind(key, now - windowSec).run();
    // Comptage et ajout en une seule requête : deux appels simultanés ne peuvent pas dépasser la limite.
    const result = await env.DB.prepare('INSERT INTO auth_attempts (k,ts) SELECT ?,? WHERE (SELECT COUNT(*) FROM auth_attempts WHERE k=?) < ?').bind(key, now, key, limit).run();
    return result.meta.changes > 0;
  } catch (error) {
    console.error('Limitation de débit indisponible (schema.sql à rejouer ?) :', error?.message || error);
    return false; // en cas de panne, on refuse plutôt que de laisser passer
  }
}
export async function clearAttempts(env, request, bucket, extra) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const key = `${bucket}:${(await sha256(`${ip}|${extra || ''}`)).slice(0, 24)}`;
    await env.DB.prepare('DELETE FROM auth_attempts WHERE k=?').bind(key).run();
  } catch { /* ignoré */ }
}
