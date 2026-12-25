/**
 * Totul la un loc: `wrangler pages dev` cu D1 local (nimic din contul Cloudflare), două profiluri de
 * Chromium cu localStorage adevărat și service worker-ul site-ului.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium, type Browser } from '@playwright/test';

const PORT = 8791, SITE = `http://localhost:${PORT}`;
const loc = mkdtempSync(join(tmpdir(), 'sincronizare-'));
const site = join(loc, 'site'), stare = join(loc, 'stare');
let wrangler: ChildProcess | undefined, browser: Browser | undefined;
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
let jurnalServer = '';

before(async () => {
  mkdirSync(join(site, 'biblia'), { recursive: true });
  mkdirSync(join(site, 'api'));
  for (const f of ['index.html', 'biblia/index.html']) writeFileSync(join(site, f), '<!doctype html><title>probă</title>');
  writeFileSync(join(site, 'api/static.json'), '{}');
  writeFileSync(join(site, 'alt.json'), '{}');
  for (const f of ['sw.js', 'favicon.svg', 'pwa-192x192.png', 'pwa-512x512.png']) copyFileSync(join('public', f), join(site, f));
  writeFileSync(join(site, 'search-data.json'), '[]');
  await build({ entryPoints: ['src/lib/sincronizare.ts'], bundle: true, format: 'iife', globalName: 'S', outfile: join(site, 's.js') });
  const m = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'apologetica-sync', '--local', '-c', 'wrangler.d1.toml', '--persist-to', stare], { env, encoding: 'utf8' });
  assert.equal(m.status, 0, m.stdout + m.stderr);
  wrangler = spawn('node_modules/.bin/wrangler', ['pages', 'dev', site, '--port', String(PORT), '--compatibility-date', '2026-12-01',
    '--d1', 'DB=00000000-0000-0000-0000-000000000000', '--persist-to', stare], { env, detached: true });
  for (const f of [wrangler.stdout!, wrangler.stderr!]) f.on('data', (d) => { jurnalServer += d; });
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${SITE}/s.js`)).ok) break; } catch { /* încă pornește */ }
    assert.ok(i < 120 && wrangler.exitCode === null, jurnalServer);
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  if (wrangler?.pid && wrangler.exitCode === null) {
    const gata = new Promise((r) => wrangler!.once('exit', r));
    process.kill(-wrangler.pid, 'SIGTERM');
    await gata;
  }
  rmSync(loc, { recursive: true, force: true });
});

test('două browsere, server adevărat (local), service worker', async () => {
  const deschide = async () => {
    const p = await (await browser!.newContext()).newPage();
    await p.goto(SITE);
    await p.addScriptTag({ url: '/s.js' });
    return p;
  };
  const [a, b] = await Promise.all([deschide(), deschide()]);
  const S = (p: typeof a, f: string, ...x: unknown[]) => p.evaluate(([f, x]: any) => (window as any).S[f]({ memorie: localStorage }, ...x), [f, x]);

  const { cod } = await S(a, 'creeaza');
  await a.evaluate(() => {
    localStorage.jurnal = JSON.stringify(Array.from({ length: 250 }, (_, i) => ({ id: `e${i}`, capitol: `ioan/${1 + (i % 21)}`, data: '2027-01-02' })));
    localStorage.notite = JSON.stringify([{ id: 'n', capitol: 'ioan/1', deLa: { v: 1, o: 0 }, panaLa: { v: 1, o: 5 }, text: 'La', nota: 'șase', creat: '2027-01-02T08:00:00.000Z', modificat: '2027-01-02T08:00:00.000Z' }]);
  });
  const t = Date.now();
  assert.equal((await S(a, 'sincronizeaza')).ok, true);
  assert.equal((await S(b, 'leaga', cod.toLowerCase())).ok, true);
  assert.equal((await S(b, 'sincronizeaza')).ok, true);
  console.log(`  251 de înregistrări, trimise și primite: ${Date.now() - t} ms`);
  assert.deepEqual(await b.evaluate(() => [JSON.parse(localStorage.jurnal).length, JSON.parse(localStorage.notite)[0].nota]), [250, 'șase']);

  const cheia = await a.evaluate(async () => {
    const S = (window as any).S, t: number[] = [];
    for (let i = 0; i < 5; i++) { const x = performance.now(); await S.deriva(S.genereazaCod()); t.push(performance.now() - x); }
    return t.sort((x, y) => x - y)[2];
  });
  console.log(`  derivarea cheilor în Chromium, aici: ${cheia.toFixed(0)} ms`);

  // Taburi care sincronizează deodată: lacătul lasă unul singur
  const deodata = await a.evaluate(() => Promise.all([1, 2].map(() => (window as any).S.sincronizeaza({ memorie: localStorage }))));
  assert.deepEqual(deodata.map((r: any) => r.motiv ?? 'ok').sort(), ['in-curs', 'ok']);

  // /api/* trece pe lângă service worker; restul intră în cache ca până acum
  await a.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  await a.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(await a.evaluate(async () => (await fetch('/api/sync')).status), 405);
  await a.evaluate(async () => { await fetch('/api/static.json'); await fetch('/alt.json'); });
  await a.waitForFunction(async () => !!(await caches.match('/alt.json')));
  assert.equal(await a.evaluate(async () => !!(await caches.match('/api/static.json'))), false);
  assert.equal((await S(a, 'sincronizeaza')).ok, true);

  assert.equal((await S(a, 'stergeDePeServer')).ok, true);
  assert.equal((await S(b, 'sincronizeaza')).motiv, 'cod-sters');
  assert.equal((await fetch(`${SITE}/api/sync`, { method: 'PUT', headers: { Origin: 'https://altul.test' } })).status, 403);
  assert.ok(!jurnalServer.includes(cod), 'codul nu apare în jurnalul serverului');
});
