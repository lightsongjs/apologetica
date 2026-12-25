import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import * as N from '../src/lib/notite';
import { intrareMarkdown, legaturaObsidian, limitaLegaturii, loturi, notaMarkdown, totMarkdown, trimiterea } from '../src/lib/notite-export';

const PAGINA = '/biblia/notite/';
const nota = (id: string, capitol: string, v: number, text: string, rest: Partial<N.Notita> = {}): N.Notita => ({
  id, capitol, deLa: { v, o: 0 }, panaLa: { v, o: text.length }, text,
  creat: '2026-12-20T10:00:00.000Z', modificat: '2026-12-20T10:00:00.000Z', ...rest,
});
const noua = { capitol: 'ioan/3', deLa: { v: 16, o: 0 }, panaLa: { v: 16, o: 5 }, text: 'Că aș' };

/* ── Memoria, fără pagină ── */

test.describe('memoria', () => {
  let date: Map<string, string>;
  let plina: boolean;
  let blocata: boolean;
  let anuntate: number;
  test.beforeEach(() => {
    date = new Map(); plina = blocata = false; anuntate = 0;
    const g = globalThis as any;
    g.window = new EventTarget();
    g.window.addEventListener('notite-schimbate', () => anuntate++);
    const memorie = {
      getItem: (k: string) => date.get(k) ?? null,
      setItem: (k: string, v: string) => { if (plina) throw new Error('QuotaExceededError'); date.set(k, v); },
    };
    Object.defineProperty(g, 'localStorage', { configurable: true, get: () => { if (blocata) throw new Error('SecurityError'); return memorie; } });
  });
  test.afterEach(() => { delete (globalThis as any).window; delete (globalThis as any).localStorage; });
  const scrise = () => JSON.parse(date.get('notite')!);

  test('fiecare scriere recitește memoria: ce a adăugat altă filă rămâne', () => {
    const a = N.adauga(noua)!;
    date.set('notite', JSON.stringify([...scrise(), nota('alta', 'matei/1', 2, 'din altă filă'), { viitor: true }]));
    const b = N.adauga({ ...noua, nota: '  gând  ' })!;
    expect(N.toate().map((n) => n.id)).toEqual(['alta', a.id, b.id]); // ordinea din Biblie
    expect(N.toate()[2].nota).toBe('gând');
    expect(scrise()).toContainEqual({ viitor: true }); // ce nu înțelegem se păstrează
    expect(anuntate).toBe(2);
  });

  test('JSON stricat: nu se pierde, se pune deoparte la prima scriere', () => {
    date.set('notite', '[{"id":');
    expect(N.stareaMemoriei()).toBe('stricata');
    expect(N.toate()).toEqual([]);
    expect(N.adauga(noua)).not.toBeNull();
    expect([...date].find(([k]) => k.startsWith('notite-stricate-'))![1]).toBe('[{"id":');
    expect(N.toate()).toHaveLength(1);
  });

  test('memoria plină sau blocată: spune că nu s-a salvat și lasă ce era', () => {
    const a = N.adauga(noua)!;
    const inainte = date.get('notite');
    plina = true;
    expect(N.adauga(noua)).toBeNull();
    expect(N.modifica(a.id, { nota: 'x' })).toBe(false);
    expect(N.sterge(a.id)).toBe(false);
    expect(N.marcheazaTrimise([a.id], new Date().toISOString())).toBe(false);
    expect(date.get('notite')).toBe(inainte);
    blocata = true;
    expect(N.stareaMemoriei()).toBe('blocata');
    expect(N.toate()).toEqual([]);
    expect(N.adauga(noua)).toBeNull();
    expect(anuntate).toBe(1);
  });

  test('ștergerea lasă urmă și se poate anula; trimiterea se socotește după ultima schimbare', () => {
    const { id } = N.adauga({ ...noua, nota: 'una' })!;
    const n = () => N.toate().find((x) => x.id === id)!;
    expect(N.eTrimisa(n())).toBe(false);
    expect(N.marcheazaTrimise([id], new Date(Date.now() + 5).toISOString())).toBe(true);
    expect(N.eTrimisa(n())).toBe(true);

    expect(N.sterge(id)).toBe(true);
    expect(N.toate()).toEqual([]);
    expect(scrise()[0].sters).toBe(true);
    expect(N.sterge(id)).toBe(false);
    expect(N.refa(id)).toBe(true);
    expect(n().nota).toBe('una');
    expect(N.eTrimisa(n())).toBe(true); // același conținut

    expect(N.modifica(id, { nota: ' una ' })).toBe(true); // nimic nou
    expect(N.eTrimisa(n())).toBe(true);
    expect(N.modifica(id, { nota: 'două' })).toBe(true);
    expect(N.eTrimisa(n())).toBe(false);
    // Schimbată după ce a plecat textul: rămâne netrimisă
    expect(N.marcheazaTrimise([id], '2020-01-01T00:00:00.000Z')).toBe(false);
    expect(N.eTrimisa(n())).toBe(false);
    N.modifica(id, { nota: '' });
    expect('nota' in n()).toBe(false);
  });
});

/* ── Exportul ── */

test('Markdown: trimitere, text, notiță, dată; semnele nu strică fișierul', () => {
  expect(intrareMarkdown(nota('a', 'leviticul/19', 34, '„să-l iubiți” *ca* pe [voi]', { nota: 'Prima linie\n\nA **doua**, cu ghilimele "drepte" și #etichetă' })))
    .toBe('## Leviticul 19:34\n\n> „să-l iubiți” \\*ca\\* pe \\[voi\\]\n\nPrima linie\n\nA **doua**, cu ghilimele "drepte" și #etichetă\n\n20 decembrie 2026\n');
  expect(intrareMarkdown(nota('a', 'ioan/3', 16, 'x'))).toBe('## Ioan 3:16\n\n> x\n\n20 decembrie 2026\n');
  expect(notaMarkdown('# titlu\n---\n    cod\n```\n<b>x</b> 2 < 3\r\n%% ascuns'))
    .toBe('\\# titlu\n\\---\ncod\n\\`\\`\\`\n\\<b>x\\</b> 2 < 3\n\\%\\% ascuns');
  const tot = totMarkdown([nota('a', 'ioan/3', 16, 'unu'), nota('b', 'psalmi/50', 3, 'doi')]);
  expect(tot).toMatch(/^# Notițe din Biblie\n\n## Ioan 3:16\n/);
  expect(tot).toContain('\n\n## Psalmul 50:3\n');
});

test('trimiterea: mai multe versete, capăt la începutul versetului următor, legătura spre verset', () => {
  const n = nota('a', 'ioan/3', 16, 'x', { panaLa: { v: 18, o: 4 } });
  expect(trimiterea(n)).toMatchObject({ nume: 'Ioan 3:16–18', href: '/biblia/noul-testament/ioan/3#v16' });
  expect(trimiterea({ ...n, panaLa: { v: 17, o: 0 } }).nume).toBe('Ioan 3:16');
  expect(trimiterea(nota('b', 'leviticul/19', 34, 'x')).href).toBe('/biblia/vechiul-testament/leviticul/19#v34');
});

test('legătura Obsidian: codată întreg, și cu o jumătate de emoji', () => {
  const text = 'Țară & pâine + 100% = #da? „ș”\nrând nou 🙂';
  const url = legaturaObsidian('Facerea', text);
  expect(url).toContain('obsidian://new?file=Biblia%2FFacerea&append=true&content=%0A');
  expect(url).not.toContain('+');
  expect(url).not.toContain('#');
  expect(new URL(url).searchParams.get('content')).toBe(`\n${text}`);
  expect(() => legaturaObsidian('Ioan', 'a\uD83D')).not.toThrow();
});

test('loturile: câte unul de carte, cărțile lungi se împart, o notiță uriașă rămâne întreagă', () => {
  const note = [
    ...Array.from({ length: 12 }, (_, i) => nota(`i${i}`, 'ioan/3', i + 1, 'cuvânt '.repeat(20).trim())),
    nota('mare', 'ioan/4', 1, 'x', { nota: 'ș'.repeat(5000) }),
    nota('m', 'matei/1', 1, 'scurt'),
  ];
  const l = loturi(note, 2000);
  expect(l.flatMap((x) => x.ids)).toEqual(note.map((n) => n.id)); // toate, o singură dată
  expect(l.filter((x) => x.slug === 'ioan').length).toBeGreaterThan(2);
  for (const x of l) expect(x.preaLung).toBe(x.url.length > 2000);
  expect(l.filter((x) => x.preaLung).map((x) => x.ids)).toEqual([['mare']]);
  expect(decodeURIComponent(l.find((x) => x.preaLung)!.url)).toContain('ș'.repeat(5000));
  expect(limitaLegaturii('Windows NT 10.0')).toBeLessThan(limitaLegaturii('Android'));
});

/* ── Pagina ── */

const TREI = [
  nota('lev', 'leviticul/19', 34, 'să-l iubiți ca pe voi înșivă', { nota: 'Porunca pleacă de la o amintire.\nAl doilea rând', creat: '2026-12-22T10:00:00.000Z' }),
  nota('mat', 'matei/25', 35, 'străin am fost și M-ați primit', { creat: '2026-12-21T10:00:00.000Z' }),
  nota('fac', 'facerea/18', 4, 'Se va aduce apă', { nota: '<img src=x onerror="window.spart=1"><b>gros</b>' }),
];
async function deschide(page: Page, note: unknown) {
  await page.addInitScript((n) => {
    if (sessionStorage.pus) return;
    sessionStorage.pus = '1';
    localStorage.setItem('notite', typeof n === 'string' ? n : JSON.stringify(n));
  }, note as any);
  // obsidian:// nu se deschide în teste; se ține minte ce ar fi plecat
  await page.addInitScript(() => {
    (window as any).plecate = [];
    window.addEventListener('click', (e) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="obsidian:"]');
      if (a) { e.preventDefault(); (window as any).plecate.push(a.href); }
    });
  });
  await page.goto(PAGINA);
}
const memorie = (page: Page): Promise<N.Notita[]> => page.evaluate(() => JSON.parse(localStorage.notite));
const rand = (page: Page, id: string) => page.locator(`#nt-lista > li[data-id="${id}"]`);

test('lista: cele noi primele, filtre, legătura spre verset, nimic din textul tău nu devine HTML', async ({ page }) => {
  await deschide(page, TREI);
  expect(await page.locator('#nt-lista > li').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.id))).toEqual(['lev', 'mat', 'fac']);
  await expect(rand(page, 'lev').locator('.nt-verset')).toHaveAttribute('href', '/biblia/vechiul-testament/leviticul/19#v34');
  await expect(rand(page, 'fac')).toContainText('<b>gros</b>');
  expect(await page.locator('#nt img, #nt-lista .nt-scris b').count()).toBe(0);
  expect(await page.evaluate(() => (window as any).spart)).toBeUndefined();
  await expect(page.locator('#nt-blocat')).toBeHidden();
  await expect(page.locator('#nt-gol')).toBeHidden();

  await page.getByRole('button', { name: 'Cu notiță 2' }).click();
  await expect(page.locator('#nt-lista > li')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Cu notiță 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Cu notiță 2' })).toBeFocused();
});

test('modificarea, ștergerea cu anulare și ce scrie altă filă, fără să piardă ce scrii', async ({ page, context }) => {
  await deschide(page, TREI);
  await rand(page, 'mat').getByRole('button', { name: /Scrie o notiță/ }).click();
  const caseta = rand(page, 'mat').locator('textarea');
  await expect(caseta).toBeFocused();
  await page.keyboard.type('Încep să scriu');

  const alta = await context.newPage();
  await alta.goto(PAGINA);
  await rand(alta, 'fac').getByRole('button', { name: /Șterge/ }).click();
  await expect(rand(page, 'fac')).toHaveCount(0);
  await expect(caseta).toHaveValue('Încep să scriu');

  await rand(page, 'mat').getByRole('button', { name: 'Salvează' }).click();
  await expect(rand(page, 'mat').locator('.nt-scris')).toContainText('Încep să scriu');
  expect((await memorie(page)).find((n) => n.id === 'fac')!.sters).toBe(true);

  await rand(alta, 'fac').getByRole('button', { name: 'Anulează' }).click();
  await expect(rand(page, 'fac')).toBeVisible();
});

test('când toate sunt șterse, butoanele de trimitere și export dispar', async ({ page }) => {
  await deschide(page, [TREI[0]]);
  await expect(page.locator('#nt-obsidian')).toBeVisible();
  await rand(page, 'lev').getByRole('button', { name: /Șterge/ }).click();
  for (const id of ['nt-export', 'nt-obsidian', 'nt-trimite']) await expect(page.locator(`#${id}`)).toBeHidden();
  await rand(page, 'lev').getByRole('button', { name: 'Anulează' }).click();
  await expect(page.locator('#nt-export')).toBeVisible();
});

test('trimiterea: câte o apăsare de carte, doar ce e nou; o notiță schimbată redevine nouă', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await deschide(page, TREI);
  await page.getByRole('button', { name: 'Trimite 3 noi în Obsidian' }).click();
  await expect(page.locator('.nt-lot')).toHaveCount(3);
  await page.getByRole('link', { name: 'Trimite: Leviticul' }).click();
  const [url] = await page.evaluate(() => (window as any).plecate);
  expect(new URL(url).searchParams.get('file')).toBe('Biblia/Leviticul');
  expect(new URL(url).searchParams.get('content')).toContain('Porunca pleacă de la o amintire.\nAl doilea rând');
  await expect(page.locator('#nt-trimite')).toContainText('Trimite 2 noi');
  await page.getByRole('link', { name: 'Trimite: Facerea' }).click();
  await page.locator('#nt-trimite a').click(); // a rămas una: o trimite butonul mare
  await expect(page.locator('#nt-trimite')).toContainText('Toate au fost trimise spre Obsidian');
  await expect(page.locator('#nt')).toContainText('De aici nu se vede dacă textul a ajuns');

  await page.reload();
  await expect(page.locator('#nt-trimite')).toContainText('Toate au fost trimise');
  await expect(page.locator('.nt-schimbate')).toHaveCount(0);
  await rand(page, 'lev').getByRole('button', { name: /Modifică/ }).click();
  await page.keyboard.type(' schimbat');
  await rand(page, 'lev').getByRole('button', { name: 'Salvează' }).click();
  await expect(page.locator('#nt-trimite')).toContainText('Trimite una nouă');
  await expect(page.locator('.nt-schimbate')).toBeVisible();
});

test('„Exportă tot” descarcă un singur fișier, și cu ce s-a trimis deja', async ({ page }) => {
  const trimisa = { ...TREI[1], trimis: TREI[1].modificat };
  await deschide(page, [TREI[0], trimisa]);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#nt-export')]);
  expect(d.suggestedFilename()).toMatch(/^notite-biblia-\d{4}-\d\d-\d\d\.md$/);
  expect(await readFile(await d.path(), 'utf8')).toBe(totMarkdown([TREI[0], trimisa]));
});

test('memoria: goală, stricată, blocată, plină', async ({ page, context }) => {
  await deschide(page, []);
  await expect(page.locator('#nt-gol')).toBeVisible();
  await expect(page.locator('#nt')).toBeHidden();
  await page.evaluate(() => { localStorage.notite = '{stricat'; });
  await page.reload();
  await expect(page.locator('#nt-stricat')).toBeVisible();
  await expect(page.locator('#nt-gol')).toBeHidden();

  await page.evaluate((n) => { localStorage.notite = JSON.stringify(n); }, TREI);
  await page.reload();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); }; });
  await rand(page, 'mat').getByRole('button', { name: /Scrie o notiță/ }).click();
  await page.keyboard.type('nu te pierde');
  await rand(page, 'mat').getByRole('button', { name: 'Salvează' }).click();
  await expect(page.locator('#nt-eroare')).toContainText('Nu s-a putut salva');
  await expect(rand(page, 'mat').locator('textarea')).toHaveValue('nu te pierde');

  const blocata = await context.newPage();
  await blocata.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('nu', 'SecurityError'); } }));
  await blocata.goto(PAGINA);
  await expect(blocata.locator('#nt-blocat')).toBeVisible();
  await expect(blocata.locator('#nt-gol')).toBeHidden();
});
