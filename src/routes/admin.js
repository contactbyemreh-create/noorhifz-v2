import { fail, json, readJson } from '../lib/http.js';
import { countAdmins, requireAdmin } from '../lib/session.js';
import { contentHash, publicBook, selectBooks } from './books.js';

const clean = (value, max) => String(value ?? '').trim().slice(0, max);
// Un ouvrage n'est publié que si sa provenance est indiquée.
const NO_SOURCE = 'Indiquez la source de l’ouvrage (édition, éditeur ou adresse) avant de le publier.';
async function saveMeta(env, id, meta) {
  await env.DB.prepare(`INSERT INTO book_meta (book_id,author,source,access,content_hash) VALUES (?,?,?,?,?)
    ON CONFLICT(book_id) DO UPDATE SET author=excluded.author, source=excluded.source, access=excluded.access, content_hash=excluded.content_hash`)
    .bind(id, meta.author, meta.source, meta.access, meta.contentHash).run();
}

// Utilisateurs et livres (administrateur).
export async function adminRoutes({ request, env, url, path, method }) {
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
      return json({ ok: true, books: (await selectBooks(env)).map(publicBook) });
    }
    if (path === '/api/admin/books' && method === 'POST') {
      let body;
      try { body = await readJson(request, 1_000_000); } catch { return fail('Données invalides ou trop volumineuses.'); }
      const title = String(body.title || '').trim().slice(0, 180);
      const category = String(body.category || 'Mémorisation').trim().slice(0, 80);
      if (!title || !Array.isArray(body.items) || !body.items.length || body.items.length > 5000) return fail('Titre et liste de textes valides requis.');
      if (!body.items.every((item) => typeof item === 'string' && item.trim() && item.length <= 8000)) return fail('Chaque passage doit être un texte non vide (8 000 caractères au plus).');
      const meta = { author: clean(body.author, 160), source: clean(body.source, 500), access: body.access === 'members' ? 'members' : 'public' };
      if (body.published && !meta.source) return fail(NO_SOURCE);
      const id = crypto.randomUUID();
      await env.DB.prepare('INSERT INTO books (id,title,category,items_json,published,created_by) VALUES (?,?,?,?,?,?)').bind(id, title, category, JSON.stringify(body.items), body.published ? 1 : 0, admin.id).run();
      try { await saveMeta(env, id, { ...meta, contentHash: await contentHash(JSON.stringify(body.items)) }); }
      catch (error) { await env.DB.prepare('DELETE FROM books WHERE id=?').bind(id).run(); throw error; }
      const [row] = await selectBooks(env, 'WHERE b.id=?', id);
      return json({ ok: true, book: publicBook(row) }, 201);
    }
    const bookMatch = path.match(/^\/api\/admin\/books\/([a-f0-9-]+)(?:\/(publish|pdf|meta))?$/i);
    if (bookMatch) {
      const [, id, action] = bookMatch;
      const [row] = await selectBooks(env, 'WHERE b.id=?', id);
      if (!row) return fail('Livre introuvable.', 404);
      if (action === 'meta' && method === 'PATCH') {
        let body; try { body = await readJson(request, 12000); } catch { return fail('Données invalides.'); }
        const meta = { author: clean(body.author, 160), source: clean(body.source, 500), access: body.access === 'members' ? 'members' : 'public' };
        if (row.published && !meta.source) return fail(NO_SOURCE);
        // L'empreinte reste celle du texte importé : elle n'est créée que si elle manque.
        await saveMeta(env, id, { ...meta, contentHash: row.content_hash || await contentHash(row.items_json) });
        return json({ ok: true });
      }
      if (action === 'publish' && method === 'PATCH') {
        let body; try { body = await readJson(request, 12000); } catch { return fail('Données invalides.'); }
        if (body.published && !row.source) return fail(NO_SOURCE);
        await env.DB.prepare("UPDATE books SET published=?,updated_at=datetime('now') WHERE id=?").bind(body.published ? 1 : 0, id).run();
        return json({ ok: true });
      }
      if (action === 'pdf' && method === 'PUT') {
        const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (type !== 'application/pdf') return fail('Seuls les fichiers PDF sont acceptés.', 415);
        const max = Math.min(20 * 1024 * 1024, Number(env.MAX_PDF_BYTES || 20 * 1024 * 1024));
        if (Number(request.headers.get('content-length') || 0) > max) return fail('PDF vide ou supérieur à 20 Mo.', 413);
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
  return null;
}
