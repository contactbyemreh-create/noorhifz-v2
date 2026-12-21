import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../public/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const sw = read('sw.js');
const shell = JSON.parse(sw.match(/const SHELL_FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'));

test('hors ligne : fichiers annoncés présents, scripts de la page tous inclus', () => {
  for (const file of shell) {
    if (file === '/') continue;
    const path = /\.[a-z0-9]+$/i.test(file) ? file : `${file}.html`;
    assert.ok(fs.existsSync(new URL(`.${path}`, root)), file);
  }
  for (const [, src] of read('index.html').matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)) assert.ok(shell.includes(src), src);
});
test('mêmes noms de caches dans sw.js et dans le téléchargement', () => {
  const page = read('js/25-hors-ligne.js');
  for (const name of ['noorhifz-data-v1', 'noorhifz-audio-v1']) { assert.ok(sw.includes(`'${name}'`)); assert.ok(page.includes(`'${name}'`)); }
});

test('audio téléchargé : réponses partielles correctes', async () => {
  const stored = new Response(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), { headers: { 'content-type': 'audio/mpeg' } });
  const ctx = vm.createContext({ self: { addEventListener() {} }, caches: { open: async () => ({ match: async () => stored.clone() }) }, fetch, Response, Request, URL, Blob, Promise, setTimeout });
  vm.runInContext(sw, ctx);
  const get = (range) => ctx.audioFromCache(new Request('https://everyayah.com/a.mp3', { headers: range ? { range } : {} }));
  const part = await get('bytes=2-5');
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 2-5/10');
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [2, 3, 4, 5]);
  assert.equal((await get('bytes=0-')).headers.get('content-length'), '10');
  assert.equal((await get('bytes=20-')).status, 416);
  assert.equal((await get('')).status, 200);
});
