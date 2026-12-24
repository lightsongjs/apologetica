import { test, expect, type Page } from '@playwright/test';
import { calculeaza } from '../src/lib/plan-citire';
import { cuvinteCapitole } from '../src/lib/cuvinte-capitole';
import { cate, minuteTinta, ritmAratat, ziua } from '../src/lib/citirea-ui';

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

test('pluralele și rotunjirea nu se contrazic', () => {
  expect([0, 1, 2, 19, 20, 101, 119, 120].map((n) => cate(n, 'o zi', 'zile')))
    .toEqual(['0 zile', 'o zi', '2 zile', '19 zile', '20 de zile', '101 zile', '119 zile', '120 de zile']);
  for (let ritm = 0.1; ritm < 60; ritm += 0.37) for (let nevoie = 0.1; nevoie < 60; nevoie += 0.41) {
    const atinsa = nevoie <= ritm;
    const m = minuteTinta({ minutePeZi: nevoie, atinsa }, ritm);
    expect(m.nevoie <= ritmAratat(ritm)).toBe(atinsa);
    expect(m.inca).toBe(Math.max(0, m.nevoie - ritmAratat(ritm)));
  }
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

test('în mers: data, ținta urmată și „Ritmul meu”', async ({ page }) => {
  const jurnal = laRand(30, 6, [19, 25]);
  const rez = calculeaza(jurnal, CUVINTE, '2027-01-30');
  await deschide(page, '2027-01-30', jurnal);
  await expect(page.locator('#ct-data')).toHaveText(ziua(rez.dataFinal!, '2027-01-30'));
  await expect(page.locator('#ct-procent')).toHaveText(`Ai citit ${Math.floor(rez.procent)}% din Biblie`);
  await expect(page.locator('.tinta[data-aleasa]')).toHaveCount(1);
  await expect(tinta(page, rez.tintaUrmata!)).toContainText('În grafic');
  await expect(page.locator('#ct-media')).toHaveText(`Media ta pe 14 zile: ${Math.round(rez.ritm!)} min`);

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
  const rez = calculeaza(jurnal, CUVINTE, '2027-03-02');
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
