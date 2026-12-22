import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

function setup(schema = read('schema.sql')) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const DB = {
    prepare(sql) {
      let args = [];
      const s = {
        bind(...a) { args = a; return s; },
        async run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
        async first() { return db.prepare(sql).get(...args) || null; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
      };
      return s;
    },
    async batch(list) { for (const s of list) await s.run(); },
  };
  const env = { DB, APP_ORIGIN: 'https://x.test', FILES: { async get() { return { body: '%PDF-' }; }, async delete() {} } };
  let n = 0;
  const call = async (path, method = 'GET', body, cookie = '') => {
    const res = await worker.fetch(new Request('https://x.test' + path, { method, headers: { Origin: 'https://x.test', cookie, 'CF-Connecting-IP': '9.9.9.9' }, body: body ? JSON.stringify(body) : undefined }), env);
    const type = res.headers.get('content-type') || '';
    return { status: res.status, data: type.includes('json') ? await res.json() : null, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
  };
  const user = async () => (await call('/api/auth/register', 'POST', { email: `u${++n}@b.fr`, password: 'motdepasse123' })).cookie;
  return { db, call, user };
}

test('bibliothèque : pas de publication sans source, accès réservé respecté', async () => {
  const { db, call, user } = setup();
  const admin = await user();
  db.prepare("UPDATE users SET role='admin'").run();
  const add = (extra) => call('/api/admin/books', 'POST', { title: 'T', items: ['نص'], ...extra }, admin);
  assert.equal((await add({ published: true })).status, 400);
  assert.equal((await add({ items: [{ a: 1 }] })).status, 400);
  const draft = (await add({ published: false })).data.book;
  assert.equal((await call(`/api/admin/books/${draft.id}/publish`, 'PATCH', { published: true }, admin)).status, 400);
  assert.equal((await call(`/api/admin/books/${draft.id}/meta`, 'PATCH', { source: 'Édition X', author: 'A', access: 'members' }, admin)).status, 200);
  assert.equal((await call(`/api/admin/books/${draft.id}/publish`, 'PATCH', { published: true }, admin)).status, 200);
  assert.equal((await call(`/api/admin/books/${draft.id}/meta`, 'PATCH', { source: '' }, admin)).status, 400);
  db.prepare("UPDATE books SET pdf_key='k'").run();
  assert.equal((await call('/api/books')).data.books.length, 0);
  assert.equal((await call(`/api/books/${draft.id}/pdf`)).status, 401);
  const reader = await user();
  const [book] = (await call('/api/books', 'GET', null, reader)).data.books;
  assert.equal(book.source, 'Édition X');
  assert.equal(book.contentHash.length, 43);
  assert.equal((await call(`/api/books/${draft.id}/pdf`, 'GET', null, reader)).status, 200);
});

test('bibliothèque : lisible avant la migration de la phase 8', async () => {
  const { db, call } = setup(read('schema.sql').split('-- Phase 8')[0]);
  db.prepare("INSERT INTO books (id,title,items_json,published) VALUES ('1','Ancien','[\"a\"]',1)").run();
  const { books } = (await call('/api/books')).data;
  assert.equal(books[0].title, 'Ancien');
  assert.equal(books[0].access, 'public');
});

test('défis : confidentialité, progression, droits, suppression du compte', async () => {
  const { db, call, user } = setup();
  const a = await user(), b = await user(), c = await user();
  assert.equal((await call('/api/challenges')).status, 401);
  const base = { title: 'Al-Ikhlas', surah: 112, from: 1, to: 4, pseudo: 'Amine', shares: true };
  assert.equal((await call('/api/challenges', 'POST', { ...base, to: 5 }, a)).status, 400);
  assert.equal((await call('/api/challenges', 'POST', { ...base, pseudo: 'a@b.fr' }, a)).status, 400);
  const { code } = (await call('/api/challenges', 'POST', base, a)).data;
  assert.equal((await call('/api/challenges/join', 'POST', { code: 'ZZZZZZZZ', pseudo: 'x' }, b)).status, 404);
  assert.equal((await call('/api/challenges/join', 'POST', { code: code.toLowerCase(), pseudo: 'Bilal' }, b)).status, 200);
  await call('/api/progress', 'PUT', { progress: { memorizedVerses: ['112:1', '112:2', '2:1'] } }, a);
  await call('/api/progress', 'PUT', { progress: { memorizedSurahs: [112] } }, b);
  const list = async (cookie) => (await call('/api/challenges', 'GET', null, cookie)).data.challenges;
  const [forA] = await list(a);
  assert.deepEqual(forA.members.map((m) => [m.pseudo, m.known]), [['Amine', 2], ['Bilal', null]]); // Bilal ne partage pas
  assert.doesNotMatch(JSON.stringify(forA), /@b\.fr/);
  assert.equal((await list(b))[0].members[1].known, 4); // chacun voit son propre chiffre
  assert.equal((await list(c)).length, 0);
  assert.equal((await call(`/api/challenges/${forA.id}`, 'PATCH', { shares: true }, c)).status, 404);
  await call(`/api/challenges/${forA.id}`, 'DELETE', null, c);
  assert.equal((await list(a))[0].members.length, 2);
  assert.equal((await call('/api/account/export', 'GET', null, b)).data.export.challenges[0].pseudo, 'Bilal');
  assert.equal((await call('/api/account', 'DELETE', { confirm: 'SUPPRIMER' }, a)).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM challenges').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM challenge_members').get().n, 0);
});

test('migration de la phase 8 : applicable deux fois et réversible', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql').split('-- Phase 8')[0]);
  const count = () => db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('book_meta','challenges','challenge_members')").get().n;
  db.exec(read('migrations/2026-12-phase8.sql'));
  db.exec(read('migrations/2026-12-phase8.sql'));
  assert.equal(count(), 3);
  db.exec(read('migrations/2026-12-phase8.down.sql'));
  assert.equal(count(), 0);
});
