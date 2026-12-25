import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ascundeId, canonic, creeaza, cripteaza, deconecteaza, deriva, leaga, sincronizeaza, stare, stergeDePeServer, type Optiuni } from '../src/lib/sincronizare';
import { dupaId, intrare, Memorie, notita, ora, server, zaruri, type Server } from './ajutoare';

let s: Server;
before(async () => { s = await server(); });
after(() => s.inchide());
beforeEach(() => { delete s.env.LIMITE_SYNC; });

const dispozitiv = (rest: Partial<Optiuni> = {}) => ({ memorie: new Memorie(), fetch: s.fetch, ...rest }) as Optiuni & { memorie: Memorie };
async function pereche(n = 2) {
  const d = Array.from({ length: n }, () => dispozitiv());
  const r = await creeaza(d[0]);
  assert.ok(r.ok);
  for (const x of d.slice(1)) assert.deepEqual(await leaga(x, r.cod.toLowerCase()), { ok: true, cod: r.cod });
  return { d, cod: r.cod };
}
const bine = async (o: Optiuni) => { const r = await sincronizeaza(o); assert.ok(r.ok, JSON.stringify(r)); return r; };
const date = (o: { memorie: Memorie }) => canonic({
  j: dupaId(o.memorie.json('jurnal')), n: dupaId(o.memorie.json('notite')), u: o.memorie.json('ultima-citire'),
});
const texte = (o: { memorie: Memorie }) => (o.memorie.json('notite') ?? []).filter((n: any) => !n.sters).map((n: any) => n.nota).sort();

test('dus-întors: jurnal, notițe, „Continuă”, ștergeri, câmpuri necunoscute', async () => {
  const { d: [a, b], cod } = await pereche();
  a.memorie.pune('jurnal', [intrare('m:ioan/1:2027-01-01'), { ...intrare('x', 1), viitor: { a: [1] } }]);
  a.memorie.pune('notite', [notita('n1', 'șțăîâ „bun”', ora(1), { culoare: 'aur' })]);
  a.memorie.pune('ultima-citire', { cale: '/biblia/nt/ioan/2', nume: 'Ioan 2', la: '2026-12-20T08:00:00.000Z' });
  b.memorie.pune('jurnal', [intrare('y', 2)]);
  b.memorie.pune('ultima-citire', { cale: '/biblia/nt/ioan/3', nume: 'Ioan 3' });
  await bine(a); await bine(b); await bine(a);
  assert.equal(date(a), date(b));
  assert.equal(b.memorie.json('jurnal').length, 3);
  assert.deepEqual(b.memorie.json('jurnal').find((e: any) => e.id === 'x').viitor, { a: [1] });
  assert.equal(b.memorie.json('ultima-citire').nume, 'Ioan 2');

  // Fără schimbări, nu se scrie și nu se trimite nimic
  const inainte = JSON.stringify([...a.memorie.m]);
  const r = await bine(a);
  assert.deepEqual([r.schimbat, r.primite, r.trimise], [false, 0, 0]);
  assert.equal(JSON.stringify([...a.memorie.m]), inainte);

  // Șters pe b, marcat din nou în aceeași zi pe a
  b.memorie.pune('jurnal', b.memorie.json('jurnal').map((e: any) => (e.id === 'x' ? { ...e, sters: true } : e)));
  a.memorie.pune('jurnal', [...a.memorie.json('jurnal'), { ...intrare('x', 1), id: 'x2' }]);
  await bine(b); await bine(a); await bine(b);
  assert.equal(date(a), date(b));
  assert.deepEqual(a.memorie.json('jurnal').filter((e: any) => e.id.startsWith('x')).map((e: any) => !!e.sters).sort(), [false, true]);

  // Pe server nu se vede nici codul, nici vreun text
  const tot = JSON.stringify([(await s.db.prepare('SELECT * FROM conturi').all()).results, (await s.db.prepare('SELECT * FROM inregistrari').all()).results]);
  for (const secret of [cod, cod.toLowerCase(), 'ioan', 'bun', 'm:']) assert.ok(!tot.includes(secret), secret);
});

test('aceeași notiță scrisă pe două dispozitive: ambele texte, peste tot', async () => {
  const { d: [a, b, c] } = await pereche(3);
  a.memorie.pune('notite', [notita('n', 'vechi', ora(1))]);
  await bine(a); await bine(b); await bine(c);
  a.memorie.pune('notite', [notita('n', 'telefon', ora(2))]);
  b.memorie.pune('notite', [notita('n', 'laptop', ora(3))]);
  c.memorie.pune('notite', [notita('n', 'vechi', ora(4), { trimis: ora(4) })]);
  for (const x of [c, a, b, a, c, b, a]) await bine(x);
  assert.equal(date(a), date(b));
  assert.equal(date(a), date(c));
  assert.deepEqual(texte(a), ['laptop', 'telefon']);
});

test('„trimisă în Obsidian” nu bate niciodată o schimbare adevărată făcută fără internet', async () => {
  for (const [ce, schimba] of [
    ['text nou', (n: any) => ({ ...n, nota: 'scris offline', modificat: ora(5) })],
    ['text șters', ({ nota: _, ...n }: any) => ({ ...n, modificat: ora(5) })],
    ['notiță ștearsă', (n: any) => ({ ...n, sters: true, modificat: ora(5) })],
  ] as const) {
    for (const marcajulIntai of [true, false]) {
      const { d: [a, b] } = await pereche();
      a.memorie.pune('notite', [notita('n', 'vechi', ora(1))]);
      await bine(a); await bine(b);
      // Marcajul e mai nou decât schimbarea, oricare ajunge întâi pe server
      a.memorie.pune('notite', a.memorie.json('notite').map((n: any) => ({ ...n, trimis: ora(9), modificat: ora(9) })));
      b.memorie.pune('notite', b.memorie.json('notite').map(schimba));
      for (const x of marcajulIntai ? [a, b, a, b] : [b, a, b, a]) await bine(x);
      const [n, ...altele] = a.memorie.json('notite');
      const caz = `${ce}, ${marcajulIntai}`;
      assert.equal(date(a), date(b), caz);
      assert.deepEqual([altele.length, n.nota, !!n.sters], [0, ce === 'text nou' ? 'scris offline' : ce === 'text șters' ? undefined : 'vechi', ce === 'notiță ștearsă'], caz);
      // Ce s-a schimbat rămâne de trimis
      assert.ok(!n.trimis || Date.parse(n.trimis) < Date.parse(n.modificat), caz);
    }
  }
});

test('citire ștearsă pe alt dispozitiv: `citite` o urmează, deci nu învie', async () => {
  const { d: [a, b] } = await pereche();
  const ziua = { ...intrare('x', 1), data: '2027-01-05' };
  a.memorie.pune('jurnal', [ziua, { ...ziua, id: 'v', data: '2027-01-02' }]);
  await bine(a); await bine(b);
  assert.deepEqual(b.memorie.json('citite'), { [ziua.capitol]: '2027-01-05' });
  a.memorie.pune('jurnal', a.memorie.json('jurnal').map((e: any) => (e.id === 'x' ? { ...e, sters: true } : e)));
  b.memorie.pune('citite', { ...b.memorie.json('citite'), 'marcu/1': '2026-12-01' }); // pus de o pagină veche
  await bine(a); await bine(b);
  assert.deepEqual(b.memorie.json('citite'), { [ziua.capitol]: '2027-01-02', 'marcu/1': '2026-12-01' });
});

test('răspuns pierdut după ce serverul a scris: fără dubluri și fără conflict închipuit', async () => {
  const { d: [a, b] } = await pereche();
  a.memorie.pune('notite', [notita('n', 'unu', ora(1))]);
  await bine(a);
  a.memorie.pune('notite', [notita('n', 'doi', ora(2))]);
  a.memorie.pune('jurnal', [intrare('j')]);
  const pierde: Optiuni = { ...a, fetch: (async (u: any, i: any) => { await s.fetch(u, i); throw new TypeError('rețea'); }) as any };
  assert.deepEqual((await sincronizeaza(pierde)) as any, { ok: false, motiv: 'fara-retea', schimbat: false, primite: 0, trimise: 0, preaMari: [] });
  a.memorie.pune('notite', [notita('n', 'trei', ora(3))]);
  await bine(a); await bine(b);
  assert.deepEqual(texte(b), ['trei']);
  assert.equal(b.memorie.json('jurnal').length, 1);

  // Crearea cu răspuns pierdut păstrează codul
  const x = dispozitiv();
  assert.equal((await creeaza({ ...x, fetch: pierde.fetch })).ok, false);
  const cod = stare(x.memorie)!.cod!;
  assert.deepEqual(await creeaza(x), { ok: true, cod });
});

test('mai multe înregistrări decât încap într-o cerere; o oprire la mijloc se reia', async () => {
  const { d: [a, b] } = await pereche();
  a.memorie.pune('jurnal', Array.from({ length: 730 }, (_, i) => intrare(`e${i}`, i)));
  a.memorie.pune('notite', [
    ...Array.from({ length: 12 }, (_, i) => notita(`n${i}`, String.fromCharCode(97 + i).repeat(30_000), ora(i))), notita('urias', 'x'.repeat(60_000), ora(1)),
  ]);
  let ramase = 3;
  const cade = (async (u: any, i: any) => { if (!ramase--) throw new TypeError('rețea'); return s.fetch(u, i); }) as any;
  const r1 = await sincronizeaza({ ...a, fetch: cade });
  assert.ok(!r1.ok && r1.trimise! > 0);
  assert.deepEqual((await bine(a)).preaMari, ['urias']);
  ramase = 2;
  assert.equal((await sincronizeaza({ ...b, fetch: cade })).ok, false);
  assert.ok(b.memorie.json('jurnal').length > 0, 'ce a venit înainte de cădere rămâne');
  await bine(b);
  assert.equal(b.memorie.json('jurnal').length, 730);
  assert.equal(b.memorie.json('notite').length, 12);
  assert.equal(canonic(dupaId(a.memorie.json('jurnal'))), canonic(dupaId(b.memorie.json('jurnal'))));
});

test('memorie plină: nimic pierdut, iar după eliberare se continuă', async () => {
  const { d: [a, b] } = await pereche();
  a.memorie.pune('jurnal', Array.from({ length: 150 }, (_, i) => intrare(`e${i}`, i)));
  a.memorie.pune('notite', [notita('a', 'de pe a', ora(1))]);
  await bine(a);
  b.memorie.pune('notite', [notita('b', 'de pe b', ora(1))]);
  // Orice prag: date care nu încap, sau date care încap, dar starea nu
  for (let loc = 600; loc < 26_000; loc += 900) {
    b.memorie.loc = loc;
    const r = await sincronizeaza(b);
    if (!r.ok) assert.equal(r.motiv, 'memorie-plina');
    assert.ok(texte(b).includes('de pe b'));
  }
  b.memorie.loc = Infinity;
  await bine(b); await bine(a);
  assert.equal(date(a), date(b));
  assert.deepEqual(texte(a), ['de pe a', 'de pe b']);
});

test('alt tab scrie în timpul cererii: nimic nu se suprascrie', async () => {
  const { d: [a, b] } = await pereche();
  b.memorie.pune('jurnal', [intrare('b')]);
  await bine(b);
  a.memorie.pune('notite', [notita('n', 'înainte', ora(1))]);
  let o_data = true;
  const cu = { ...a, fetch: (async (u: any, i: any) => {
    const r = await s.fetch(u, i);
    if (o_data) {
      o_data = false;
      a.memorie.pune('jurnal', [intrare('alt-tab')]);
      a.memorie.pune('notite', [notita('n', 'înainte și după', ora(2))]);
    }
    return r;
  }) as any };
  await bine(cu); await bine(b);
  assert.equal(date(a), date(b));
  assert.deepEqual(texte(b), ['înainte și după']);
  assert.equal(b.memorie.json('jurnal').length, 2);

  // Codul scos în timpul cererii: sincronizarea se oprește și nu-l pune la loc
  const scos = { ...a, fetch: (async (u: any, i: any) => { const r = await s.fetch(u, i); deconecteaza(a.memorie); return r; }) as any };
  assert.equal(((await sincronizeaza(scos)) as any).motiv, 'oprit');
  assert.equal(stare(a.memorie), null);
  // Două taburi deodată pe aceeași memorie
  b.memorie.pune('jurnal', [...b.memorie.json('jurnal'), intrare('c')]);
  await Promise.all([bine(b), bine(b), bine(b)]);
  assert.equal(b.memorie.json('jurnal').length, 3);
});

test('răspunsuri ciudate: HTML cu status 200, JSON străin, eroare de server', async () => {
  const { d: [a] } = await pereche();
  a.memorie.pune('jurnal', [intrare('a')]);
  const inainte = JSON.stringify([...a.memorie.m]);
  const cu = (corp: string, tip: string, status = 200) => ({ ...a, fetch: (async () => new Response(corp, { status, headers: { 'Content-Type': tip } })) as any });
  for (const [o, motiv] of [
    [cu('<!doctype html>', 'text/html'), 'raspuns-ciudat'], [cu('<!doctype html>', 'application/json'), 'raspuns-ciudat'],
    [cu('{}', 'application/json'), 'raspuns-ciudat'], [cu('{"v":1}', 'application/json'), 'raspuns-ciudat'],
    [cu('lipsă', 'text/html', 404), 'raspuns-ciudat'], [cu('x', 'text/html', 502), 'server'], [cu('{"v":1,"eroare":"x"}', 'application/json', 503), 'server'],
  ] as const) {
    assert.equal(((await sincronizeaza(o)) as any).motiv, motiv);
    assert.equal(JSON.stringify([...a.memorie.m]), inainte);
  }
  const x = dispozitiv();
  assert.equal(((await leaga({ ...x, fetch: cu('<html>', 'text/html').fetch }, 'K7QM4XTR9WBDHN2F')) as any).motiv, 'raspuns-ciudat');
  assert.equal(((await leaga(x, 'K7QM4XTR9WBDHN2F')) as any).motiv, 'cod-necunoscut');
  assert.equal(((await leaga(x, 'K7QM')) as any).motiv, 'cod-gresit');
  assert.equal(stare(x.memorie), null);
  assert.equal(((await sincronizeaza(x)) as any).motiv, 'fara-cod');
});

test('cod șters: celălalt dispozitiv se oprește, își păstrează datele și nu recreează nimic', async () => {
  const { d: [a, b] } = await pereche();
  a.memorie.pune('jurnal', [intrare('a')]);
  await bine(a); await bine(b);
  assert.deepEqual(await stergeDePeServer(a), { ok: true });
  assert.equal(((await sincronizeaza(b)) as any).motiv, 'cod-sters');
  assert.equal(b.memorie.json('jurnal').length, 1);
  assert.deepEqual(stare(b.memorie), { cod: undefined, oprit: true, inCreare: false });
  let cereri = 0;
  assert.equal(((await sincronizeaza({ ...b, fetch: (async () => { cereri++; }) as any })) as any).motiv, 'cod-sters');
  assert.equal(cereri, 0);
  // Un cod nou, cerut anume, pornește cu datele de aici
  const r = await creeaza(b);
  assert.ok(r.ok);
  await bine(b);
  assert.ok((await leaga(a, r.cod)).ok);
  await bine(a);
  assert.equal(date(a), date(b));
});

test('memorie golită pe jumătate, bază de date dată înapoi, limită de scriere', async () => {
  const { d: [a, b] } = await pereche();
  a.memorie.pune('jurnal', Array.from({ length: 5 }, (_, i) => intrare(`e${i}`, i)));
  a.memorie.pune('notite', [notita('n', 'text', ora(1))]);
  await bine(a); await bine(b);
  b.memorie.removeItem('jurnal');
  await bine(b);
  assert.equal(date(a), date(b));

  await s.db.prepare('DELETE FROM inregistrari WHERE rev > 2 AND cont = (SELECT max(nr) FROM conturi)').run();
  await s.db.prepare('UPDATE conturi SET rev = 2 WHERE nr = (SELECT max(nr) FROM conturi)').run();
  await bine(a);
  const c = dispozitiv();
  await leaga(c, stare(a.memorie)!.cod!);
  await bine(c);
  assert.equal(date(a), date(c));

  s.limite({ scriseCont: 0 });
  a.memorie.pune('jurnal', [...a.memorie.json('jurnal'), intrare('nou')]);
  assert.equal(((await sincronizeaza(a)) as any).motiv, 'limita-cont');
  delete s.env.LIMITE_SYNC;
  await bine(a); await bine(b);
  assert.equal(date(a), date(b));
});

test('baza dată înapoi și scrisă apoi de alt dispozitiv: după schimbarea epocii, toate ajung la fel', async () => {
  const { d: [a, b] } = await pereche();
  a.memorie.pune('jurnal', [intrare('vechi')]);
  await bine(a); await bine(b);
  const nr = (await s.db.prepare('SELECT max(nr) AS n FROM conturi').first()).n;
  a.memorie.pune('jurnal', [intrare('vechi'), intrare('a1', 1), intrare('a2', 2)]);
  a.memorie.pune('notite', [notita('n', 'doar pe a', ora(1))]);
  await bine(a);
  await s.db.prepare('DELETE FROM inregistrari WHERE cont = ? AND rev > 1').bind(nr).run();
  await s.db.prepare('UPDATE conturi SET rev = 1 WHERE nr = ?').bind(nr).run();
  // b scrie peste reviziile pierdute: cursorul lui a pare din nou bun
  b.memorie.pune('jurnal', [...b.memorie.json('jurnal'), ...[3, 4, 5, 6].map((i) => intrare(`b${i}`, i))]);
  await bine(b); await bine(a); await bine(b);
  assert.notEqual(date(a), date(b), 'singure nu-și dau seama');
  await s.db.prepare(/UPDATE conturi SET epoca = [^"]+/.exec(readFileSync('CLAUDE.md', 'utf8'))![0]).run();
  await bine(a); await bine(b); await bine(a);
  assert.equal(date(a), date(b));
  assert.equal(a.memorie.json('jurnal').length, 7);
  assert.deepEqual(texte(b), ['doar pe a']);
  // De aici înainte, nimic de refăcut
  const r = await bine(a);
  assert.deepEqual([r.primite, r.trimise], [0, 0]);
});

test('serverul întoarce o variantă mai veche a unei notițe: textul nou rămâne; anularea și ștergerea trec', async () => {
  const { d: [a, b] } = await pereche();
  const nr = (await s.db.prepare('SELECT max(nr) AS n FROM conturi').first()).n;
  a.memorie.pune('notite', [notita('n', 'vechi', ora(1))]);
  await bine(a);
  const { date: plic } = await s.db.prepare('SELECT date FROM inregistrari WHERE cont = ?').bind(nr).first();
  a.memorie.pune('notite', [notita('n', 'nou', ora(2))]);
  await bine(a); await bine(b);
  await s.db.prepare('UPDATE inregistrari SET date = ?, rev = rev + 1 WHERE cont = ?').bind(plic, nr).run();
  await s.db.prepare('UPDATE conturi SET rev = rev + 1 WHERE nr = ?').bind(nr).run();
  for (const x of [a, b, a, b]) await bine(x);
  assert.equal(date(a), date(b));
  assert.equal(a.memorie.json('notite').find((n: any) => n.id === 'n').nota, 'nou');
  assert.deepEqual(texte(a), ['nou', 'vechi'], 'nici cealaltă nu se aruncă');

  // Ca notite.ts, cu ceasul rămas în urmă: `modificat` e cu 1 ms după cel văzut
  const scrie = async (o: typeof a, schimbare: object) => {
    o.memorie.pune('notite', o.memorie.json('notite').map((n: any) => (n.id === 'n' ? { ...n, sters: undefined, ...schimbare, modificat: new Date(Date.parse(n.modificat) + 1).toISOString() } : n)));
    await bine(o); await bine(a); await bine(b);
    assert.equal(date(a), date(b));
    return a.memorie.json('notite').find((n: any) => n.id === 'n');
  };
  assert.equal((await scrie(b, { nota: 'vechi' })).nota, 'vechi', 'anulată: iar textul dinainte');
  assert.equal((await scrie(b, { sters: true })).sters, true);
  assert.equal((await scrie(a, {})).sters, undefined, 'ștergere anulată');
  assert.equal(a.memorie.json('notite').length, 2, 'fără copii închipuite');
});

test('primul an întreg, dintr-o rețea, intră de la prima încercare; peste limite, motivul e cel adevărat', async () => {
  await s.db.prepare('DELETE FROM zile').run();
  let ip = '100.64.1.7';
  const dinRetea = (async (u: any, i: any) => s.fetch(u, { ...i, headers: { ...i.headers, 'CF-Connecting-IP': ip } })) as any;
  const [a, b, c] = [1, 2, 3].map(() => dispozitiv({ fetch: dinRetea }));
  const r = await creeaza(a);
  assert.ok(r.ok);
  a.memorie.pune('jurnal', Array.from({ length: 1300 }, (_, i) => intrare(`e${i}`, i)));
  a.memorie.pune('notite', Array.from({ length: 500 }, (_, i) => notita(`n${i}`, 'text '.repeat(40) + i, ora(i))));
  await bine(a);
  for (const x of [b, c]) { assert.ok((await leaga(x, r.cod)).ok); await bine(x); }
  assert.equal(date(a), date(b));
  assert.equal(date(a), date(c));
  const folosit = await s.db.prepare("SELECT cereri, scrise FROM zile WHERE grup <> ''").first();
  assert.equal(folosit.scrise, 1800);
  assert.ok(folosit.cereri < 60, `${folosit.cereri} cereri numărate`);
  await bine(a);
  assert.equal((await s.db.prepare("SELECT cereri FROM zile WHERE grup <> ''").first()).cereri, folosit.cereri, 'o întrebare fără nimic nou nu se numără');

  let n = 0;
  const cu = async (l: object) => {
    s.limite(l);
    a.memorie.pune('jurnal', [...a.memorie.json('jurnal'), intrare(`nou${n++}`)]);
    const x: any = await sincronizeaza(a);
    return x.motiv ?? 'ok';
  };
  assert.equal(await cu({ scriseCont: 1800 }), 'limita-cont');
  assert.equal(await cu({ scriseRetea: 1800 }), 'limita-retea');
  assert.equal(await cu({ scriseZi: 1800 }), 'limita-site');
  assert.equal(await cu({ cereriRetea: 1 }), 'prea-des');
  assert.equal(await cu({ octeti: 1 }), 'plin');
  s.limite({ scriseRetea: 1800 });
  ip = '100.64.2.7';
  await bine(a); // de pe altă rețea, chiar în aceeași zi
  for (const [l, motiv] of [[{ creariRetea: 0 }, 'coduri-retea'], [{ creariZi: 0 }, 'coduri-site']] as const) {
    s.limite(l);
    const x = dispozitiv({ fetch: dinRetea });
    assert.equal(((await creeaza(x)) as any).motiv, motiv);
    assert.ok(stare(x.memorie)!.inCreare, 'încearcă singur mai târziu, cu același cod');
  }
});

test('ce nu înțelege aplicația rămâne neatins; JSON stricat se pune deoparte', async () => {
  const { d: [a, b] } = await pereche();
  a.memorie.pune('notite', [{ ciudat: 1 }, notita('n', 'x', ora(1))]);
  a.memorie.setItem('jurnal', '[{');
  b.memorie.pune('jurnal', [intrare('b')]);
  await bine(b); await bine(a); await bine(b);
  assert.deepEqual(a.memorie.json('notite')[0], { ciudat: 1 });
  assert.equal(b.memorie.json('notite').length, 1);
  assert.equal(a.memorie.json('jurnal').length, 1);
  assert.ok([...a.memorie.m].some(([k, v]) => k.startsWith('jurnal-stricate-') && v === '[{'));
});

const inceput = (data: string, la: string) => ({ data, la: `2026-12-${la}:00.000Z` });
const ales = (o: { memorie: Memorie }) => o.memorie.json('inceput-citire');

test('începutul citirii: ajunge peste tot, lipsa lui nu-l șterge, câștigă ultima alegere', async () => {
  const vechi = inceput('2026-12-10', '20T08:00'), nou = inceput('2026-12-20', '20T09:00');
  for (const ordine of [[0, 1], [1, 0]]) {
    const { d } = await pereche(3);
    const [a, b, c] = d;
    a.memorie.pune('inceput-citire', inceput('2026-12-01', '19T08:00'));
    await bine(a);
    assert.equal((await bine(b)).schimbat, true);
    await bine(c); await bine(a);
    for (const x of d) assert.equal(ales(x).data, '2026-12-01');
    // Schimbat în două locuri înainte să se întâlnească
    a.memorie.pune('inceput-citire', vechi);
    b.memorie.pune('inceput-citire', nou);
    for (const i of [...ordine, ...ordine, 2]) await bine(d[i]);
    for (const x of d) assert.deepEqual(ales(x), nou, `${ordine}`);
    // Un ceas luat înainte nu câștigă în fața unei alegeri făcute în același timp
    a.memorie.pune('inceput-citire', { data: '2026-12-24', la: '2099-01-01T00:00:00.000Z' });
    b.memorie.pune('inceput-citire', inceput('2026-12-21', '20T10:00'));
    for (const i of [...ordine, ...ordine, 2]) await bine(d[i]);
    for (const x of d) assert.equal(ales(x).data, '2026-12-21', `${ordine}`);
    // Dispărut dintr-o memorie golită pe jumătate: vine înapoi
    c.memorie.removeItem('inceput-citire');
    await bine(c);
    assert.equal(ales(c).data, '2026-12-21');
  }
});

test('un început nevalid nu circulă și nu încurcă sincronizarea', async () => {
  const { d: [a, b], cod } = await pereche();
  const la = '2026-12-20T08:00:00.000Z';
  a.memorie.pune('jurnal', [intrare('a')]);
  for (const rau of ['{', '"2027-01-01"', ...[{ data: '2027-02-30', la }, { data: '2027-13-01', la }, { data: '1.1.2027', la }, { data: '2027-01-01' }, { data: '2027-01-01', la: 'ieri' }].map((x) => JSON.stringify(x))]) {
    a.memorie.setItem('inceput-citire', rau);
    await bine(a); await bine(b);
    assert.equal(ales(b), null, rau);
    assert.equal(a.memorie.getItem('inceput-citire'), rau);
  }
  assert.equal(b.memorie.json('jurnal').length, 1);

  // Ajuns totuși pe server, peste unul bun: nu se scrie nicăieri, iar următoarea alegere îl înlocuiește
  b.memorie.pune('inceput-citire', inceput('2026-12-01', '19T08:00'));
  await bine(b);
  const chei = await deriva(cod), id = await ascundeId(chei, 'i:inceput');
  const nr = (await s.db.prepare('SELECT max(nr) AS n FROM conturi').first()).n;
  await s.db.prepare('UPDATE conturi SET rev = rev + 1 WHERE nr = ?').bind(nr).run();
  await s.db.prepare('UPDATE inregistrari SET date = ?, rev = (SELECT rev FROM conturi WHERE nr = ?2) WHERE cont = ?2 AND id = ?3')
    .bind(await cripteaza(chei, id, { t: 'i', d: { data: '2027-02-30', la } }), nr, id).run();
  await bine(b);
  assert.equal(ales(b).data, '2026-12-01');
  b.memorie.pune('inceput-citire', inceput('2026-12-05', '21T08:00'));
  await bine(b); await bine(a);
  assert.equal(ales(a).data, '2026-12-05');
});

test('aplicația actualizată recitește începutul pe care versiunea veche nu-l înțelegea', async () => {
  // Cu o alegere făcută chiar după actualizare, sau fără; cea mai veche nu trece peste cea de pe server
  for (const aici of [null, inceput('2026-12-01', '19T08:00'), inceput('2026-12-22', '22T08:00')]) {
    const { d: [a, b], cod } = await pereche();
    a.memorie.pune('jurnal', [intrare('a')]);
    a.memorie.pune('inceput-citire', inceput('2026-12-10', '20T08:00'));
    await bine(a); await bine(b);
    // Starea lui b, așa cum o lasă versiunea 1
    const st = b.memorie.json('sincronizare');
    const { 'i:inceput': [rev], ...harta } = st.harta;
    b.memorie.pune('sincronizare', { ...st, v: 1, harta: { ...harta, [`x:${await ascundeId(await deriva(cod), 'i:inceput')}`]: [rev, ''] } });
    b.memorie.removeItem('inceput-citire');
    if (aici) b.memorie.pune('inceput-citire', aici);
    await bine(b); await bine(a);
    const asteptat = aici?.data === '2026-12-22' ? '2026-12-22' : '2026-12-10';
    assert.deepEqual([ales(a).data, ales(b).data], [asteptat, asteptat]);
    const r = await bine(b);
    assert.deepEqual([r.primite, r.trimise], [0, 0]);
  }
});

test('la întâmplare: trei dispozitive, căderi, ceasuri greșite; toate ajung la fel și niciun text nu se pierde', async () => {
  for (let samanta = 1; samanta <= Number(process.env.SEMINTE ?? 5); samanta++) {
    const z = zaruri(samanta);
    s.limite({ creariZi: 1e6, scriseZi: 1e9 });
    const { d } = await pereche(3);
    const ceas = d.map(() => z.din([0, 0, -5000, 5000]));
    /** Textele scrise peste altele, sau șterse, de cineva care le vedea */
    const vazute = new Set<string>(), scrise: string[] = [], sterse = new Set<string>(), citiri = new Set<string>();
    let n = 0;
    for (let pas = 0; pas < 60; pas++) {
      const i = z.intreg(3), m = d[i].memorie, acum = pas + ceas[i];
      const note = m.json('notite') ?? [], jurnal = m.json('jurnal') ?? [];
      const vii = note.filter((x: any) => !x.sters);
      const dupa = (x: any) => new Date(Math.max(Date.parse(ora(acum)), Date.parse(x.modificat) + 1)).toISOString();
      const f = z.r();
      if (f < 0.15) { const t = `t${n++}`; scrise.push(t); note.push(notita(`${i}-${n}`, t, ora(acum))); m.pune('notite', note); }
      else if (f < 0.4 && vii.length) { const x = z.din<any>(vii), t = `t${n++}`; vazute.add(x.nota); scrise.push(t); x.nota = t; x.modificat = dupa(x); m.pune('notite', note); }
      else if (f < 0.45 && vii.length) { const x = z.din<any>(vii); vazute.add(x.nota); x.sters = true; x.modificat = dupa(x); m.pune('notite', note); }
      else if (f < 0.5 && vii.length) { const x = z.din<any>(vii); x.trimis = x.modificat = dupa(x); m.pune('notite', note); }
      else if (f < 0.62) { const id = `c${n++}`; citiri.add(id); jurnal.push(intrare(id, n)); m.pune('jurnal', jurnal); }
      else if (f < 0.66 && jurnal.length) { const x = z.din<any>(jurnal); x.sters = true; sterse.add(x.id); m.pune('jurnal', jurnal); }
      else if (f < 0.7) m.pune('ultima-citire', { cale: `/${pas}`, nume: `${pas}`, ...(z.r() < 0.7 ? { la: ora(acum) } : {}) });
      else {
        const cade = z.r();
        const fetch = (async (u: any, o: any) => {
          if (cade < 0.15) throw new TypeError('rețea');
          const r = await s.fetch(u, o);
          if (cade < 0.35) throw new TypeError('răspuns pierdut');
          return r;
        }) as any;
        if (cade > 0.8) await Promise.all(d.map((x) => bine(x)));
        else await sincronizeaza({ ...d[i], fetch });
      }
    }
    for (let k = 0; k < 3; k++) for (const x of d) await bine(x);
    assert.equal(date(d[0]), date(d[1]), `sămânța ${samanta}`);
    assert.equal(date(d[0]), date(d[2]), `sămânța ${samanta}`);
    const ramase = new Set((d[0].memorie.json('notite') ?? []).map((x: any) => x.nota));
    for (const t of scrise) if (!vazute.has(t)) assert.ok(ramase.has(t), `sămânța ${samanta}: s-a pierdut ${t}`);
    const j = d[0].memorie.json('jurnal') ?? [];
    assert.deepEqual(new Set(j.map((x: any) => x.id)), citiri);
    assert.deepEqual(new Set(j.filter((x: any) => x.sters).map((x: any) => x.id)), sterse);
  }
});
