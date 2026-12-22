import { SECURITY_HEADERS, fail, json } from '../lib/http.js';
import { encoder, b64 } from '../lib/crypto.js';
import { currentUser } from '../lib/session.js';

export function publicBook(row) {
  let items = [];
  try { items = JSON.parse(row.items_json || '[]'); } catch { items = []; }
  return {
    id: row.id, title: row.title, category: row.category, items, hasPdf: !!row.pdf_key, published: !!row.published, updatedAt: row.updated_at,
    author: row.author || '', source: row.source || '', access: row.access || 'public', contentHash: row.content_hash || '',
  };
}
export async function contentHash(itemsJson) {
  return b64(await crypto.subtle.digest('SHA-256', encoder.encode(itemsJson)));
}
// Ouvrages avec leurs métadonnées. Si la migration de la phase 8 n'est pas encore passée,
// la bibliothèque continue de s'afficher sans elles.
export async function selectBooks(env, where = '', ...args) {
  const run = async (sql) => {
    const statement = env.DB.prepare(sql);
    return (await (args.length ? statement.bind(...args) : statement).all()).results || [];
  };
  try {
    return await run(`SELECT b.*, m.author, m.source, m.access, m.content_hash FROM books b LEFT JOIN book_meta m ON m.book_id=b.id ${where} ORDER BY b.updated_at DESC`);
  } catch (error) {
    if (!/no such table/i.test(String(error?.message))) throw error;
    return run(`SELECT b.* FROM books b ${where} ORDER BY b.updated_at DESC`);
  }
}
// Bibliothèque publiée. Les ouvrages « members » ne sont visibles qu'avec un compte.
export async function bookRoutes({ request, env, path, method }) {
  if (path === '/api/books' && method === 'GET') {
    const user = await currentUser(request, env);
    const books = (await selectBooks(env, 'WHERE b.published=1')).map(publicBook);
    return json({ ok: true, books: books.filter((b) => user || b.access !== 'members') });
  }
  const pdfMatch = path.match(/^\/api\/books\/([a-f0-9-]+)\/pdf$/i);
  if (pdfMatch && method === 'GET') {
    const [row] = await selectBooks(env, 'WHERE b.id=?', pdfMatch[1]);
    if (!row?.pdf_key || !row.published) return fail('PDF introuvable.', 404);
    if (row.access === 'members' && !(await currentUser(request, env))) return fail('Connexion requise pour cet ouvrage.', 401);
    const object = await env.FILES.get(row.pdf_key);
    if (!object) return fail('Fichier introuvable.', 404);
    return new Response(object.body, { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="noorhifz-livre.pdf"', 'cache-control': row.access === 'members' ? 'private, no-store' : 'private, max-age=3600', ...SECURITY_HEADERS } });
  }
  return null;
}
