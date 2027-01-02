import { test, expect, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOOKS_METADATA } from '../src/lib/bible-books';
import { calculeaza } from '../src/lib/plan-citire';
import { cuvinteCapitole } from '../src/lib/cuvinte-capitole';
import { calculeazaCitirile, citirileZilei } from '../src/lib/citirile-zilei';
import { duminica, rand } from '../src/lib/randuiala';
import { cate, minuteTinta, socoteste, ziua } from '../src/lib/citirea-ui';

const CUVINTE = cuvinteCapitole();
const CHEI = Object.keys(CUVINTE);

type Citire = { id: string; capitol: string; data: string };
let nr = 0;
const pe = (data: string, ...capitole: string[]): Citire[] => capitole.map((capitol) => ({ id: `t${nr++}`, capitol, data }));

/** Câte `peZi` capitole la rând, în fiecare zi din ianuarie până la `zile` */
const laRand = (zile: number, peZi: number, sarite: number[] = []): Citire[] => {
  const j: Citire[] = [];
  for (let z = 1, i = 0; z <= zile; z++) {
    if (sarite.includes(z)) continue;
    j.push(...pe(`2027-01-${String(z).padStart(2, '0')}`, ...CHEI.slice(i, i += peZi)));
  }
  return j;
};

async function deschide(page: Page, azi: string, jurnal: Citire[], cale = '/biblia/citirea/') {
  await page.clock.setFixedTime(new Date(`${azi}T10:00:00`));
  await page.addInitScript((j) => {
    if (sessionStorage.pus) return;
    sessionStorage.pus = '1';
    localStorage.setItem('jurnal', j);
  }, JSON.stringify(jurnal));
  await page.goto(cale);
}
const tinta = (page: Page, id: string) => page.locator(`[data-tinta="${id}"]`);

test('pluralele', () => {
  expect([0, 1, 2, 19, 20, 101, 119, 120].map((n) => cate(n, 'o zi', 'zile')))
    .toEqual(['0 zile', 'o zi', '2 zile', '19 zile', '20 de zile', '101 zile', '119 zile', '120 de zile']);
});

test('minutele cerute nu depind de ritm și nu contrazic starea țintei', () => {
  const numar = (text: string) => (text.startsWith('sub') ? 0.5 : Number(text));
  let subUnu = 0;
  for (const azi of ['2027-01-10', '2027-03-30', '2027-06-20', '2027-12-30']) {
    // De la puțin la aproape tot, ca ritmurile reale să iasă cu zecimale, și sub un minut
    for (const cat of [1, 7, 40, 400, 1190, 1194]) {
      const j = pe('2027-01-02', ...CHEI.slice(0, cat)).concat(pe(azi, CHEI.at(-1)!));
      const cerute = new Map<string, string>();
      for (const incercat of [undefined, ...Array.from({ length: 120 }, (_, i) => i + 1)]) {
        const rez = socoteste(j, CUVINTE, azi, incercat);
        if (rez.terminat) continue;
        const ritm = rez.ritm!;
        expect(ritm < 1 || Number.isInteger(ritm)).toBe(true);
        if (ritm < 1) subUnu++;
        for (const t of rez.tinte.filter((x) => !x.trecuta)) {
          const caz = `${azi} ${cat} ${incercat} ${t.id}`;
          const { nevoie, inca } = minuteTinta(t, rez.ritm);
          expect(cerute.get(t.id) ?? nevoie, caz).toBe(nevoie);
          cerute.set(t.id, nevoie);
          if (ritm >= 1) {
            expect(numar(nevoie) <= ritm, caz).toBe(t.atinsa);
            if (!t.atinsa) expect(inca, caz).toBe(numar(nevoie) - ritm);
          } else if (t.atinsa) expect(nevoie, caz).toBe('sub 1');
        }
      }
    }
  }
  expect(subUnu).toBeGreaterThan(0);
});

test('înainte de 1 ianuarie: spune când începe, iar citirile nu se numără', async ({ page }) => {
  await deschide(page, '2026-12-25', pe('2026-12-24', 'ioan/1'));
  await expect(page.locator('#ct-data')).toHaveText('1 ianuarie 2027');
  await expect(page.locator('#ct-eticheta')).toHaveText('Mai sunt 7 zile până începe');
  await expect(page.locator('[data-testament=NT] .parcurs-cat')).toHaveText('0 din 260 de capitole');
  await expect(tinta(page, '3l').locator('.tinta-bara b')).toBeHidden();
  await expect(page.locator('.tinta[data-aleasa]')).toHaveCount(0);

  await page.goto('/biblia');
  await expect(page.locator('#citirea')).toContainText('Începi pe 1 ianuarie');
  await expect(page.locator('#citirea-cat')).toHaveText('7');
  await expect(page.locator('#azi-continua')).toHaveText('Continuă Ioan 2');

  await page.goto('/biblia/noul-testament/iuda/1');
  await page.locator('.am-citit').click();
  await expect(page.locator('.am-citit')).toContainText('Provocarea începe pe 1 ianuarie 2027');
});

test('prima zi, fără ritm încă', async ({ page }) => {
  await deschide(page, '2027-01-01', []);
  await expect(page.locator('#ct-data')).toHaveText('0%');
  await expect(page.locator('#ct-procent')).toContainText('după primul capitol citit');
  await expect(page.locator('#ct-media')).toContainText('Mută cursorul');
  await page.goto('/biblia');
  await expect(page.locator('#citirea')).toContainText('Începe citirea');
  await expect(page.locator('#azi-continua')).toBeHidden();
});

test('„Citirea” e prima în meniu, iar pagina ei duce direct la text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await deschide(page, '2027-01-05', [], '/biblia/');
  const butoane = page.locator('#bottom-nav a');
  await expect(butoane).toHaveText([/Citirea/, /Biblia/, /Discuții/, /Teme/, /Persoane/, /Locuri/]);
  // Pe cel mai îngust telefon, niciun nume nu iese din butonul lui
  expect(await butoane.evaluateAll((l) => l.filter((a) => a.scrollWidth > a.clientWidth).length)).toBe(0);
  await butoane.first().click();
  await expect(page.locator('#bottom-nav [aria-current]')).toHaveText(/Citirea/);
  const continua = page.locator('#ct-continua a');
  await expect(continua).toHaveText(['Începe cu Facerea 1', 'sau Matei 1']);

  await page.evaluate(() => {
    (window as any).__citite.adauga('facerea/1', '2027-01-05');
    (window as any).__citite.adauga('ioan/1', '2027-01-05');
    localStorage.setItem('ultima-citire', JSON.stringify({ cale: '/biblia/noul-testament/ioan/1', nume: 'Ioan 1' }));
  });
  await page.reload();
  await expect(continua).toHaveText(['Continuă Ioan 2', 'sau Facerea 2']);
  await continua.first().click();
  await expect(page).toHaveURL(/\/noul-testament\/ioan\/2/);
});

test('în mers: data, ținta urmată și „Ritmul meu”', async ({ page }) => {
  const jurnal = laRand(30, 6, [19, 25]);
  const rez = socoteste(jurnal, CUVINTE, '2027-01-30');
  await deschide(page, '2027-01-30', jurnal);
  await expect(page.locator('#ct-data')).toHaveText(ziua(rez.dataFinal!, '2027-01-30'));
  await expect(page.locator('#ct-procent')).toHaveText(`Ai citit ${Math.floor(rez.procent)}% din Biblie`);
  await expect(page.locator('.tinta[data-aleasa]')).toHaveCount(1);
  await expect(tinta(page, rez.tintaUrmata!)).toContainText('În grafic');
  await expect(page.locator('#ct-media')).toHaveText(`Media ta pe 14 zile: ${rez.ritm} min`);

  await page.locator('#ct-cursor').fill('60');
  await expect(page.locator('#ct-eticheta')).toHaveText('Cu 60 de minute pe zi ai termina pe');
  await expect(page.locator('#ct-data')).toHaveText(ziua(calculeaza(jurnal, CUVINTE, '2027-01-30', 60).dataFinal!, '2027-01-30'));
  await expect(tinta(page, '3l')).toHaveAttribute('data-aleasa', '');
  await page.locator('#ct-inapoi').click();
  await expect(page.locator('#ct-data')).toHaveText(ziua(rez.dataFinal!, '2027-01-30'));

  await page.goto('/biblia');
  await expect(page.locator('#citirea-titlu')).toHaveText(`Termini pe ${ziua(rez.dataFinal!, '2027-01-30')}`);
  await expect(page.locator('#citirea-tinta')).toContainText('în grafic');
});

test('nicio țintă la îndemână: urmează 1 an, cu minutele care lipsesc', async ({ page }) => {
  const jurnal = pe('2027-03-01', 'ioan/1', 'psalmi/50');
  const rez = socoteste(jurnal, CUVINTE, '2027-03-02');
  expect(rez.tintaUrmata).toBe('1a');
  await deschide(page, '2027-03-02', jurnal);
  const { inca } = minuteTinta(rez.tinte[3], rez.ritm);
  await expect(tinta(page, '1a')).toHaveAttribute('data-aleasa', '');
  await expect(tinta(page, '1a')).toContainText(`Încă ${inca} min pe zi`);
  await expect(page.locator('#ct-psalmi')).toHaveText('Psalmii nu intră în ținte: unul citit separat.');
  await page.goto('/biblia');
  await expect(page.locator('#citirea-tinta')).toHaveText(`Ținta acum: 1 an, încă ${inca} min pe zi`);
});

test('ținta trecută, 14 zile goale, apoi toate termenele trecute', async ({ page }) => {
  await deschide(page, '2027-04-10', laRand(20, 5));
  await expect(tinta(page, '3l')).toContainText('Termenul a trecut');
  await expect(tinta(page, '3l')).not.toContainText('0 min');
  await expect(page.locator('#ct-procent')).toContainText('N-ai citit nimic în ultimele 14 zile');
  await page.clock.setFixedTime(new Date('2028-01-05T10:00:00'));
  await page.goto('/biblia');
  await expect(page.locator('#citirea-tinta')).toContainText('Termenele au trecut');
});

test('totul citit', async ({ page }) => {
  await deschide(page, '2027-07-01', [...pe('2027-04-02', ...CHEI.slice(0, 900)), ...pe('2027-06-06', ...CHEI.slice(900))]);
  await expect(page.locator('#ct-eticheta')).toContainText('Ai citit toată Biblia');
  await expect(page.locator('#ct-data')).toHaveText('6 iunie');
  await expect(tinta(page, '6l')).toContainText('Atinsă');
  await expect(tinta(page, '3l')).not.toContainText('Atinsă');
  await expect(page.locator('#ct-ritm')).toBeHidden();
  await page.goto('/biblia');
  await expect(page.locator('#citirea')).toContainText('100%');
  await expect(page.locator('#citirea')).toContainText('Ai citit toată Biblia');
});

test('istoricul: capitole strânse, recitiri și Psalmi, ștergere cu anulare', async ({ page }) => {
  await deschide(page, '2027-01-05', [
    ...pe('2026-12-30', 'marcu/1'),
    ...pe('2027-01-03', 'luca/1'),
    ...pe('2027-01-05', 'leviticul/18', 'leviticul/17', 'leviticul/19', 'luca/1', 'psalmi/50'),
  ], '/biblia/citirea/istoric/');
  const azi = page.locator('[data-zi="2027-01-05"]');
  await expect(azi.locator('.ist-rand')).toHaveText(['Leviticul 17–19', 'Luca 1, recitit', 'Psalmul 50, în afara țintei']);
  await expect(page.locator('[data-zi="2027-01-04"]')).toContainText('Nicio citire');
  await expect(page.locator('.ist-hotar')).toContainText('nu intră în ținte');
  await expect(page.locator('.ist-bare > span')).toHaveCount(14);

  const minute = await azi.locator('strong').textContent();
  await azi.locator('.ist-cap').click();
  await azi.getByRole('button', { name: 'Șterge Leviticul 18' }).click();
  await expect(azi).toContainText('Leviticul 18, șters');
  await expect(azi.locator('strong')).not.toHaveText(minute!);
  const vii = () => page.evaluate(() => (window as any).__citite.jurnal().filter((i: any) => i.capitol === 'leviticul/18').length);
  expect(await vii()).toBe(0);
  await expect(azi.getByRole('button', { name: 'Anulează' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(azi.locator('strong')).toHaveText(minute!);
  expect(await vii()).toBe(1);

  await azi.getByRole('button', { name: 'Șterge Leviticul 18' }).click();
  await page.reload();
  await expect(azi.locator('.ist-rand').first()).toHaveText('Leviticul 17');
});

test('istoric gol', async ({ page }) => {
  await deschide(page, '2027-01-02', [], '/biblia/citirea/istoric/');
  await expect(page.locator('.ist-gol')).toContainText('Nicio citire încă');
});

test('„Am citit” la un capitol încărcat din mers se vede în socoteală', async ({ page }) => {
  await deschide(page, '2027-01-02', [], '/biblia/noul-testament/2-ioan/1');
  await page.goto('/biblia/noul-testament/ioan/3');
  await page.locator('.am-citit').first().scrollIntoViewIfNeeded();
  const buton = page.locator('.am-citit[data-cheie="ioan/4"]');
  await expect(buton).toContainText('Apasă ca să aprinzi steaua');
  await buton.click();
  const min = Math.round(CUVINTE['ioan/4'] / 200);
  await expect(buton).toContainText('Citit azi');
  await expect(buton).toContainText(`Ai citit ${cate(min, 'un minut', 'minute')} azi și sub 1% din Biblie`);
  await expect(page.locator('.spre-citirea').first()).toHaveAttribute('href', '/biblia/citirea/');
  await page.goto('/biblia/citirea/');
  await expect(page.locator('[data-testament=NT] .parcurs-cat')).toHaveText('1 din 260 de capitole');
});

test('memoria plină: spune că nu s-a salvat', async ({ page }) => {
  await deschide(page, '2027-01-02', [], '/biblia/noul-testament/iuda/1');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); }; });
  await page.locator('.am-citit').click();
  await expect(page.locator('.am-citit')).toContainText('Nu s-a putut salva');
  await expect(page.locator('.am-citit')).toHaveAttribute('aria-pressed', 'false');
});

test('memoria blocată: paginile citirii o spun', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocat', 'SecurityError'); } }));
  await page.goto('/biblia/citirea/');
  await expect(page.locator('#fara-memorie')).toBeVisible();
});

test.describe('fără JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('paginile citirii o spun', async ({ page }) => {
    await page.goto('/biblia/citirea/');
    await expect(page.locator('#fara-memorie')).toBeVisible();
  });
});

// ───────────── Greșeli îndreptate ─────────────

const jurnalul = (page: Page) => page.evaluate(() =>
  (window as any).__citite.jurnal().map((i: any) => `${i.capitol} ${i.data}`).sort());
/** Altă filă scrie în jurnal; evenimentul „storage” vine doar în celelalte file */
const altaFila = async (page: Page, cale: string) => {
  const alta = await page.context().newPage();
  await alta.goto(cale);
  return alta;
};
const revine = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

const IUDA = '/biblia/noul-testament/iuda/1';

test('capitolul marcat în altă filă: „Am citit” nu îl șterge, iar butonul se împrospătează', async ({ page }) => {
  await deschide(page, '2027-01-05', [], IUDA);
  const buton = page.locator('.am-citit');
  await expect(buton).toBeEnabled();
  // Ca și cum evenimentul n-ar fi ajuns: jurnalul se schimbă, butonul încă spune „Am citit”
  await page.evaluate(() => (window as any).__citite.adauga('iuda/1', '2027-01-05'));
  await expect(buton).toContainText('Am citit');
  await buton.click();
  await expect(buton).toContainText('Citit azi');
  expect(await jurnalul(page)).toEqual(['iuda/1 2027-01-05']);

  const alta = await altaFila(page, IUDA);
  await alta.clock.setFixedTime(new Date('2027-01-05T10:00:00'));
  await alta.reload();
  await alta.locator('.am-citit').click();
  await expect(alta.locator('.am-citit')).toHaveAttribute('aria-pressed', 'false');
  await expect(buton).toHaveAttribute('aria-pressed', 'false');
});

test('pagină lăsată deschisă peste noapte', async ({ page }) => {
  await deschide(page, '2027-01-05', [], IUDA);
  const buton = page.locator('.am-citit');
  await buton.click();
  await expect(buton).toContainText('Citit azi');
  await page.clock.setFixedTime(new Date('2027-01-06T08:00:00'));
  // Neîmprospătat: „Citit azi” anulează citirea aceea, nu adaugă alta
  await buton.click();
  expect(await jurnalul(page)).toEqual([]);

  await buton.click();
  expect(await jurnalul(page)).toEqual(['iuda/1 2027-01-06']);
  await page.clock.setFixedTime(new Date('2027-01-07T08:00:00'));
  await revine(page);
  await expect(buton).toContainText('Citit pe 6 ianuarie');
  await expect(buton).toContainText('Apasă dacă l-ai recitit');
});

test('la miezul nopții butonul se schimbă singur', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-05T23:59:40') });
  await page.goto(IUDA);
  const buton = page.locator('.am-citit');
  await buton.click();
  await expect(buton).toContainText('Citit azi');
  await page.clock.runFor(30_000);
  await expect(buton).toContainText('Citit pe 5 ianuarie');
});

test('ultima citire e datată după azi: se poate anula, fără mesaj de memorie plină', async ({ page }) => {
  await deschide(page, '2027-01-05', pe('2027-01-06', 'iuda/1'), IUDA);
  const buton = page.locator('.am-citit');
  await expect(buton).toContainText('Citit pe 6 ianuarie');
  await expect(buton).toContainText('Apasă ca să anulezi');
  await buton.click();
  await expect(buton).toContainText('Am citit');
  await expect(buton).not.toContainText('Nu s-a putut salva');
  expect(await jurnalul(page)).toEqual([]);
  await buton.click();
  expect(await jurnalul(page)).toEqual(['iuda/1 2027-01-05']);
});

test('memoria plină la anulare: mesajul rămâne', async ({ page }) => {
  await deschide(page, '2027-01-05', pe('2027-01-05', 'iuda/1'), IUDA);
  const buton = page.locator('.am-citit');
  await expect(buton).toContainText('din Biblie');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); }; });
  await buton.click();
  await expect(buton).toContainText('Nu s-a putut salva');
  await page.waitForTimeout(500); // socoteala vine după, asincron
  await expect(buton).toContainText('Nu s-a putut salva');
  await expect(buton).toHaveAttribute('aria-pressed', 'true');
});

test('media și barele spun același lucru; „14 zile” doar când sunt 14', async ({ page }) => {
  // 1 februarie intră în cele 14 zile până ieri, deci se vede și între bare
  await deschide(page, '2027-02-15', pe('2027-02-01', 'ioan/1'), '/biblia/citirea/istoric/');
  await expect(page.locator('.ist-bare i:not([data-gol])')).toHaveCount(1);
  await expect(page.locator('.ist-bare > span').first()).toHaveText('1');
  await expect(page.locator('.ist-bare > span').last()).toHaveText('14');

  await page.evaluate(() => (window as any).__citite.adauga('ioan/2', '2027-02-15'));
  await page.reload();
  await expect(page.locator('.ist-bare > span').last()).toHaveText('15');
  await expect(page.locator('.ist-bare i:not([data-gol])')).toHaveCount(1);
});

test('13 zile socotite nu se numesc 14', async ({ page }) => {
  await deschide(page, '2027-01-14', laRand(13, 5));
  await expect(page.locator('#ct-media')).toContainText('Media ta de până acum');
  await page.clock.setFixedTime(new Date('2027-01-15T10:00:00'));
  await page.reload();
  await expect(page.locator('#ct-media')).toContainText('Media ta pe 14 zile');
});

test('ritm sub un minut: o spune, nu se dă drept 1', async ({ page }) => {
  await deschide(page, '2027-02-10', pe('2027-02-01', '2-ioan/1'));
  await expect(page.locator('#ct-media')).toHaveText('Media ta pe 14 zile: sub un minut');
  await expect(page.locator('.ist-medie')).toContainText('În medie sub un minut pe zi');
  await expect(page.locator('#ct-minute')).not.toHaveText('1');
});

test('minutele cerute rămân aceleași când miști cursorul', async ({ page }) => {
  await deschide(page, '2027-01-10', pe('2027-01-02', 'ioan/1'));
  const cerute = () => page.locator('.tinta-nevoie').allTextContents();
  const la = await cerute();
  for (const m of ['10', '12', '24', '25', '37', '48', '49', '60']) {
    await page.locator('#ct-cursor').fill(m);
    expect(await cerute(), m).toEqual(la);
  }
});

test('cursorul și textul lui rămân la fel după ce scade ritmul', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await deschide(page, '2027-01-02', pe('2027-01-02', ...CHEI.slice(0, 60)));
  await page.locator('#ct-cursor').fill('90');
  await expect(page.locator('#ct-minute')).toHaveText('90');
  await page.evaluate(() => {
    const c = (window as any).__citite;
    c.jurnal().slice(5).forEach((i: any) => c.sterge(i.id));
    document.dispatchEvent(new Event('citiri'));
  });
  await expect(page.locator('#ct-minute')).toHaveText('90');
  await expect(page.locator('#ct-cursor')).toHaveValue('90');
});

for (const [azi, nume] of [['2027-01-01', 'cu numele cel mai lung'], ['2026-12-25', 'Crăciun'], ['2027-04-25', 'Florii'], ['2027-05-02', 'Paști']]) {
  test(`praznic pe un telefon mic: primele cărți se văd (${nume})`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await deschide(page, azi, pe(azi, 'facerea/1', 'matei/1'), '/biblia/');
    await expect(page.locator('#azi-citeste')).toBeVisible();
    await expect(page.locator('#azi-continua')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const carte = (await page.locator('[data-book-slug=matei]').boundingBox())!;
    const meniu = (await page.locator('#bottom-nav').boundingBox())!;
    expect(carte.y + carte.height).toBeLessThanOrEqual(meniu.y);
  });
}

for (const [nume, strica] of [
  ['blocată', () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocat', 'SecurityError'); } })],
  ['plină', () => { Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); }; }],
] as [string, () => void][]) {
  test(`memoria ${nume}: capitolul următor și derularea merg`, async ({ page }) => {
    const erori: string[] = [];
    page.on('pageerror', (e) => erori.push(e.message));
    await page.addInitScript(strica);
    await page.goto('/biblia/noul-testament/ioan/3');
    await page.click('#derulare-porneste');
    await page.click('#derulare-repede');
    await expect(page.locator('#derulare-nivel')).toHaveText('5');
    await page.click('#derulare-continua');
    await page.click('#derulare-opreste');
    await page.locator('.am-citit').first().scrollIntoViewIfNeeded();
    await expect(page.locator('[data-chapter-marker="4"]')).toBeAttached();
    await page.locator('[data-chapter-marker="4"]').evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - innerHeight * 0.3));
    await expect(page.locator('#header-normal h1')).toHaveText('Ioan 4');
    await page.waitForTimeout(400); // și poziția ținută minte la 300 ms după derulare
    expect(erori).toEqual([]);
  });
}

test('șters în istoric, apoi marcat din nou în altă filă: apare o singură dată', async ({ page }) => {
  await deschide(page, '2027-01-05', pe('2027-01-05', 'iuda/1', 'ioan/1'), '/biblia/citirea/istoric/');
  const azi = page.locator('[data-zi="2027-01-05"]');
  await azi.locator('.ist-cap').click();
  await azi.getByRole('button', { name: 'Șterge Iuda 1' }).click();
  await expect(azi.getByRole('button', { name: 'Anulează ștergerea: Iuda 1' })).toBeFocused();
  const alta = await altaFila(page, '/biblia/');
  await alta.evaluate(() => (window as any).__citite.adauga('iuda/1', '2027-01-05'));
  await expect(azi.locator('[data-capitol="iuda/1"]')).toHaveCount(1);
  await expect(azi.getByRole('button', { name: 'Șterge Iuda 1' })).toBeVisible();
});

test('mai multe capitole recitite: la plural', async ({ page }) => {
  await deschide(page, '2027-01-05', [
    ...pe('2027-01-02', 'ioan/1', 'ioan/2', 'ioan/3', 'iuda/1'), ...pe('2027-01-05', 'ioan/1', 'ioan/2', 'ioan/3', 'iuda/1'),
  ], '/biblia/citirea/istoric/');
  await expect(page.locator('[data-zi="2027-01-05"] .ist-rand')).toHaveText(['Ioan 1–3, recitite', 'Iuda 1, recitit']);
});

// ───────────── Ziua de început, aleasă de cititor ─────────────

const alegerea = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('inceput-citire')!));
const alege = async (page: Page, zi: string) => {
  await page.locator('#ct-schimba').click();
  await page.locator('#ct-zi').fill(zi);
  await page.getByRole('button', { name: 'Salvează' }).click();
};
const cititeNT = (page: Page) => page.locator('[data-testament=NT] .parcurs-cat');

test('„Începe de azi”: se vede în citirea ta, pe prima pagină, la capitol și în istoric', async ({ page }) => {
  await deschide(page, '2026-12-25', pe('2026-12-24', 'ioan/1'));
  await page.getByRole('button', { name: 'Începe de azi' }).click();
  await expect(page.locator('#ct-incepe')).toBeHidden();
  await expect(page.locator('#ct-data')).toBeFocused();
  await expect(page.locator('#ct-data')).toHaveText('0%');
  await expect(page.locator('#ct-inceput-text')).toHaveText('Ai început azi, 25 decembrie.');
  await expect(page.locator('.tinta-data')).toHaveText(['24 martie 2027', '24 aprilie 2027', '24 iunie 2027', '24 decembrie 2027']);
  expect((await alegerea(page)).data).toBe('2026-12-25');

  await page.goto(IUDA);
  await page.locator('.am-citit').click();
  await expect(page.locator('.am-citit')).toContainText('azi și sub 1% din Biblie');
  await page.goto('/biblia/');
  await expect(page.locator('#citirea')).toContainText('Termini pe');
  await expect(page.locator('#azi-continua')).toContainText('Continuă');
  await page.goto('/biblia/citirea/istoric/');
  await expect(page.locator('.ist-grafic h2')).toHaveText('De pe 25 decembrie');
  await expect(page.locator('.ist-hotar')).toContainText('Dinainte de 25 decembrie.');
});

test('o zi trecută numără și citirile de atunci, una mai târzie le lasă pe dinafară', async ({ page }) => {
  const jurnal = pe('2026-12-20', 'ioan/1', 'ioan/2');
  await deschide(page, '2026-12-25', jurnal);
  await alege(page, '2026-12-20');
  await expect(cititeNT(page)).toHaveText('2 din 260 de capitole');
  await expect(page.locator('#ct-schimba')).toBeFocused();
  const intai = await alegerea(page);
  await page.clock.setFixedTime(new Date('2026-12-24T10:00:00')); // ceasul dat înapoi
  await alege(page, '2026-12-21');
  await expect(cititeNT(page)).toHaveText('0 din 260 de capitole');
  await expect(page.locator('#ct-psalmi')).toContainText('Capitolele se numără de pe 21 decembrie');
  expect(Date.parse((await alegerea(page)).la)).toBeGreaterThan(Date.parse(intai.la));
  expect(await jurnalul(page)).toEqual(['ioan/1 2026-12-20', 'ioan/2 2026-12-20']);
});

test('data greșită, renunțarea și memoria plină nu schimbă nimic', async ({ page }) => {
  await deschide(page, '2026-12-25', []);
  await alege(page, '');
  await expect(page.locator('#ct-zi-eroare')).toContainText('Scrie ziua, luna și anul');
  await expect(page.locator('#ct-zi')).toBeFocused();
  await page.locator('#ct-zi').fill('2027-12-26');
  await page.keyboard.press('Enter');
  await expect(page.locator('#ct-zi-eroare')).toContainText('cel mult un an');
  await page.locator('#ct-zi').fill('2026-12-01');
  await page.evaluate(() => document.dispatchEvent(new Event('citiri'))); // redesenarea nu șterge ce s-a scris
  await expect(page.locator('#ct-zi')).toHaveValue('2026-12-01');
  await page.getByRole('button', { name: 'Renunță' }).click();
  await expect(page.locator('#ct-alege')).toBeHidden();
  await expect(page.locator('#ct-schimba')).toBeFocused();
  expect(await alegerea(page)).toBeNull();

  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); }; });
  await page.locator('#ct-incepe').click();
  await expect(page.locator('#ct-incepe-eroare')).toContainText('Nu s-a putut salva');
  await alege(page, '2026-12-01');
  await expect(page.locator('#ct-zi-eroare')).toContainText('Nu s-a putut salva');
  await expect(page.locator('#ct-data')).toHaveText('1 ianuarie 2027');
});

test('începutul stricat în memorie: rămâne 1 ianuarie, fără erori', async ({ page }) => {
  const erori: string[] = [];
  page.on('pageerror', (e) => erori.push(e.message));
  await deschide(page, '2026-12-25', []);
  for (const stricat of ['{', 'null', '[]', '{"data":"2026-02-30","la":"x"}', '{"data":5}']) {
    await page.evaluate((s) => localStorage.setItem('inceput-citire', s), stricat);
    await page.reload();
    await expect(page.locator('#ct-data'), stricat).toHaveText('1 ianuarie 2027');
  }
  await page.locator('#ct-incepe').click();
  await expect(page.locator('#ct-inceput-text')).toContainText('Ai început azi');
  expect(erori).toEqual([]);
});

test('începutul schimbat în altă filă ajunge pe toate ecranele deschise', async ({ page }) => {
  await deschide(page, '2026-12-25', pe('2026-12-25', 'iuda/1'));
  const file: Page[] = [];
  for (const cale of ['/biblia/', IUDA, '/biblia/citirea/istoric/', '/biblia/citirea/']) {
    const fila = await page.context().newPage();
    await fila.clock.setFixedTime(new Date('2026-12-25T10:00:00'));
    await fila.goto(cale);
    file.push(fila);
  }
  const [acasa, capitol, istoric, citirea] = file;
  await expect(acasa.locator('#citirea')).toContainText('Începi pe 1 ianuarie');
  await expect(capitol.locator('.am-citit')).toContainText('Provocarea începe pe');
  await expect(istoric.locator('.ist-grafic')).toBeHidden();
  await expect(citirea.locator('#ct-incepe')).toBeVisible();
  await page.locator('#ct-incepe').click();
  await expect(acasa.locator('#citirea')).toContainText('Termini pe');
  await expect(capitol.locator('.am-citit')).toContainText('din Biblie');
  await expect(istoric.locator('.ist-grafic h2')).toHaveText('De pe 25 decembrie');
  await expect(citirea.locator('#ct-incepe')).toBeHidden();
});

const zileDin = (de: string, pana: string) => {
  const zile: string[] = [];
  for (let d = Date.parse(de); d <= Date.parse(pana); d += 86_400_000) zile.push(new Date(d).toISOString().slice(0, 10));
  return zile;
};
const pericope = (zi: string, titlu: string) => citirileZilei(zi).filter((c) => c.titlu === titlu).map((c) => c.parti.map((p) => p.join(' ')).join('; '));

test('citirile zilei: fiecare zi din 2027 are citiri, iar versetele există în Biblia de pe site', () => {
  // Ultimul verset al fiecărui capitol, din antetele pericopelor
  const ultimul: Record<string, number> = {};
  for (const testament of ['VT', 'NT'] as const) {
    const radacina = join('src/content/biblia', testament);
    const dosare = new Map(readdirSync(radacina).map((d) => [parseInt(d, 10), join(radacina, d)]));
    for (const { code, slug } of BOOKS_METADATA[testament])
      for (const fisier of readdirSync(dosare.get(code)!).filter((n) => n.endsWith('.md'))) {
        const text = readFileSync(join(dosare.get(code)!, fisier), 'utf8');
        const cheie = `${slug}/${text.match(/^chapter:\s*(\d+)/m)![1]}`;
        ultimul[cheie] = Math.max(ultimul[cheie] ?? 0, Number(text.match(/^verses_end:\s*(\d+)/m)?.[1] ?? 0));
      }
  }
  for (const zi of zileDin('2026-12-27', '2027-12-31')) {
    const citiri = citirileZilei(zi);
    expect(citiri.length, zi).toBeGreaterThan(0);
    for (const [capitol, versete] of citiri.flatMap((c) => c.parti))
      for (const bucata of versete.split(',')) {
        const [de, pana = de] = bucata.split('-').map(Number);
        expect(de <= pana && pana <= ultimul[capitol], `${zi}: ${capitol} ${versete}`).toBe(true);
      }
  }
});

test('citirile zilei: regula de dinaintea Triodului și zilele verificate', () => {
  // 2026 a avut o săptămână în plus (31 de două ori), 2027 are cinci (32, apoi 28–31)
  expect([31, 32, 33, 34, 35, 36].map((s) => rand(s, 34))).toEqual([31, 31, 32, 33, 34, 35]);
  expect([31, 32, 33, 36, 37, 38, 39].map((s) => rand(s, 38))).toEqual([31, 32, 28, 31, 32, 33, 34]);

  expect(pericope('2027-01-02', 'Apostolul la Liturghie')).toEqual(['coloseni/1 1-6', '1-timotei/3 13-16; 1-timotei/4 1-5', 'galateni/5 22-26; galateni/6 1-2']);
  expect(pericope('2027-01-04', 'Evanghelia la Liturghie')).toEqual(['marcu/10 46-52']);
  expect(pericope('2027-01-11', 'La Vecernia din ajun')).toEqual(['solomon/5 16-23; solomon/6 1-3', 'solomon/3 1-9', 'solomon/4 7-15']);
  expect(pericope('2027-01-11', 'Evanghelia la Liturghie')).toEqual(['luca/19 37-44', 'matei/11 27-30']);
  expect(pericope('2027-03-15', 'La Ceasul al șaselea')).toEqual(['isaia/1 1-20']);
  expect(pericope('2027-03-15', 'La Vecernie')).toEqual(['facerea/1 1-13', 'pilde/1 1-20']);
  expect(pericope('2027-05-02', 'Evanghelia la Liturghie')).toEqual(['ioan/1 1-17']);
  // Toamna, Evanghelia de rând nu sare la Luca
  expect(pericope('2027-10-05', 'Evanghelia la Liturghie')).toEqual(['marcu/7 5-16', 'matei/10 37-42; matei/11 1']);
  expect(pericope('2027-01-05', 'La Ceasuri')).toHaveLength(12);
  expect(pericope('2027-12-24', 'La Ceasuri')).toHaveLength(12);
  expect(pericope('2027-03-20', 'Evanghelia la Liturghie')).toContain('ioan/5 24-30');
  // Duminica are o singură Evanghelie la Utrenie; pe 26 septembrie o are și Sfântul Ioan
  for (const zi of zileDin('2027-01-03', '2027-12-31').filter((z) => new Date(z).getUTCDay() === 0 && z !== '2027-05-02' && z !== '2027-09-26'))
    expect(pericope(zi, 'Evanghelia la Utrenie'), zi).toHaveLength(1);
});

test('rânduiala duminicilor, pe mai mulți ani', () => {
  const ani: Record<string, [string, ReturnType<typeof duminica>][]> = {
    toamna2023: [['2023-09-17', 'dupa-cruce'], ['2023-09-24', 18], ['2023-10-08', 20], ['2023-10-15', 21], ['2023-10-22', 23], ['2023-10-29', 24], ['2023-11-05', 22], ['2023-11-26', 30], ['2023-12-03', 31], ['2023-12-10', 27], ['2023-12-17', 28], ['2023-12-24', 'inainte-craciun']],
    toamna2026: [['2026-09-13', 'inainte-cruce'], ['2026-10-11', 21], ['2026-10-18', 20], ['2026-10-25', 23], ['2026-11-01', 22], ['2026-11-29', 30], ['2026-12-27', 'dupa-craciun']],
    iarna2024: [['2024-01-14', 29], ['2024-01-21', 32], ['2024-01-28', 14], ['2024-02-04', 15], ['2024-02-11', 16], ['2024-02-18', 17], ['2024-02-25', 33]],
    iarna2025: [['2025-01-19', 29], ['2025-01-26', 32], ['2025-02-02', 17], ['2025-02-09', 33]],
    iarna2027: [['2027-01-10', 'dupa-botez'], ['2027-01-17', 29], ['2027-01-24', 31], ['2027-01-31', 32], ['2027-02-07', 16], ['2027-02-14', 17], ['2027-02-21', 33]],
  };
  for (const [zi, care] of Object.values(ani).flat()) expect(duminica(zi), zi).toBe(care);
  // Sfântul Gheorghe se mută doar din Săptămâna Patimilor
  for (const [zi, tinut] of [['2021-04-23', true], ['2027-04-23', true], ['2022-04-23', false], ['2022-04-25', true], ['2019-04-29', true]] as const)
    expect(calculeazaCitirile(zi).some((c) => c.pentru === 'Sfântul Gheorghe'), zi).toBe(tinut);
  // Praznicele Domnului iau locul duminicii
  expect(calculeazaCitirile('2028-08-06').filter((c) => c.titlu === 'Evanghelia la Liturghie').map((c) => c.pentru)).toEqual(['Schimbarea la Față a Domnului']);
  // Orice duminică din timpul Octoihului are citiri, în orice an
  for (const zi of zileDin('2016-01-01', '2060-12-31').filter((z) => new Date(z).getUTCDay() === 0))
    expect(calculeazaCitirile(zi).some((c) => c.titlu === 'Evanghelia la Liturghie'), zi).toBe(true);
});

test('citirile zilei: steaua la cele citite, iar apăsarea deschide capitolul de la început', async ({ page }) => {
  await deschide(page, '2026-12-27', pe('2026-12-25', 'matei/2'));
  const randuri = page.locator('.zilei-rand');
  await expect(randuri).toHaveCount(6);
  await expect(page.locator('#ct-zilei h3')).toHaveText(['Evanghelia la Utrenie', 'Apostolul la Liturghie', 'Evanghelia la Liturghie']);
  await expect(page.locator('.zilei-rand[data-citit]')).toHaveCount(1);
  await expect(page.locator('.zilei-rand[data-citit]')).toContainText('citit pe 25 decembrie');
  await expect(page.locator('#ct-zilei-data')).toContainText('Mai ai 5 capitole de citit');
  await randuri.first().click();
  await expect(page).toHaveURL(/\/noul-testament\/ioan\/20\/?$/);
});

test('citirile zilei: o zi fără date nu arată nimic', async ({ page }) => {
  await deschide(page, '2028-01-03', []);
  await expect(page.locator('#ct')).toBeVisible();
  await expect(page.locator('#ct-zilei')).toBeHidden();
});
