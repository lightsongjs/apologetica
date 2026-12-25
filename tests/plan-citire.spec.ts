import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { BOOKS_METADATA } from '../src/lib/bible-books';
import { cuvinteCapitole } from '../src/lib/cuvinte-capitole';
import { calculeaza, dataTinta, type Intrare } from '../src/lib/plan-citire';

// ───────────── Cuvintele ─────────────

test('cuvintele: toate capitolele fără Psalmi, în ordine canonică', () => {
  const cuvinte = cuvinteCapitole();
  const chei = (['VT', 'NT'] as const).flatMap((t) => BOOKS_METADATA[t])
    .filter((b) => b.slug !== 'psalmi')
    .flatMap((b) => Array.from({ length: b.chapters }, (_, i) => `${b.slug}/${i + 1}`));
  expect(Object.keys(cuvinte)).toEqual(chei);
  expect(chei).toHaveLength(1195);
  const total = Object.values(cuvinte).reduce((a, b) => a + b);
  expect(total).toBeGreaterThan(780_000);
  expect(total).toBeLessThan(785_000);
});

// ───────────── Calculul ─────────────
// 365 de capitole a câte 2000 de cuvinte: 10 minute fiecare, 3650 de minute cu totul.

const cuvinte = Object.fromEntries(Array.from({ length: 365 }, (_, i) => [`a/${i + 1}`, 2000]));
const zi = (n: number) => new Date(Date.UTC(2027, 0, n)).toISOString().slice(0, 10); // zi(1) = 1 ianuarie
let nrId = 0;
const citit = (capitol: number, data: string, rest = {}): Intrare => ({ id: `x${nrId++}`, capitol: `a/${capitol}`, data, ...rest });
/** Câte un capitol pe zi, din ziua 1 până în ziua n. */
const zilnic = (n: number) => Array.from({ length: n }, (_, i) => citit(i + 1, zi(i + 1)));
const tinta = (r: ReturnType<typeof calculeaza>, id: string) => r.tinte.find((t) => t.id === id)!;

test('dimineața, înainte de citit: ritmul nu scade, iar azi se numără la zilele rămase', () => {
  const r = calculeaza(zilnic(9), cuvinte, '2027-01-10');
  expect(r).toMatchObject({ inceput: true, zilePanaLaStart: 0, capitoleCitite: 9, capitoleTotal: 365, cuvinteCitite: 18000, cuvinteTotal: 730000, terminat: false });
  expect(r.procent).toBeCloseTo((9 / 365) * 100);
  expect(r.ritm).toBeCloseTo(10); // 90 de minute în 9 zile
  // 10 ian. - 31 mar. = 22 + 28 + 31 = 81 de zile; au rămas 3560 de minute, 356 de capitole
  expect(tinta(r, '3l').minutePeZi).toBeCloseTo(3560 / 81);
  expect(tinta(r, '3l').capitolePeZi).toBeCloseTo(356 / 81);
  expect(tinta(r, '4l').minutePeZi).toBeCloseTo(3560 / 111);
  expect(tinta(r, '6l').minutePeZi).toBeCloseTo(3560 / 172);
  expect(tinta(r, '1a').minutePeZi).toBeCloseTo(10); // 356 de zile
  expect(r.tinte.map((t) => t.atinsa)).toEqual([false, false, false, true]);
  expect(r).toMatchObject({ tintaUrmata: '1a', minuteInPlus: 0 });
  expect(r.dataFinal).toBe('2027-12-31'); // 356 de zile, cu azi cu tot
});

test('după ce a citit azi: azi intră în ritm și iese din zilele rămase', () => {
  const r = calculeaza(zilnic(10), cuvinte, '2027-01-10');
  expect(r.ritm).toBeCloseTo(10);
  expect(tinta(r, '3l').minutePeZi).toBeCloseTo(3550 / 80);
  expect(tinta(r, '1a').minutePeZi).toBeCloseTo(10);
  expect(r).toMatchObject({ tintaUrmata: '1a', dataFinal: '2027-12-31' });
});

test('ritmul: 14 zile cu tot cu cele goale, dar nu mai multe decât au trecut', () => {
  const j = [1, 2, 3, 4, 5].map((c) => citit(c, zi(1)));
  const ritm = (azi: string, plus: Intrare[] = []) => calculeaza([...j, ...plus], cuvinte, azi).ritm;
  expect(ritm(zi(1))).toBeCloseTo(50);
  expect(ritm(zi(2))).toBeCloseTo(50); // fereastra: doar ieri
  expect(ritm(zi(3))).toBeCloseTo(25);
  expect(ritm(zi(14))).toBeCloseTo(50 / 13);
  expect(ritm(zi(15))).toBeCloseTo(50 / 14);
  expect(ritm(zi(16))).toBe(0); // 1 ianuarie a ieșit din fereastră
  expect(ritm(zi(14), [citit(6, zi(14))])).toBeCloseTo(60 / 14);
  expect(ritm(zi(15), [citit(6, zi(15))])).toBeCloseTo(10 / 14);
});

test('câte zile intră în medie', () => {
  const zile = (azi: string, j: Intrare[]) => calculeaza(j, cuvinte, azi).zileRitm;
  expect(zile(zi(1), [])).toBe(0);
  expect(zile(zi(1), [citit(1, zi(1))])).toBe(1);
  expect(zile(zi(14), zilnic(13))).toBe(13); // azi n-a citit încă
  expect(zile(zi(14), zilnic(14))).toBe(14);
  expect(zile(zi(40), [])).toBe(14);
});

test('ritm zero: fără dată de final, ținta de un an și minutele în plus', () => {
  const r = calculeaza([1, 2, 3, 4, 5].map((c) => citit(c, zi(1))), cuvinte, zi(16));
  // 3600 de minute în 350 de zile = 10,29
  expect(r).toMatchObject({ ritm: 0, dataFinal: null, tintaUrmata: '1a', minuteInPlus: 11 });
});

test('prea încet: câte minute mai trebuie peste ritm', () => {
  // Un capitol în două zile: 5 minute pe zi. Rămân 3640 de minute în 363 de zile = 10,03
  const r = calculeaza([citit(1, zi(1))], cuvinte, zi(3));
  expect(r.ritm).toBeCloseTo(5);
  expect(r).toMatchObject({ tintaUrmata: '1a', minuteInPlus: 6 });
  expect(r.tinte.some((t) => t.atinsa)).toBe(false);
});

test('ce nu se numără: recitiri, șterse, dinainte de start, din viitor, Psalmi', () => {
  const r = calculeaza([
    citit(1, zi(5)), citit(1, zi(2)), citit(1, zi(6)), // contează 2 ianuarie
    citit(2, zi(3), { sters: true }),
    citit(3, '2026-12-31'),
    citit(4, zi(7)),
    citit(5, '2026-12-20'), citit(5, zi(4)), // citit și înainte, și în provocare
    { id: 'p', capitol: 'psalmi/50', data: zi(6) },
    { id: 'c', capitol: 'constructor', data: zi(6) },
  ], cuvinte, zi(6));
  expect(r).toMatchObject({ capitoleCitite: 2, cuvinteCitite: 4000 });
  expect(r.zile.filter((z) => z.minute)).toEqual([
    { data: zi(2), minute: 10, capitole: ['a/1'] },
    { data: zi(4), minute: 10, capitole: ['a/5'] },
  ]);
  // Azi doar a recitit: ca și cum n-ar fi citit încă. 20 de minute în 5 zile
  expect(r.ritm).toBeCloseTo(4);
  expect(tinta(r, '1a').minutePeZi).toBeCloseTo(3630 / 360);
});

test('ritm forțat: ce ar fi dacă aș citi N minute pe zi', () => {
  const r = calculeaza(zilnic(9), cuvinte, zi(10), 45);
  expect(r).toMatchObject({ ritm: 45, tintaUrmata: '3l', minuteInPlus: 0 });
  expect(r.dataFinal).toBe('2027-03-30'); // 3560 / 45 = 79,1: 80 de zile, cu 10 ianuarie cu tot
  expect(calculeaza(zilnic(9), cuvinte, zi(10), 35).tintaUrmata).toBe('4l');
  expect(calculeaza(zilnic(9), cuvinte, zi(10), 21).tintaUrmata).toBe('6l');
  expect(calculeaza(zilnic(9), cuvinte, zi(10), 0)).toMatchObject({ ritm: 0, dataFinal: null, tintaUrmata: '1a', minuteInPlus: 10 });
  expect(calculeaza([], cuvinte, zi(1), 0.0001).dataFinal).toBeNull(); // peste anul 9999
});

test('înainte de start: cifrele sunt cele din 1 ianuarie', () => {
  const r = calculeaza([citit(1, '2026-12-24')], cuvinte, '2026-12-25');
  expect(r).toMatchObject({ inceput: false, zilePanaLaStart: 7, capitoleCitite: 0, ritm: null, dataFinal: null, tintaUrmata: '1a', minuteInPlus: 10 });
  expect(r.tinte.map((t) => Math.round(t.minutePeZi * 90))).toEqual([3650, Math.round(3650 * 90 / 120), Math.round(3650 * 90 / 181), 900]);
  expect(calculeaza([], cuvinte, '2026-12-25', 50).dataFinal).toBe('2027-03-14'); // 73 de zile, cu 1 ianuarie cu tot
  expect(calculeaza([], cuvinte, zi(1))).toMatchObject({ inceput: true, zilePanaLaStart: 0, ritm: null, tintaUrmata: '1a' });
});

test('țintele trec pe rând; ziua țintei încă se numără', () => {
  const pe = (azi: string, j: Intrare[] = []) => calculeaza(j, cuvinte, azi);
  expect(tinta(pe('2027-03-31'), '3l')).toMatchObject({ trecuta: false, minutePeZi: 3650 });
  // A citit ceva în ziua țintei: restul tot azi, fără împărțire la zero
  expect(tinta(pe('2027-03-31', [citit(1, '2027-03-31')]), '3l')).toMatchObject({ trecuta: false, minutePeZi: 3640, capitolePeZi: 364 });
  expect(tinta(pe('2027-04-01'), '3l')).toMatchObject({ trecuta: true, atinsa: false, minutePeZi: 0 });
  expect(calculeaza([], cuvinte, '2027-04-01', 1000).tintaUrmata).toBe('4l');

  const dupa = calculeaza([citit(1, '2027-12-31')], cuvinte, '2028-01-01');
  expect(dupa.tinte.every((t) => t.trecuta && !t.atinsa)).toBe(true);
  expect(dupa).toMatchObject({ tintaUrmata: null, minuteInPlus: 0, terminat: false });
  expect(dupa.ritm).toBeCloseTo(10 / 14);
  expect(dupa.dataFinal).toBe('2041-12-13'); // 3640 / (10/14) = 5096 de zile, cu azi cu tot
});

test('data de final e înăuntrul țintei exact când ținta e atinsă', () => {
  const reale = cuvinteCapitole();
  const chei = Object.keys(reale);
  let atinse = 0, ratate = 0;
  for (const azi of ['2026-12-25', '2027-01-01', '2027-01-10', '2027-03-28', '2027-03-31', '2027-04-30', '2027-06-29', '2027-12-30', '2027-12-31', '2028-01-01']) {
    for (const cititAzi of [false, true]) {
      if (cititAzi && azi < '2027-01-01') continue;
      const j: Intrare[] = azi > '2027-01-01' ? chei.slice(0, 40).map((capitol, i) => ({ id: `r${i}`, capitol, data: '2027-01-01' })) : [];
      if (cititAzi) j.push({ id: 'azi', capitol: chei[50], data: azi });
      const cerute = calculeaza(j, reale, azi).tinte.map((t) => t.minutePeZi).filter(Boolean);
      const ritmuri = [
        undefined, 0, 0.5, ...Array.from({ length: 60 }, (_, i) => 1 + i * 1.7), 1000, 5000,
        ...cerute.flatMap((m) => [m, m * (1 - 1e-12), m * 0.999, m * 1.001]), // la limită și de o parte și de alta
      ];
      for (const ritm of ritmuri) {
        const r = calculeaza(j, reale, azi, ritm);
        // În ziua țintei, după ce a citit azi, nu mai e nicio zi de citit
        const maiAreZile = (data: string) => (cititAzi ? azi < data : azi <= data);
        for (const t of r.tinte) {
          const caz = `${azi} citit:${cititAzi} ritm:${ritm} ${t.id}`;
          expect(t.atinsa, caz).toBe(r.dataFinal !== null && r.dataFinal <= t.data);
          expect(t.atinsa, caz).toBe(maiAreZile(t.data) && t.minutePeZi <= (r.ritm ?? 0) * (1 + 1e-9));
          if (t.atinsa) atinse++; else ratate++;
        }
      }
    }
  }
  expect(atinse).toBeGreaterThan(500);
  expect(ratate).toBeGreaterThan(500);
});

test('terminat: data rămâne cea la care a terminat', () => {
  const j = Array.from({ length: 365 }, (_, i) => citit(i + 1, zi(1 + Math.floor(i / 4)))); // ultimul pe 2 aprilie
  for (const azi of ['2027-04-02', '2027-08-01', '2028-02-01']) {
    const r = calculeaza([...j, citit(1, azi)], cuvinte, azi);
    expect(r).toMatchObject({ terminat: true, procent: 100, dataFinal: '2027-04-02', tintaUrmata: null, minuteInPlus: 0 });
    expect(r.tinte.map((t) => t.atinsa)).toEqual([false, true, true, true]);
  }
});

test('zilele: 14, până azi, peste ora de vară și peste an, în orice fus', () => {
  const tz = process.env.TZ;
  try {
    for (const fus of ['Europe/Bucharest', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = fus;
      const primavara = calculeaza([], cuvinte, '2027-04-03').zile.map((z) => z.data);
      expect(primavara).toHaveLength(14);
      expect(primavara.slice(6, 10)).toEqual(['2027-03-27', '2027-03-28', '2027-03-29', '2027-03-30']);
      const iarna = calculeaza([], cuvinte, '2027-01-02').zile.map((z) => z.data);
      expect([iarna[0], iarna[11], iarna[12], iarna[13]]).toEqual(['2026-12-20', '2026-12-31', '2027-01-01', '2027-01-02']);
      expect(calculeaza(zilnic(9), cuvinte, zi(10)).dataFinal).toBe('2027-12-31');
    }
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});

test('cu cuvintele adevărate: 782 de mii de cuvinte, cele patru ritmuri de la start', () => {
  const r = calculeaza([], cuvinteCapitole(), zi(1));
  expect(r.tinte.map((t) => Math.round(t.minutePeZi))).toEqual([43, 33, 22, 11]);
});

test('alt început: termenele pornesc de la el, și la capăt de lună', () => {
  const termene = (start: string) => [3, 4, 6, 12].map((luni) => dataTinta(start, luni));
  expect(termene('2027-01-01')).toEqual(['2027-03-31', '2027-04-30', '2027-06-30', '2027-12-31']);
  expect(termene('2026-12-25')).toEqual(['2027-03-24', '2027-04-24', '2027-06-24', '2027-12-24']);
  expect(termene('2026-11-30')).toEqual(['2027-02-28', '2027-03-29', '2027-05-29', '2027-11-29']);
  expect(termene('2027-10-31')).toEqual(['2028-01-30', '2028-02-29', '2028-04-30', '2028-10-30']); // an bisect
  expect(termene('2028-02-29')).toEqual(['2028-05-28', '2028-06-28', '2028-08-28', '2029-02-28']);
});

test('alt început: se numără de la el, cu ritmul și zilele lui', () => {
  const j = [citit(1, '2026-12-20'), citit(2, '2026-12-25')];
  const r = calculeaza(j, cuvinte, '2026-12-25', undefined, '2026-12-25');
  expect(r).toMatchObject({ inceput: true, capitoleCitite: 1, zileRitm: 1, ritm: 10 });
  expect(tinta(r, '1a')).toMatchObject({ data: '2027-12-24', atinsa: true });
  expect(calculeaza(j, cuvinte, '2026-12-25', undefined, '2026-12-20')).toMatchObject({ capitoleCitite: 2, zileRitm: 6 });
  expect(calculeaza(j, cuvinte, '2026-12-25', undefined, '2026-12-26')).toMatchObject({ inceput: false, zilePanaLaStart: 1, capitoleCitite: 0 });
});

// ───────────── Depozitul (window.__citite) ─────────────
// Chiar scriptul din Base.astro: e `is:inline`, deci ajunge neschimbat în pagină.

const SCRIPT = [...readFileSync('src/layouts/Base.astro', 'utf8').matchAll(/<script is:inline>([\s\S]*?)<\/script>/g)]
  .map((m) => m[1]).find((s) => s.includes('window.__citite ='))!;

test.describe('jurnalul', () => {
  test.use({ timezoneId: 'Europe/Bucharest', serviceWorkers: 'block' });

  const ADRESA = 'http://jurnal.test/';
  async function deschide(page: Page, date: Record<string, string> = {}, acum = '2026-12-27T10:00:00+02:00') {
    await page.route(ADRESA, (r) => r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html data-ton="biblia"><head><meta name="theme-color" content=""><script>${SCRIPT}</script></head></html>`,
    }));
    await page.route(`${ADRESA}gol`, (r) => r.fulfill({ contentType: 'text/html', body: '' }));
    await page.clock.setFixedTime(new Date(acum));
    await page.goto(`${ADRESA}gol`);
    await page.evaluate((d) => { for (const k in d) localStorage.setItem(k, d[k]); }, date);
    const erori: string[] = [];
    page.on('pageerror', (e) => erori.push(e.message));
    await page.goto(ADRESA);
    return erori;
  }
  const stare = (page: Page) => page.evaluate(() => ({
    toate: (window as any).__citite.toate(),
    citite: JSON.parse(localStorage.citite),
    jurnal: JSON.parse(localStorage.jurnal) as { id: string; capitol: string; data: string; sters?: true }[],
  }));
  const pune = (page: Page, k: string, d?: string) => page.evaluate(([k, d]) => (window as any).__citite.pune(k, d), [k, d]);

  const VECHI = { 'ioan/1': '2026-12-24', 'psalmi/50': '2026-12-20', '1-regi/3': '2026-12-01' };

  test('stelele vechi trec în jurnal o dată, cu id-uri deterministe', async ({ page }) => {
    await deschide(page, { citite: JSON.stringify(VECHI) });
    const prima = await stare(page);
    expect(prima.citite).toEqual(VECHI);
    expect(prima.toate).toEqual(VECHI);
    expect(prima.jurnal).toEqual(Object.entries(VECHI).map(([capitol, data]) => ({ id: `m:${capitol}:${data}`, capitol, data })));
    await page.reload();
    expect(await stare(page)).toEqual(prima);
  });

  test('o stea ștearsă nu reapare din migrare', async ({ page }) => {
    await deschide(page, { citite: JSON.stringify(VECHI) });
    await page.evaluate(() => (window as any).__citite.sterge('m:ioan/1:2026-12-24'));
    await page.reload();
    const s = await stare(page);
    expect(s.jurnal).toContainEqual({ id: 'm:ioan/1:2026-12-24', capitol: 'ioan/1', data: '2026-12-24', sters: true });
    expect('ioan/1' in s.citite).toBe(false);
    expect(await page.evaluate(() => (window as any).__citite.are('ioan/1'))).toBe(false);
  });

  test('ștergere întreruptă la jumătatea scrierii: ori s-a șters, ori nu, și nimic altceva nu se pierde', async ({ page }) => {
    for (const scrieri of [0, 1]) {
      await deschide(page, { citite: JSON.stringify(VECHI) });
      await page.evaluate((n) => {
        const adevarat = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (n-- <= 0) throw new DOMException('plin', 'QuotaExceededError');
          adevarat.call(this, k, v);
        };
        (window as any).__citite.sterge('m:ioan/1:2026-12-24');
      }, scrieri);
      await page.reload();
      expect((await stare(page)).citite).toEqual(VECHI);
      await page.evaluate(() => (window as any).__citite.sterge('m:ioan/1:2026-12-24'));
      await page.reload();
      expect('ioan/1' in (await stare(page)).citite).toBe(false);
      await page.evaluate(() => localStorage.clear());
    }
  });

  test('citit și anulat pe pagina nouă, apoi marcat în aceeași zi pe una veche din cache: nu se pierde', async ({ page }) => {
    await deschide(page);
    for (let i = 0; i < 2; i++) { // și a doua oară, după ce o anulează iar
      await pune(page, 'ioan/1', '2026-12-27');
      await pune(page, 'ioan/1', undefined);
      expect((await stare(page)).toate).toEqual({});
      // Pagina veche scrie doar `citite`
      await page.evaluate(() => localStorage.setItem('citite', '{"ioan/1":"2026-12-27"}'));
      await page.reload();
      const s = await stare(page);
      expect(s.toate).toEqual({ 'ioan/1': '2026-12-27' });
      expect(s.jurnal.filter((e) => !e.sters)).toHaveLength(1);
      expect(new Set(s.jurnal.map((e) => e.id)).size).toBe(s.jurnal.length);
      await page.reload();
      expect(await stare(page)).toEqual(s);
      await pune(page, 'ioan/1', undefined);
      expect((await stare(page)).toate).toEqual({});
    }
  });

  test('o stea pusă de o pagină veche din cache, după migrare, nu se pierde', async ({ page }) => {
    await deschide(page, { citite: JSON.stringify(VECHI) });
    await page.evaluate(() => {
      const c = JSON.parse(localStorage.citite);
      localStorage.setItem('citite', JSON.stringify({ ...c, 'luca/2': '2026-12-25' }));
    });
    await pune(page, 'iuda/1', '2026-12-27');
    expect((await stare(page)).citite).toEqual({ ...VECHI, 'luca/2': '2026-12-25', 'iuda/1': '2026-12-27' });
  });

  test('citit și anulat în aceeași zi: steaua se stinge, urma rămâne', async ({ page }) => {
    await deschide(page);
    await pune(page, 'ioan/1', '2026-12-27');
    expect((await stare(page)).citite).toEqual({ 'ioan/1': '2026-12-27' });
    await pune(page, 'ioan/1', undefined);
    let s = await stare(page);
    expect(s.citite).toEqual({});
    expect(s.jurnal).toMatchObject([{ capitol: 'ioan/1', sters: true }]);
    // Din nou: intrare nouă, nu învierea celei șterse
    await pune(page, 'ioan/1', '2026-12-27');
    s = await stare(page);
    expect(s.jurnal).toHaveLength(2);
    expect(s.jurnal[0].id).not.toBe(s.jurnal[1].id);
    expect(s.toate).toEqual({ 'ioan/1': '2026-12-27' });
  });

  test('recitirea adaugă; anularea ei readuce data dinainte, și după reîncărcare', async ({ page }) => {
    await deschide(page, { citite: '{"ioan/1":"2026-12-24"}' });
    for (const inainte of ['2026-12-24', undefined]) { // undefined: pagina reîncărcată a uitat data veche
      await pune(page, 'ioan/1', '2026-12-27');
      expect(await page.evaluate(() => (window as any).__citite.jurnal().length)).toBe(2);
      expect((await stare(page)).citite).toEqual({ 'ioan/1': '2026-12-27' });
      await page.reload();
      await pune(page, 'ioan/1', inainte);
      expect((await stare(page)).citite).toEqual({ 'ioan/1': '2026-12-24' });
    }
  });

  test('adauga și sterge: dată trecută, dubluri, valori greșite', async ({ page }) => {
    await deschide(page);
    const r = await page.evaluate(() => {
      const c = (window as any).__citite;
      const vechi = c.adauga('ioan/1', '2026-12-10');
      const nou = c.adauga('ioan/1', '2026-12-20');
      const iar = c.adauga('ioan/1', '2026-12-20');
      const gresite = [c.adauga('ioan', '2026-12-20'), c.adauga('ioan/1', 'ieri'), c.adauga()];
      const lungime = c.jurnal().length;
      c.adauga('ioan/1', '2026-12-05'); // mai veche: steaua rămâne la ultima
      const ultima = c.toate()['ioan/1'];
      c.sterge(nou);
      const dupa = c.toate()['ioan/1'];
      c.sterge('nu-exista');
      return { acelasi: iar === nou, diferit: vechi !== nou, gresite, lungime, ultima, dupa, ramase: c.jurnal().length };
    });
    expect(r).toEqual({ acelasi: true, diferit: true, gresite: [null, null, null], lungime: 2, ultima: '2026-12-20', dupa: '2026-12-10', ramase: 2 });
    expect((await stare(page)).jurnal).toHaveLength(3);
  });

  for (const [nume, date, asteptat] of [
    ['nimic salvat', {}, {}],
    ['JSON stricat', { jurnal: '[{', citite: '{x' }, {}],
    ['tipuri greșite', { jurnal: '{"a":1}', citite: 'null' }, {}],
    ['jurnal stricat, stele bune', { jurnal: 'zzz', citite: '{"ioan/1":"2026-12-24"}' }, { 'ioan/1': '2026-12-24' }],
    ['stele stricate, jurnal bun', { jurnal: '[{"id":"a","capitol":"ioan/1","data":"2026-12-24"}]', citite: '7' }, { 'ioan/1': '2026-12-24' }],
    ['intrări stricate printre cele bune', {
      jurnal: '[null,3,{"id":"a"},{"id":"b","capitol":"ioan/1","data":"2026-12-24"}]', citite: '{"ioan/2":5,"x":"2026-12-24"}',
    }, { 'ioan/1': '2026-12-24' }],
  ] as [string, Record<string, string>, object][]) {
    test(`memorie: ${nume}`, async ({ page }) => {
      const erori = await deschide(page, date);
      expect((await stare(page)).toate).toEqual(asteptat);
      await pune(page, 'iuda/1', '2026-12-27');
      expect((await stare(page)).citite).toEqual({ ...asteptat, 'iuda/1': '2026-12-27' });
      expect(erori).toEqual([]);
    });
  }

  test('memorie plină: nu aruncă și nu strică stelele', async ({ page }) => {
    await deschide(page, { citite: JSON.stringify(VECHI) });
    const r = await page.evaluate(() => {
      localStorage.removeItem('jurnal');
      Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); };
      const c = (window as any).__citite;
      c.pune('iuda/1', '2026-12-27');
      return { toate: c.toate(), citite: JSON.parse(localStorage.citite) };
    });
    expect(r).toEqual({ toate: VECHI, citite: VECHI });
  });

  test('memorie blocată de browser: pagina merge, fără stele', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocat', 'SecurityError'); } });
    });
    const erori: string[] = [];
    page.on('pageerror', (e) => erori.push(e.message));
    await deschide(page);
    const r = await page.evaluate(() => {
      const c = (window as any).__citite;
      c.pune('ioan/1', c.azi());
      c.sterge('x');
      return { toate: c.toate(), jurnal: c.jurnal(), are: c.are('ioan/1'), culoare: document.querySelector('meta')!.content };
    });
    expect(r).toEqual({ toate: {}, jurnal: [], are: false, culoare: '#1b3f78' });
    expect(erori).toEqual([]);
  });

  test('ziua e cea locală, nu UTC', async ({ page }) => {
    await deschide(page, {}, '2026-12-31T22:30:00Z'); // 00:30 la București
    expect(await page.evaluate(() => (window as any).__citite.azi())).toBe('2027-01-01');
  });
});
