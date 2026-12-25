import { test, expect } from '@playwright/test';
import { pasti, praznicul } from '../src/lib/calendar';
import { CITIRI } from '../src/lib/citire';
import { existsSync } from 'node:fs';
import { BOOKS_METADATA } from '../src/lib/bible-books';
import { salturi } from '../src/lib/referinta';
import { PRAZNUIRI } from '../src/lib/chipuri';

const zi = (an: number, luna: number, z: number) => new Date(Date.UTC(an, luna - 1, z));

test('Paștile ortodoxe, pe ani cunoscuți', () => {
  const stiute = { 2024: '05-05', 2025: '04-20', 2026: '04-12', 2027: '05-02', 2028: '04-16' };
  for (const [an, data] of Object.entries(stiute)) {
    expect(pasti(Number(an)).toISOString().slice(5, 10)).toBe(data);
  }
});

test('praznicele fixe și cele legate de Paști', () => {
  expect(praznicul(zi(2026, 12, 25))?.nume).toBe('Nașterea Domnului');
  expect(praznicul(zi(2026, 4, 12))?.nume).toBe('Învierea Domnului');
  expect(praznicul(zi(2026, 5, 21))?.nume).toBe('Înălțarea Domnului');
  expect(praznicul(zi(2026, 5, 31))?.nume).toBe('Pogorârea Sfântului Duh');
  expect(praznicul(zi(2026, 7, 7))).toBeNull();
});

test('citirea pe rând acoperă cele 89 de capitole, iar prăznuirile duc la pagini existente', () => {
  expect(CITIRI).toHaveLength(89);
  for (const slug of Object.values(PRAZNUIRI).flat()) {
    expect(existsSync(`src/content/personalitati/${slug}.md`), slug).toBe(true);
  }
});

test('la praznic, Evanghelia lui duce la capitol, iar „Am citit” aprinde steaua', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00'));
  await page.goto('/biblia');
  await expect(page.locator('#azi-zi')).toHaveText('25');
  await expect(page.locator('#azi-citeste')).toContainText('Nașterea Domnului');
  await page.locator('.bolta').scrollIntoViewIfNeeded();
  await expect(page.locator('#azi-stele')).toHaveText('Fiecare capitol citit aprinde o stea.');

  await page.locator('#azi-citeste').click();
  const buton = page.locator('.am-citit').first();
  await buton.click();
  await expect(buton).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/biblia');
  await page.locator('.bolta').scrollIntoViewIfNeeded();
  await expect(page.locator('#azi-stele')).toHaveText('O stea aprinsă din 1346.');
  await expect(page.locator('#azi-citeste')).toContainText('Recitește');
});

test('în zilele obișnuite rămâne doar rândul citirii, iar chipul zilei ține calendarul', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00'));
  await page.goto('/biblia');
  await expect(page.locator('#chip-nume')).toContainText('Ștefan');
  await expect(page.locator('#azi-citeste')).toBeHidden();
  await expect(page.locator('#citirea')).toBeVisible();
});

test('trimiterile scrise pe scurt', () => {
  const carti = (['VT', 'NT'] as const).flatMap((t) =>
    BOOKS_METADATA[t].map((b) => ({ slug: b.slug, testament: t, chapters: b.chapters, fullName: b.name_ro })));
  const prima = (s: string) => salturi(s, carti)[0]?.href.replace(/^\/biblia\/[^/]+\//, '');
  expect(prima('ps 50')).toBe('psalmi/50');
  expect(prima('Psalmul 118')).toBe('psalmi/118');
  expect(prima('psalm50')).toBe('psalmi/50');
  expect(prima('ioan 3 16')).toBe('ioan/3#v16');
  expect(prima('Ioan 3:16-18')).toBe('ioan/3#v16');
  expect(prima('1 cor 13')).toBe('1-corinteni/13');
  expect(prima('I Corinteni 13,4')).toBe('1-corinteni/13#v4');
  expect(prima('1ioan 4')).toBe('1-ioan/4');
  expect(prima('fapte 2')).toBe('faptele-apostolilor/2');
  expect(prima('ieș. 3')).toBe('iesirea/3');
  expect(prima('ioan 99')).toBeUndefined();
  expect(prima('lumina')).toBeUndefined();
});

test('pe telefon, căutarea și primele cărți se văd fără derulare, iar „ps 50” + Enter deschide psalmul', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/biblia');
  await expect(page.locator('#bible-search-input')).toBeInViewport();
  await expect(page.locator('[data-book-slug=matei]')).toBeInViewport();
  await page.fill('#bible-search-input', 'ps 50');
  await expect(page.locator('#salt a')).toHaveText(/Psalmul 50/);
  await expect(page.locator('#azi')).toBeHidden();
  await page.press('#bible-search-input', 'Enter');
  await page.waitForURL('**/psalmi/50');
});

test('căutarea pe pași găsește textul versetului', async ({ page }) => {
  await page.goto('/biblia');
  await page.click('#mode-verse');
  await page.click('[data-book-slug=ioan]');
  await page.locator('.vf-ch-btn[data-ch="3"]').click();
  await page.fill('#vf-verse-num', '16');
  await page.click('#vf-search-btn');
  await expect(page.locator('#vf-result a')).toContainText('Căci Dumnezeu așa a iubit lumea');
});

test('recitirea păstrează steaua și schimbă ziua', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00'));
  await page.goto('/biblia/noul-testament/iuda/1');
  await page.evaluate(() => localStorage.setItem('citite', '{"iuda/1":"2026-12-12"}'));
  await page.reload();
  const buton = page.locator('.am-citit');
  const data = () => page.evaluate(() => JSON.parse(localStorage.citite)['iuda/1']);
  await expect(buton).toContainText('Citit pe 12 decembrie');
  await buton.click();
  await expect(buton).toHaveAttribute('aria-pressed', 'true');
  expect(await data()).toBe('2026-12-27');
  await buton.click(); // apăsare greșită: revine la ziua dinainte
  expect(await data()).toBe('2026-12-12');
});

test('derularea automată curge: textul urcă puțin la fiecare imagine, nu din pixel în pixel', async ({ page }) => {
  await page.goto('/biblia/noul-testament/ioan/1');
  await page.click('#derulare-porneste');
  const { pasi, secunde } = await page.evaluate(() => new Promise<{ pasi: number[]; secunde: number }>((gata) => {
    const text = document.querySelector('.versete')!;
    const v: [number, number][] = [];
    const cadru = (t: number) => {
      v.push([t, text.getBoundingClientRect().top]);
      if (v.length < 120) requestAnimationFrame(cadru);
      else gata({ pasi: v.slice(1).map((x, i) => v[i][1] - x[1]), secunde: (v.at(-1)![0] - v[0][0]) / 1000 });
    };
    requestAnimationFrame(cadru);
  }));
  expect(pasi.filter((d) => d > 0).length).toBeGreaterThan(pasi.length * 0.9);
  expect(Math.min(...pasi)).toBeGreaterThanOrEqual(-0.01); // niciodată înapoi
  // Viteza 4: 12 pixeli pe secundă la un rând de 28
  const urcat = pasi.reduce((a, b) => a + b);
  expect(urcat / secunde).toBeGreaterThan(12);
  expect(urcat / secunde).toBeLessThan(16);
  await page.click('#derulare-opreste');
  await expect(page.locator('#chapters-content')).not.toHaveAttribute('style', /transform/);
});

test('derularea automată merge, își schimbă viteza și se oprește la steaua capitolului', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/biblia/noul-testament/ioan/1');
  await page.evaluate(() => localStorage.setItem('derulare-viteza', '9'));
  await page.reload();
  await page.click('#derulare-porneste');
  await expect(page.locator('#derulare')).toBeVisible();
  await page.click('#derulare-repede');
  await expect(page.locator('#derulare-nivel')).toHaveText('10');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40);

  // Aproape de sfârșitul capitolului: se oprește singură, cu steaua pe ecran
  await page.evaluate(() => {
    const r = document.querySelector('.am-citit')!.getBoundingClientRect();
    scrollBy(0, r.top + r.height / 2 - innerHeight * 0.65);
  });
  await expect(page.locator('#derulare')).toBeHidden({ timeout: 8000 });
  await expect(page.locator('.am-citit').first()).toBeInViewport();
  const oprit = await page.evaluate(() => scrollY);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => scrollY)).toBe(oprit);
});

test('„Continuă” duce la capitolul la care ai ajuns derulând', async ({ page }) => {
  await page.goto('/biblia/noul-testament/ioan/3');
  // Capitolul următor se încarcă abia când te apropii de el
  await page.locator('.am-citit').first().scrollIntoViewIfNeeded();
  await expect(page.locator('[data-chapter-marker="4"]')).toBeAttached();
  await page.locator('[data-chapter-marker="4"]').evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - innerHeight * 0.3));
  await expect(page).toHaveURL(/ioan\/4$/);
  await page.goto('/biblia');
  await expect(page.locator('#azi-continua')).toHaveText('Continuă Ioan 4');
});
