import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { onRequest, type Mediu } from '../functions/api/sync';

export class Memorie {
  m = new Map<string, string>();
  /** Câte caractere încap */
  loc = Infinity;
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) {
    let total = v.length;
    for (const [c, x] of this.m) if (c !== k) total += x.length;
    if (total > this.loc) throw new DOMException('plin', 'QuotaExceededError');
    this.m.set(k, v);
  }
  removeItem(k: string) { this.m.delete(k); }
  json(k: string): any { return JSON.parse(this.getItem(k) ?? 'null'); }
  pune(k: string, v: unknown) { this.setItem(k, JSON.stringify(v)); }
}

/** Generator cu sămânță, ca o cădere să se poată repeta */
export function zaruri(samanta: number) {
  const r = () => {
    samanta = (samanta + 0x6d2b79f5) | 0;
    let t = Math.imul(samanta ^ (samanta >>> 15), 1 | samanta);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const intreg = (n: number) => Math.floor(r() * n);
  return { r, intreg, din: <T>(l: readonly T[]): T => l[intreg(l.length)] };
}

/** Funcția de pe server, chemată direct, peste un D1 local ținut în memorie */
export async function server() {
  const p = await getPlatformProxy<Mediu>({ configPath: 'wrangler.d1.toml', persist: false });
  const db: any = p.env.DB;
  const sql = readFileSync('migrations/0001_sincronizare.sql', 'utf8').replace(/--.*$/gm, '');
  for (const i of sql.split(';')) if (i.trim()) await db.prepare(i).run();
  const env: Mediu = { DB: db };
  let ip = 0;
  return {
    env, db, inchide: () => p.dispose(),
    limite(l: object) { env.LIMITE_SYNC = JSON.stringify(l); },
    /** Ca un browser aflat pe site; fiecare apel din altă rețea, dacă nu se cere alta */
    fetch: (async (adresa: string, init: RequestInit = {}) => {
      const h = new Headers(init.headers);
      if (!h.has('Origin')) h.set('Origin', 'https://site.test');
      if (!h.has('CF-Connecting-IP')) h.set('CF-Connecting-IP', `10.${(++ip >> 8) & 255}.${ip & 255}.1`);
      return onRequest({ request: new Request(new URL(adresa, 'https://site.test'), { ...init, headers: h }), env });
    }) as typeof fetch,
  };
}
export type Server = Awaited<ReturnType<typeof server>>;

const PORT = 8791;
const ID = readFileSync('wrangler.d1.toml', 'utf8').match(/^database_id = "(.+)"/m)![1];
export const SITE = `http://localhost:${PORT}`;

/** `wrangler pages dev` peste un folder, cu D1 local ținut în `stare`; nimic din contul Cloudflare */
export async function emulator(site: string, stare: string) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
  await assert.rejects(fetch(SITE), `portul ${PORT} e ocupat de altcineva`);
  const m = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'apologetica-sync', '--local', '-c', 'wrangler.d1.toml', '--persist-to', stare], { env, encoding: 'utf8' });
  assert.equal(m.status, 0, m.stdout + m.stderr);
  const w = spawn('node_modules/.bin/wrangler', ['pages', 'dev', site, '--port', String(PORT), '--compatibility-date', '2026-02-28', // ca proiectul Pages
    '--d1', `DB=${ID}`, '--persist-to', stare], { env, detached: true });
  let jurnal = '';
  for (const f of [w.stdout, w.stderr]) f.on('data', (d) => { jurnal += d; });
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${SITE}/sw.js`)).ok) break; } catch { /* încă pornește */ }
    assert.ok(i < 120 && w.exitCode === null, jurnal);
    await new Promise((r) => setTimeout(r, 250));
  }
  return {
    jurnal: () => jurnal,
    async inchide() {
      if (!w.pid || w.exitCode !== null || w.signalCode) return;
      const gata = new Promise((r) => w.once('exit', r));
      process.kill(-w.pid, 'SIGTERM');
      await gata;
    },
  };
}

const z = (n: number) => String(n).padStart(2, '0');
export const intrare = (id: string, i = 0) => ({ id, capitol: `ioan/${1 + (i % 21)}`, data: `2027-01-${z(1 + (i % 28))}` });
export const ora = (n: number) => new Date(Date.UTC(2027, 0, 1) + n * 60_000).toISOString();
export const notita = (id: string, nota: string | undefined, modificat: string, rest: object = {}) => ({
  id, capitol: 'ioan/1', deLa: { v: 1, o: 0 }, panaLa: { v: 1, o: 9 }, text: 'La început', ...(nota ? { nota } : {}), creat: ora(0), modificat, ...rest,
});
export const dupaId = (l: any[]) => [...(l ?? [])].sort((a, b) => (a.id < b.id ? -1 : 1));
