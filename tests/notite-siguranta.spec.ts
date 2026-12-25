/** Notițele sunt ale cititorului: niciun text nu se pierde și nu se înlocuiește pe tăcute. */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Notita } from '../src/lib/notite';
import { notaMarkdown } from '../src/lib/notite-export';

const IOAN3 = '/biblia/noul-testament/ioan/3';
const LISTA = '/biblia/notite/';
const V16 = 'Căci Dumnezeu așa a iubit lumea';
const nota = (id: string, a: number, b: number, rest: Partial<Notita> = {}, v = 16): Notita => ({
  id, capitol: 'ioan/3', deLa: { v, o: a }, panaLa: { v, o: b }, text: v === 16 ? V16.slice(a, b) : `text ${id}`,
  creat: '2026-12-20T10:00:00.000Z', modificat: '2026-12-20T10:00:00.000Z', ...rest,
});

async function cu(page: Page, note: unknown[], unde = IOAN3) {
  await page.goto(LISTA);
  await page.evaluate((n) => { localStorage.notite = JSON.stringify(n); }, note);
  await page.goto(unde);
}
async function selecteaza(page: Page, v: number, a: number, b: number) {
  await page.evaluate(([v, a, b]) => {
    const n = document.querySelector(`.verse[data-v="${v}"]`)!.lastChild!;
    n.parentElement!.scrollIntoView({ block: 'center' });
    getSelection()!.setBaseAndExtent(n, a, n, b);
  }, [v, a, b]);
  await expect(page.locator('#sel-bara')).toBeVisible();
}
async function ciornaNoua(page: Page, v: number, text: string) {
  await selecteaza(page, v, 0, 12);
  await page.click('[data-sel=noteaza]');
  await page.fill('#nota-text', text);
  await page.keyboard.press('Escape');
  await expect(page.locator('#nota-dialog')).toBeHidden();
}
const vii = async (page: Page): Promise<string[]> =>
  (await page.evaluate(() => JSON.parse(localStorage.notite ?? '[]'))).filter((n: Notita) => !n.sters).map((n: Notita) => n.nota ?? '').sort();
const ciorne = (page: Page): Promise<string[]> =>
  page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('notite-ciorne') ?? '{}')).map((c: any) => c.nota).sort());
const memoriePlina = (page: Page) =>
  page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); }; });
const rand = (page: Page, id: string) => page.locator(`#nt-lista > li[data-id="${id}"]`);
const buton = (loc: Page | Locator, name: string | RegExp) => loc.getByRole('button', { name });
async function modificaInLista(page: Page, id: string, text: string) {
  await buton(rand(page, id), /Modifică notița/).click();
  await rand(page, id).locator('textarea').fill(text);
  await buton(rand(page, id), 'Salvează').click();
}

test('1. o ciornă veche nu ia locul unei notițe mai noi: se oferă separat, iar la salvare rămân amândouă', async ({ page }) => {
  await cu(page, [nota('a', 0, 19, { nota: 'vechi' })]);
  await page.locator('mark').first().click();
  await page.fill('#nota-text', 'ciorna veche');
  await page.keyboard.press('Escape');
  // Aceeași notiță, schimbată între timp fără să știe de ciornă (alt dispozitiv)
  await page.evaluate(() => { const [n] = JSON.parse(localStorage.notite); n.nota = 'varianta bună'; localStorage.notite = JSON.stringify([n]); });
  await page.reload();
  await page.locator('mark').first().click();
  await expect(page.locator('#nota-text')).toHaveValue('varianta bună');
  await expect(page.locator('#nota-ciorna')).toContainText('ciorna veche');
  await page.click('#nota-salveaza');
  expect(await vii(page)).toEqual(['varianta bună']);
  expect(await ciorne(page)).toEqual(['ciorna veche']);

  await page.locator('mark').first().click();
  await page.click('#nota-ciorna-da');
  await expect(page.locator('#nota-text')).toHaveValue('ciorna veche');
  await expect(page.locator('#nota-schimbata')).toBeVisible();
  await page.click('#nota-salveaza');
  expect(await vii(page)).toEqual(['ciorna veche', 'varianta bună']);
  expect(await ciorne(page)).toEqual([]);
});

test('1b. ce scrii lângă o ciornă veche nu o șterge', async ({ page }) => {
  await cu(page, [nota('a', 0, 19, { nota: 'salvat' })]);
  await page.evaluate((n) => {
    // Forma de dinainte: cheia e id-ul, fără textul de la care a pornit
    localStorage.setItem('notite-ciorne', JSON.stringify({ a: { ...n, nota: 'ciornă din versiunea veche', ref: 'Ioan 3:16', la: 1 } }));
  }, nota('a', 0, 19));
  await page.locator('mark').first().click();
  await expect(page.locator('#nota-text')).toHaveValue('salvat');
  await page.fill('#nota-text', 'altceva');
  expect(await ciorne(page)).toEqual(['altceva', 'ciornă din versiunea veche']);
  await page.click('#nota-ciorna-da'); // trec de la una la alta, fără să pierd vreuna
  await expect(page.locator('#nota-text')).toHaveValue('ciornă din versiunea veche');
  expect(await ciorne(page)).toEqual(['altceva', 'ciornă din versiunea veche']);
});

test('2. două file: ce nu s-a schimbat nu se scrie, iar două texte diferite rămân amândouă', async ({ page, context }) => {
  await cu(page, [nota('a', 0, 19, { nota: 'vechi' })]);
  const alta = await context.newPage();
  await alta.goto(LISTA);

  // Caseta deschisă și neatinsă arată textul nou
  await page.locator('mark').first().click();
  await modificaInLista(alta, 'a', 'nou din listă');
  await expect(page.locator('#nota-text')).toHaveValue('nou din listă');
  await page.click('#nota-salveaza');
  expect(await vii(page)).toEqual(['nou din listă']);

  // Și invers, în listă
  await buton(rand(alta, 'a'), /Modifică notița/).click();
  await page.locator('mark').first().click();
  await page.fill('#nota-text', 'nou din capitol');
  await page.click('#nota-salveaza');
  await expect(rand(alta, 'a').locator('textarea')).toHaveValue('nou din capitol');
  await buton(rand(alta, 'a'), 'Salvează').click();
  expect(await vii(page)).toEqual(['nou din capitol']);

  // Amândoi scriu: rămân amândouă textele
  await page.locator('mark').first().click();
  await page.fill('#nota-text', 'scris în capitol');
  await modificaInLista(alta, 'a', 'scris în listă');
  await expect(page.locator('#nota-schimbata')).toBeVisible();
  await page.click('#nota-salveaza');
  await expect(page.locator('#sel-mesaj')).toContainText('Ambele texte sunt în Notițe');
  expect(await vii(page)).toEqual(['scris în capitol', 'scris în listă']);

  // La fel din listă
  await buton(rand(alta, 'a'), /Modifică notița/).click();
  await rand(alta, 'a').locator('textarea').fill('lista, a doua oară');
  await page.evaluate(() => { const l = JSON.parse(localStorage.notite); l[0].nota = 'de pe telefon'; localStorage.notite = JSON.stringify(l); });
  await expect(rand(alta, 'a')).toContainText('rămân amândouă');
  await buton(rand(alta, 'a'), 'Salvează').click();
  await expect(rand(alta, 'a')).toContainText('Am păstrat amândouă textele');
  expect(await vii(page)).toEqual(['de pe telefon', 'lista, a doua oară', 'scris în listă']);
});

test('2b. „Anulează” nu pune înapoi un text vechi peste unul mai nou din altă filă', async ({ page, context }) => {
  await cu(page, [nota('a', 0, 19, { nota: 'vechi' })]);
  const alta = await context.newPage();
  await alta.goto(LISTA);
  await page.locator('mark').first().click();
  await page.fill('#nota-text', 'din capitol');
  await page.click('#nota-salveaza');
  await modificaInLista(alta, 'a', 'cel mai nou');
  await page.click('#sel-mesaj-actiune');
  expect(await vii(page)).toEqual(['cel mai nou']);
  await expect(page.locator('#sel-mesaj')).toContainText('a rămas cum e acum');
});

test('3. ce scrii în listă rămâne ciornă dacă pagina se închide, iar „Renunță” se poate anula', async ({ page, context }) => {
  await cu(page, [nota('a', 0, 19, { nota: 'vechi' })], LISTA);
  await buton(rand(page, 'a'), /Modifică notița/).click();
  await rand(page, 'a').locator('textarea').fill('scris mult');
  await page.close({ runBeforeUnload: false });

  const p = await context.newPage();
  await p.goto(LISTA);
  await expect(p.locator('#nt-ciorne')).toContainText('scris mult');
  await buton(rand(p, 'a'), /Modifică notița/).click();
  await expect(rand(p, 'a').locator('textarea')).toHaveValue('scris mult');
  await buton(rand(p, 'a'), 'Renunță').click();
  await expect(p.locator('#nt-ciorne')).toBeHidden();
  await expect(buton(rand(p, 'a'), 'Anulează')).toBeFocused();
  await buton(rand(p, 'a'), 'Anulează').click();
  await expect(p.locator('#nt-ciorne')).toContainText('scris mult');
  await p.goto(IOAN3); // aceeași ciornă, și în capitol
  await p.locator('mark').first().click();
  await expect(p.locator('#nota-text')).toHaveValue('scris mult');
});

test('4. eroarea la salvare apare lângă notița la care scrii', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await cu(page, Array.from({ length: 20 }, (_, i) => nota(`n${i}`, 0, 10, { nota: `nota ${i}` }, i + 1)), LISTA);
  await memoriePlina(page);
  await modificaInLista(page, 'n15', 'ceva');
  await expect(page.locator('#nt-eroare')).toContainText('Nu s-a putut salva');
  await expect(page.locator('#nt-eroare')).toBeInViewport();
  await expect(rand(page, 'n15').locator('#nt-eroare')).toHaveCount(1);
  await buton(rand(page, 'n16'), /Modifică notița/).click();
  await expect(page.locator('#nt-eroare')).toContainText('Salvează întâi');
  await expect(page.locator('#nt-eroare')).toBeInViewport();
});

test('5. ciornele se văd toate în Notițe: se continuă, se șterg cu anulare și intră în „Exportă tot”', async ({ page }) => {
  await page.goto(IOAN3);
  await ciornaNoua(page, 16, 'ciorna unu');
  await ciornaNoua(page, 17, 'ciorna doi');
  await page.reload();
  await expect(page.locator('#sel-mesaj')).toContainText('Ai 2 notițe nesalvate');
  await page.click('#sel-mesaj-actiune');
  await expect(page).toHaveURL(/\/biblia\/notite\/$/);
  await expect(page.locator('#nt-gol')).toBeHidden();
  const lista = page.locator('#nt-ciorne-lista > li');
  await expect(lista).toHaveCount(2);

  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#nt-export')]);
  const fisier = await readFile(await d.path(), 'utf8');
  expect(fisier).toContain('# Ciorne nesalvate');
  expect(fisier).toMatch(/## Ioan 3:16 \(ciornă nesalvată\)[^#]*ciorna unu/);
  expect(fisier).toContain('ciorna doi');

  await buton(page, 'Șterge ciorna: Ioan 3:17').click();
  expect(await ciorne(page)).toEqual(['ciorna unu']);
  await buton(page, 'Anulează').click();
  expect(await ciorne(page)).toEqual(['ciorna doi', 'ciorna unu']);

  await buton(page, 'Continuă ciorna: Ioan 3:16').click();
  await expect(page.locator('#nt-ciorne textarea')).toBeFocused();
  await page.keyboard.type(', gata');
  await buton(page, 'Salvează').click();
  expect(await vii(page)).toEqual(['ciorna unu, gata']);
  expect(await ciorne(page)).toEqual(['ciorna doi']);
  await expect(page.locator('#nt-lista .nt-fapte button').first()).toBeFocused();
});

test('6. „Anulează” după salvare lasă textul ciornă, iar butonul de ștergere spune și de notiță', async ({ page }) => {
  await page.goto(IOAN3);
  await selecteaza(page, 16, 0, 19);
  await page.click('[data-sel=noteaza]');
  await page.fill('#nota-text', 'o notiță lungă');
  await page.click('#nota-salveaza');
  await page.click('#sel-mesaj-actiune');
  expect(await vii(page)).toEqual([]);
  expect(await ciorne(page)).toEqual(['o notiță lungă']);
  await expect(page.locator('#sel-mesaj')).toContainText('Textul a rămas ciornă');
  await page.click('#sel-mesaj-actiune');
  await expect(page.locator('#nota-text')).toHaveValue('o notiță lungă');
  await page.click('#nota-salveaza');
  expect(await vii(page)).toEqual(['o notiță lungă']);
  expect(await ciorne(page)).toEqual([]);

  await page.locator('mark').first().click();
  await expect(page.locator('#nota-sterge')).toHaveText('Șterge evidențierea și notița');
  await page.click('#nota-sterge');
  await expect(page.locator('#sel-mesaj')).toContainText('Evidențierea și notița au fost șterse');
  await page.click('#sel-mesaj-actiune');
  expect(await vii(page)).toEqual(['o notiță lungă']);
});

test.describe('fără service worker, ca să pot ține capitolul în loc', () => {
  test.use({ serviceWorkers: 'block' });

  test('7. selecția trasă în sus rămâne întreagă când se încarcă un capitol sau se schimbă evidențierile', async ({ page }) => {
    let da = () => {};
    await page.route('**/api/noul-testament/ioan/4.json', async (r) => { await new Promise<void>((gata) => { da = gata; }); await r.continue(); });
    await page.goto(IOAN3);
    await page.locator('.verse[data-v="30"]').first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(400);
    const loc = (v: number) => page.locator(`.verse[data-v="${v}"]`).first().evaluate((e) => {
      const r = [...e.getClientRects()].at(-1)!;
      return [r.left + r.width / 2, r.top + r.height / 2] as const;
    });
    const [a, b, c] = [await loc(32), await loc(29), await loc(27)];
    const sel = () => page.evaluate(() => {
      const s = getSelection()!;
      const inapoi = !!(s.anchorNode!.compareDocumentPosition(s.focusNode!) & Node.DOCUMENT_POSITION_PRECEDING);
      return { inapoi, text: s.toString().replace(/\s+/g, ' ') };
    });
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: 5 });
    const inainte = await sel();
    expect(inainte.inapoi).toBe(true);
    da();
    await expect(page.locator('.capitol')).toHaveCount(2);
    expect(await sel()).toEqual(inainte);
    // O evidențiere venită din altă parte taie chiar textul selectat
    await page.evaluate(() => {
      const t = document.querySelector('.verse[data-v="30"]')!.lastChild!.textContent!;
      localStorage.notite = JSON.stringify([{ id: 'x', capitol: 'ioan/3', deLa: { v: 30, o: 2 }, panaLa: { v: 30, o: 9 }, text: t.slice(2, 9), creat: '2026-12-20T10:00:00.000Z', modificat: '2026-12-20T10:00:00.000Z' }]);
      dispatchEvent(new Event('notite-schimbate'));
    });
    await expect(page.locator('mark')).toHaveCount(1);
    expect(await sel()).toEqual(inainte);
    await page.mouse.move(...c, { steps: 4 });
    const dupa = await sel();
    await page.mouse.up();
    expect(dupa.inapoi).toBe(true);
    expect(dupa.text.length).toBeGreaterThan(inainte.text.length);
    expect(dupa.text.endsWith(inainte.text.slice(-20))).toBe(true);
  });
});

test('8. memoria plină: avertizează cât scrii și nu lasă caseta să se închidă din greșeală', async ({ page }) => {
  await page.goto(IOAN3);
  await selecteaza(page, 16, 0, 19);
  await page.click('[data-sel=noteaza]');
  await memoriePlina(page);
  await page.fill('#nota-text', 'text prețios');
  await expect(page.locator('#nota-eroare')).toContainText('copiază-l');
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  await page.locator('#nota-dialog').evaluate((d: HTMLDialogElement) => d.close()); // închiderea pe care n-o putem opri
  await page.waitForTimeout(100);
  await expect(page.locator('#nota-dialog')).toBeVisible();
  await expect(page.locator('#nota-text')).toHaveValue('text prețios');
  await page.click('#nota-renunta');
  await expect(page.locator('#nota-dialog')).toBeHidden();

  // În listă, „Exportă tot” îl scoate și dacă nu încape nicăieri
  const p = await page.context().newPage();
  await cu(p, [nota('a', 0, 19)], LISTA);
  await memoriePlina(p);
  await buton(rand(p, 'a'), /Scrie o notiță/).click();
  await p.keyboard.type('doar pe ecran');
  await expect(rand(p, 'a').locator('#nt-eroare')).toContainText('Exportă tot');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#nt-export')]);
  expect(await readFile(await d.path(), 'utf8')).toContain('doar pe ecran');
});

test('9. listele din liste își păstrează treptele în Markdown', () => {
  const lista = '- a\n    - sub\n        - sub sub\n\n    încă un rând\n1. unu\n\t- cu tab';
  expect(notaMarkdown(lista)).toBe(lista);
  expect(notaMarkdown('text\n\n    cod\n\n\t- nici aici')).toBe('text\n\ncod\n\n- nici aici');
  expect(notaMarkdown('- a\n\nparagraf\n\n    cod')).toBe('- a\n\nparagraf\n\ncod');
});

test('10. o notiță prea lungă pentru Obsidian: spune înainte de apăsare', async ({ page }) => {
  await cu(page, [nota('a', 0, 19, { nota: 'ă'.repeat(4000) })], LISTA);
  await expect(page.locator('#nt-trimite a')).toBeVisible();
  await expect(page.locator('#nt-loturi')).toContainText('Textul e foarte lung și în Obsidian poate ajunge tăiat. „Exportă tot” salvează totul întreg');
});

test('11. o evidențiere acoperită cu totul de altele se poate deschide', async ({ page }) => {
  await cu(page, [nota('lung', 0, 20, { nota: 'nota lungă' }), nota('s1', 0, 10), nota('s2', 10, 20)]);
  await page.locator('mark').first().click();
  await expect(page.locator('#nota-text')).toHaveValue('');
  await page.click('#nota-alta');
  await expect(page.locator('#nota-text')).toHaveValue('nota lungă');
  await page.fill('#nota-text', 'nota lungă, începută');
  await page.click('#nota-alta'); // ce ai început rămâne ciornă
  await expect(page.locator('#nota-text')).toHaveValue('');
  expect(await ciorne(page)).toEqual(['nota lungă, începută']);
});

test('12. focusul nu se pierde după salvare și ștergere, iar mesajul așteaptă cât ești pe el', async ({ page }) => {
  await page.clock.install();
  await page.goto(IOAN3);
  await selecteaza(page, 16, 0, 19);
  await page.clock.runFor(500);
  await page.click('[data-sel=noteaza]');
  await page.keyboard.type('abc');
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('mark')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.locator('#nota-sterge').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sel-mesaj-actiune')).toBeFocused();
  await page.clock.runFor(20_000);
  await expect(page.locator('#sel-mesaj')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('mark')).toBeFocused();

  await page.locator('mark').click();
  await page.click('#nota-sterge');
  await expect(page.locator('.verse[data-v="16"]')).toBeFocused();
  await page.locator('#sel-mesaj').hover();
  await page.clock.runFor(20_000);
  await expect(page.locator('#sel-mesaj')).toBeVisible();
  await page.mouse.move(5, 5);
  await page.clock.runFor(3000);
  await expect(page.locator('#sel-mesaj')).toBeHidden();
});

test('13. inițiala mare se colorează odată cu evidențierea care începe la versetul 1', async ({ page }) => {
  await page.goto(IOAN3);
  const fond = () => page.evaluate(() => getComputedStyle(document.querySelector('.versete')!, '::first-letter').backgroundColor);
  const fara = await fond();
  await selecteaza(page, 1, 0, 12);
  await page.click('[data-sel=evidentiaza]');
  expect(await fond()).toBe(await page.evaluate(() => getComputedStyle(document.querySelector('mark')!).backgroundColor));
  await page.click('#sel-mesaj-actiune');
  expect(await fond()).toBe(fara);
});

test('14. ce nu se mai poate citi se spune mereu și iese în „Exportă tot”', async ({ page }) => {
  await cu(page, [nota('a', 0, 19), { id: 'z', nota: 'prețioasă', capitol: 'ioan/3' }], LISTA);
  await expect(page.locator('#nt-stricat')).toBeVisible();
  await expect(rand(page, 'a')).toBeVisible();
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#nt-export')]);
  expect(await readFile(await d.path(), 'utf8')).toContain('prețioasă');

  await page.evaluate(() => { localStorage.notite = '[{stricat'; });
  await page.goto(IOAN3);
  await selecteaza(page, 16, 0, 19);
  await page.click('[data-sel=evidentiaza]');
  await page.goto(LISTA);
  await expect(page.locator('#nt-lista > li')).toHaveCount(1);
  await expect(page.locator('#nt-stricat')).toBeVisible();
});
