import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const ctl = { broken: false };
  const DB = {
    prepare(sql) {
      let args = [];
      const guard = () => { if (ctl.broken && sql.includes('auth_attempts')) throw new Error('D1 down'); };
      const s = {
        bind(...a) { args = a; return s; },
        async run() { guard(); return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
        async first() { guard(); return db.prepare(sql).get(...args) || null; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
      };
      return s;
    },
    async batch(list) { for (const s of list) await s.run(); },
  };
  const env = { DB, APP_ORIGIN: 'https://x.test' };
  const call = async (path, method = 'GET', body, cookie = '', ip = '1.2.3.4') => {
    const res = await worker.fetch(new Request('https://x.test' + path, { method, headers: { Origin: 'https://x.test', cookie, 'CF-Connecting-IP': ip }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: res.status, data: await res.json(), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
  };
  const register = () => call('/api/auth/register', 'POST', { email: 'a@b.fr', password: 'motdepasse123' });
  return { db, ctl, call, register, env };
}
const sid = (i) => 'abcdef0123456789' + i.toString(16).padStart(4, '0');

test('une progression ancienne est refusée', async () => {
  const { call, register } = setup();
  const { cookie } = await register();
  const put = (memorizedSurahs, updatedAt) => call('/api/progress', 'PUT', { progress: { memorizedSurahs, updatedAt } }, cookie);
  assert.equal((await put([1, 112], 2000)).status, 200);
  assert.equal((await put([], 1000)).status, 409);
  assert.deepEqual((await call('/api/progress', 'GET', null, cookie)).data.progress.memorizedSurahs, [1, 112]);
  assert.equal((await put([1], 2000)).status, 200);
  assert.equal((await put([1, 2], 3000)).status, 200);
});

test('tentatives de connexion limitées, y compris si D1 tombe', async () => {
  const { ctl, call, register } = setup();
  await register();
  const login = () => call('/api/auth/login', 'POST', { email: 'a@b.fr', password: 'faux' });
  const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await login()).status);
  assert.deepEqual(codes, [401, 401, 401, 401, 401, 401, 401, 401, 429, 429]);
  ctl.broken = true;
  assert.equal((await login()).status, 429);
});

test('suivi des visites : limité, IP tronquée, corps invalide', async () => {
  const { db, call } = setup();
  for (let i = 0; i < 80; i++) await call('/api/track', 'POST', { sid: sid(i) });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM visits').get().n, 60);
  assert.equal(db.prepare('SELECT DISTINCT ip FROM visits').get().ip, '1.2.3.0');
  await call('/api/track', 'POST', { sid: sid(999) }, '', '2001:db8:abcd:12::1');
  assert.equal(db.prepare('SELECT ip FROM visits WHERE sid=?').get(sid(999)).ip, '2001:db8:abcd::');
  assert.equal((await call('/api/track', 'POST', [1])).status, 400);
});

test('déconnexion de tous les appareils', async () => {
  const { call, register } = setup();
  const a = (await register()).cookie;
  const b = (await call('/api/auth/login', 'POST', { email: 'a@b.fr', password: 'motdepasse123' })).cookie;
  assert.equal((await call('/api/auth/logout-all', 'POST', null, a)).status, 200);
  assert.equal((await call('/api/auth/me', 'GET', null, b)).data.user, null);
});

test('routes : santé, bibliothèque, PDF publié, droits admin', async () => {
  const { db, call, register, env } = setup();
  env.FILES = { async get() { return { body: '%PDF-' }; } };
  assert.equal((await call('/api/health')).data.ok, true);
  const { cookie } = await register();
  assert.equal((await call('/api/admin/users', 'GET', null, cookie)).status, 403);
  db.prepare("UPDATE users SET role='admin'").run();
  assert.equal((await call('/api/admin/users', 'GET', null, cookie)).data.users.length, 1);
  assert.equal((await call('/api/admin/stats', 'GET', null, cookie)).status, 200);
  const id = (await call('/api/admin/books', 'POST', { title: 'T', items: ['a'], source: 'Édition test', published: true }, cookie)).data.book.id;
  assert.equal((await call('/api/books')).data.books.length, 1);
  db.prepare("UPDATE books SET pdf_key='k'").run();
  const pdf = await worker.fetch(new Request(`https://x.test/api/books/${id}/pdf`), env);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(pdf.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await call('/api/account/export', 'GET', null, cookie)).status, 200);
  assert.equal((await call('/api/inconnu')).status, 404);
});

test('écriture versionnée : conflit refusé, ancienne application sans perte', async () => {
  const { call, register } = setup();
  const { cookie } = await register();
  const put = (progress, baseRev) => call('/api/progress', 'PUT', { progress, baseRev }, cookie);
  const get = async () => (await call('/api/progress', 'GET', null, cookie)).data.progress;
  assert.equal((await put({ memorizedVerses: ['1:1'], goals: [{ id: 7, name: 'x', s: 1 }], updatedAt: 1000 }, 0)).status, 200);
  assert.equal((await put({ memorizedVerses: [] }, 0)).status, 409);
  assert.equal((await put({ memorizedVerses: ['1:2'], updatedAt: 2000 })).status, 200);
  const p = await get();
  assert.equal(p.rev, 2);
  assert.equal(p.goals[0].id, 7);
});

test('calendrier de révision : enregistré, nettoyé, conservé par une ancienne application', async () => {
  const { call, register } = setup();
  const { cookie } = await register();
  const put = (progress, baseRev) => call('/api/progress', 'PUT', { progress, baseRev }, cookie);
  const get = async () => (await call('/api/progress', 'GET', null, cookie)).data.progress;
  const srs = { '1:1': { b: 2, d: '2026-12-25', n: 2, l: 0, t: 1000, e: 2 }, '9999:1': { b: 1, d: '2026-12-25' }, '2:2': { b: 99, d: 'demain', n: 1 }, '3:3': { b: 99, d: '2026-12-30', n: -4, l: 2, t: 5, e: 7 } };
  const reviewLog = [{ t: 5, k: '1:1', g: 'g' }, { t: 6, k: 'x', g: 'g' }, { t: 7, k: '1:2', g: 'z' }, { t: 8, k: '1:2', g: 'f' }];
  assert.equal((await put({ memorizedVerses: ['1:1'], srs, reviewLog }, 0)).status, 200);
  const p = await get();
  assert.deepEqual(Object.keys(p.srs).sort(), ['1:1', '3:3']);          // clés invalides ou date illisible : refusées
  assert.deepEqual(p.srs['3:3'], { b: 7, d: '2026-12-30', n: 0, l: 2, t: 5, e: 2 });  // bornes appliquées
  assert.deepEqual(p.reviewLog.map((h) => h.t), [5, 8]);
  // Ancienne application (sans les nouveaux champs) : le calendrier n'est pas effacé.
  assert.equal((await put({ memorizedVerses: ['1:1', '1:2'] }, 1)).status, 200);
  const q = await get();
  assert.equal(q.srs['1:1'].b, 2); assert.equal(q.reviewLog.length, 2);
  // Un objet de taille absurde est tronqué et un texte à la place d'un objet est ignoré.
  assert.equal((await put({ srs: 'oups', reviewLog: 'oups' }, 2)).status, 200);
  const r = await get();
  assert.deepEqual(r.srs, {}); assert.deepEqual(r.reviewLog, []);
});
