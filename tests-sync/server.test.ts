import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { LIMITE, retea } from '../functions/api/sync';
import { server, type Server } from './ajutoare';

let s: Server;
before(async () => { s = await server(); });
after(() => s.inchide());
beforeEach(async () => {
  delete s.env.LIMITE_SYNC;
  await s.db.batch(['conturi', 'inregistrari', 'zile'].map((t) => s.db.prepare(`DELETE FROM ${t}`)));
});

const cheie = () => randomBytes(32).toString('base64url');
const id = () => randomBytes(16).toString('base64url');
async function cere(metoda: string, k: string, corp?: unknown, antet: Record<string, string> = {}) {
  const r = await s.fetch('/api/sync', {
    method: metoda, body: typeof corp === 'string' ? corp : corp && JSON.stringify(corp),
    headers: { Authorization: `Bearer ${k}`, ...(corp ? { 'Content-Type': 'application/json' } : {}), ...antet },
  } as RequestInit);
  assert.match(r.headers.get('Content-Type')!, /json/);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
  return { status: r.status, ...(await r.json() as any) };
}
const cont = async () => { const k = cheie(); assert.equal((await cere('PUT', k)).status, 200); return k; };
const trimite = (k: string, trimise: any[], cursor = 0) => cere('POST', k, { cursor, trimise });

test('creare, scriere, citire; scrie doar cine pleacă de la revizia curentă', async () => {
  const k = await cont(), a = id(), b = id();
  assert.equal((await cere('PUT', k)).status, 200, 'repetarea creării e fără efect');
  let r = await trimite(k, [{ id: a, baza: 0, date: 'AAAA' }, { id: b, baza: 0, date: 'BBBB' }]);
  assert.deepEqual(r.acceptate, [{ id: a, rev: 1 }, { id: b, rev: 2 }]);
  assert.deepEqual([r.inregistrari, r.cursor, r.maiSunt, r.refuz], [[], 2, false, undefined]);
  // Aceeași cerere încă o dată: nimic scris de două ori, iar ce e pe server se întoarce
  r = await trimite(k, [{ id: a, baza: 0, date: 'AAAA' }, { id: b, baza: 0, date: 'BBBB' }]);
  assert.deepEqual([r.acceptate, r.cursor], [[], 2]);
  assert.deepEqual(r.inregistrari, [{ id: a, rev: 1, date: 'AAAA' }, { id: b, rev: 2, date: 'BBBB' }]);
  // Una bună, una depășită
  r = await trimite(k, [{ id: b, baza: 1, date: 'XXXX' }, { id: a, baza: 1, date: 'CCCCCC' }], 2);
  assert.equal(r.acceptate.length, 1);
  assert.equal(r.acceptate[0].id, a);
  const tot = await trimite(k, []);
  assert.deepEqual(tot.inregistrari.map((x: any) => x.date), ['BBBB', 'CCCCCC']);
  const [c] = (await s.db.prepare('SELECT bucati, octeti, scrise FROM conturi').all()).results;
  assert.deepEqual(c, { bucati: 2, octeti: 10, scrise: 3 });
  assert.equal((await cere('POST', k, { cursor: 99, trimise: [] })).status, 409);
});

test('două dispozitive scriu deodată aceeași înregistrare: câștigă unul singur', async () => {
  const k = await cont(), a = id();
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => trimite(k, [{ id: a, baza: 0, date: `D${i}` }, { id: id(), baza: 0, date: 'E' }])));
  assert.equal(r.filter((x) => x.acceptate.some((y: any) => y.id === a)).length, 1);
  const tot = await trimite(k, []);
  assert.equal(tot.inregistrari.length, 13);
  assert.equal(new Set(tot.inregistrari.map((x: any) => x.rev)).size, 13);
});

test('paginile: după număr și după mărime, fără goluri și fără dubluri', async () => {
  const k = await cont(), ids = new Set<string>();
  for (let l = 0; l < 5; l++) {
    const lot = Array.from({ length: 100 }, () => ({ id: id(), baza: 0, date: 'A'.repeat(l === 4 ? 2500 : 40) }));
    lot.forEach((x) => ids.add(x.id));
    assert.equal((await trimite(k, lot, l * 100)).acceptate.length, 100);
  }
  const mare = { id: id(), baza: 0, date: 'A'.repeat(65_536) };
  ids.add(mare.id);
  // Un dispozitiv rămas mult în urmă care și scrie
  const r = await trimite(k, [mare], 0);
  assert.equal(r.acceptate.length, 1);
  assert.equal(r.maiSunt, true);
  const vazute: string[] = [];
  let cursor = 0, pagini = 0;
  for (let mai = true; mai; pagini++) {
    const p = await trimite(k, [], cursor);
    vazute.push(...p.inregistrari.map((x: any) => x.id));
    assert.ok(p.cursor > cursor);
    ({ cursor, maiSunt: mai } = p);
  }
  assert.equal(vazute.length, 501);
  assert.deepEqual(new Set(vazute), ids);
  assert.ok(pagini >= 3 && pagini <= 6, `${pagini} pagini`);
});

test('ștergerea: 410 pentru toți, și la recreare; conținutul dispare', async () => {
  const k = await cont();
  await trimite(k, [{ id: id(), baza: 0, date: 'A' }]);
  assert.equal((await cere('DELETE', k)).status, 200);
  assert.equal((await cere('DELETE', k)).status, 200);
  for (const r of [await trimite(k, []), await trimite(k, [{ id: id(), baza: 0, date: 'A' }]), await cere('PUT', k)]) assert.equal(r.status, 410);
  assert.equal((await s.db.prepare('SELECT count(*) n FROM inregistrari').first()).n, 0);
  assert.equal((await trimite(cheie(), [])).status, 404);
  assert.equal((await cere('DELETE', cheie())).status, 404);
  assert.equal((await s.db.prepare('SELECT count(*) n FROM conturi').first()).n, 1);
});

test('limitele: coduri pe rețea și pe zi, scrieri pe zi, mărimea contului', async () => {
  const din = (ip: string) => cere('PUT', cheie(), undefined, { 'CF-Connecting-IP': ip });
  s.limite({ creariRetea: 5 });
  const r = await Promise.all(Array.from({ length: 9 }, (_, i) => din(`10.0.0.${i}`)));
  assert.equal(r.filter((x) => x.status === 200).length, 5);
  assert.equal(r.filter((x) => x.status === 429).length, 4);
  assert.equal((await din('10.0.1.1')).status, 200);
  s.limite({ creariZi: 7 });
  assert.equal((await din('10.0.2.1')).status, 200);
  assert.equal((await din('10.0.3.1')).status, 429);
  assert.equal(retea('2a02:2f0e:0:1::5'), retea('2A02:2f0e:0000:ffff:1:2:3:4'));
  assert.equal(retea('2a02::1'), '2a02:0:0');

  s.limite({ scriseCont: 3 });
  const k = await cont();
  const [a, b] = [id(), id()];
  assert.equal((await trimite(k, [{ id: a, baza: 0, date: 'A' }, { id: b, baza: 0, date: 'A' }])).refuz, undefined);
  let x = await trimite(k, [{ id: a, baza: 1, date: 'B' }, { id: b, baza: 2, date: 'B' }]);
  assert.deepEqual([x.refuz, x.acceptate, x.inregistrari.length], ['cont', [], 2], 'citirea merge și când scrierea e oprită');
  assert.equal((await trimite(k, [{ id: a, baza: 1, date: 'B' }])).acceptate.length, 1);
  await s.db.prepare("UPDATE conturi SET zi = '2020-01-01'").run();
  assert.equal((await trimite(k, [{ id: b, baza: 2, date: 'B' }])).acceptate.length, 1, 'a doua zi se poate iar');

  s.limite({ bucati: 2 });
  x = await trimite(k, [{ id: id(), baza: 0, date: 'A' }]);
  assert.equal(x.refuz, 'plin');
  s.limite({ octeti: 5 });
  assert.equal((await trimite(k, [{ id: id(), baza: 0, date: 'AAAAAA' }])).refuz, 'plin');
  s.limite({ scriseZi: 1 });
  assert.equal((await trimite(await cont(), [{ id: id(), baza: 0, date: 'A' }])).refuz, 'site');
  s.limite({ scriseRetea: 1 });
  const acasa = { 'CF-Connecting-IP': '10.9.9.1' }, k2 = await cont();
  const una = () => ({ cursor: 0, trimise: [{ id: id(), baza: 0, date: 'A' }] });
  assert.equal((await cere('POST', k2, una(), acasa)).refuz, undefined);
  assert.equal((await cere('POST', k2, una(), acasa)).refuz, 'retea');
  assert.equal((await cere('POST', k2, una())).acceptate.length, 1, 'din altă rețea merge');
});

test('o singură rețea nu poate opri site-ul, iar limitele costă puțin', async () => {
  let citite = 0, scrise = 0;
  const DB = s.db;
  s.env.DB = { prepare: (q: string) => DB.prepare(q), batch: async (p: any) => {
    const r = await DB.batch(p);
    for (const x of r) { citite += x.meta.rows_read; scrise += x.meta.rows_written; }
    return r;
  } } as any;
  const cat = async (f: () => Promise<any>) => { citite = scrise = 0; const r = await f(); return { r, citite, scrise }; };
  const ip = { 'CF-Connecting-IP': '203.0.113.7' };
  const lot = (n = 100) => Array.from({ length: n }, () => ({ id: id(), baza: 0, date: 'A'.repeat(400) }));
  const post = (k: string, cursor: number, trimise: any[] = []) => cere('POST', k, { cursor, trimise }, ip);
  try {
    let total = 0, randuri = 0;
    const chei: string[] = [];
    for (let c = 0; c < 6; c++) {
      const k = cheie();
      assert.equal((await cere('PUT', k, undefined, ip)).status, 200);
      chei.push(k);
      for (let l = 0; l < 31; l++) {
        const x = await cat(() => post(k, 1e2 * l, lot()));
        total += x.r.acceptate.length;
        randuri += x.scrise;
        if (x.r.refuz) break;
      }
    }
    assert.equal(total, 4000);
    const altul = await cont();
    assert.equal((await trimite(altul, lot(1))).acceptate.length, 1, 'cititorul din altă rețea nu simte nimic');

    const intreaba = await cat(() => post(chei[0], 3000));
    const pagina = await cat(() => post(chei[0], 0));
    const una = await cat(() => trimite(altul, lot(1), 1));
    const rele = await cat(() => post(chei[0], 0, lot().map((x) => ({ ...x, baza: 9 }))));
    s.limite({ cereriRetea: 3 });
    const refuzata = await cat(async () => { await post(chei[0], 0); return post(chei[0], 0); });
    const oprita = await cat(() => post(chei[0], 0));
    assert.equal(refuzata.r.eroare, 'prea-multe-cereri');
    assert.equal((await post(chei[0], 3000)).status, 200, 'la zi fiind, răspunsul vine și peste limită');
    const nr = ({ citite, scrise }: any) => `${citite} citite, ${scrise} scrise`;
    console.log(`  rânduri D1: întrebare ${nr(intreaba)}; pagină de 200 ${nr(pagina)}; o înregistrare ${nr(una)}; 100 de baze greșite ${nr(rele)}; refuzată ${nr(oprita)}; 4000 de înregistrări ${randuri} scrise`);
    assert.ok(intreaba.citite < 10 && intreaba.scrise === 0);
    assert.ok(pagina.citite < 650);
    assert.ok(una.scrise <= 7);
    assert.ok(oprita.citite < 10 && oprita.scrise === 0);
    assert.ok(Math.max(rele.citite, pagina.citite) * LIMITE.cereriRetea < 5_000_000 / 3, 'o rețea nu ia nici o treime din citirile zilei');
  } finally { s.env.DB = DB; }
});

test('cererile greșite sunt refuzate înainte de baza de date, fără amănunte', async () => {
  const k = cheie(), DB = s.env.DB;
  s.env.DB = { prepare() { throw new Error('atinsă'); }, batch() { throw new Error('atinsă'); } } as any;
  try {
    const bun = { cursor: 0, trimise: [] as any[] };
    const cu = (t: object) => ({ cursor: 0, trimise: [{ id: id(), baza: 0, date: 'A', ...t }] });
    const dublu = cu({}).trimise[0];
    const cazuri: [number, string, string, unknown?, Record<string, string>?][] = [
      [405, 'GET', k], [401, 'POST', 'scurt', bun], [401, 'PUT', `${k}x`],
      [403, 'POST', k, bun, { Origin: 'https://altul.test' }], [403, 'PUT', k, undefined, { Origin: 'null' }],
      [415, 'POST', k, bun, { 'Content-Type': 'text/plain' }], [400, 'POST', k, '{'], [400, 'POST', k, 'null'], [400, 'POST', k, []],
      [400, 'POST', k, { cursor: -1, trimise: [] }], [400, 'POST', k, { cursor: '0', trimise: [] }], [400, 'POST', k, { cursor: 0 }],
      [400, 'POST', k, cu({ id: 'x' })], [400, 'POST', k, cu({ baza: 1.5 })], [400, 'POST', k, cu({ date: '' })], [400, 'POST', k, cu({ date: 'a b' })],
      [400, 'POST', k, cu({ date: 'A'.repeat(65_537) })], [400, 'POST', k, { cursor: 0, trimise: [dublu, dublu] }],
      [413, 'POST', k, { cursor: 0, trimise: Array.from({ length: 101 }, () => cu({}).trimise[0]) }], [413, 'POST', k, `"${'x'.repeat(262_144)}"`],
    ];
    for (const [status, metoda, c, corp, antet] of cazuri) {
      const r = await cere(metoda, c, corp, antet);
      assert.equal(r.status, status, `${metoda} ${JSON.stringify(corp)?.slice(0, 80)}`);
      assert.deepEqual(Object.keys(r).sort(), ['eroare', 'status', 'v']);
    }
    // Eroarea bazei de date: nimic despre ea în răspuns
    const scris: any[] = [], vechi = console.error;
    console.error = (...x) => { scris.push(x.join(' ')); };
    const r = await cere('POST', k, bun);
    console.error = vechi;
    assert.deepEqual(r, { status: 503, v: 1, eroare: 'indisponibil' });
    assert.ok(!scris.join().includes(k));
    s.env.DB = undefined;
    assert.equal((await cere('POST', k, bun)).status, 503);
  } finally { s.env.DB = DB; }
});

test('timpul de calcul al serverului, la cea mai mare cerere', async () => {
  // Baza de date nu intră în cei 10 ms ai planului gratuit; se măsoară tot restul
  const pagina = Array.from({ length: 200 }, (_, i) => ({ id: id(), rev: i + 1, date: 'A'.repeat(2000), nou: 0, capat: 200 }));
  const DB = s.env.DB, i: any = { bind: () => i };
  s.env.DB = { prepare: () => i, batch: async (p: any[]) => (p.length === 3 ? [[], [], [{ nr: 1, rev: 200, sters: 0, epoca: '', cereri: 1 }]]
    : [[], [], [], [{ rev: 300, sters: 0, scris: 1, ramase: 0 }], pagina, [{ rev: 200 }]]).map((results) => ({ results })) } as any;
  try {
    const k = cheie(), corp = JSON.stringify({ cursor: 0, trimise: Array.from({ length: 100 }, () => ({ id: id(), baza: 0, date: 'A'.repeat(2400) })) });
    const cat: number[] = [];
    for (let n = 0; n < 60; n++) {
      const t = process.cpuUsage();
      assert.equal((await cere('POST', k, corp)).status, 200);
      const d = process.cpuUsage(t);
      cat.push((d.user + d.system) / 1000);
    }
    cat.sort((a, b) => a - b);
    console.log(`  CPU server (cu tot cu testul): mediana ${cat[30].toFixed(1)} ms, p95 ${cat[57].toFixed(1)} ms`);
    assert.ok(cat[30] < 10);
  } finally { s.env.DB = DB; }
});
