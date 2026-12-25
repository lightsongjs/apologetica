import { test, expect, type Page } from '@playwright/test';
import { gaseste, textIntre, trimitere } from '../src/lib/selectie';

const IOAN3 = '/biblia/noul-testament/ioan/3';
const telefon = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/** Selectează după poziții în textul versetului, prin nodurile din pagină. */
async function selecteaza(page: Page, deLa: [number, number], panaLa: [number, number], cap = 0, capPana = cap) {
  await page.evaluate(([deLa, panaLa, cap, capPana]) => {
    const capitole = document.querySelectorAll('.capitol');
    const punct = (art: Element, [v, o]: number[]) => {
      const mers = document.createTreeWalker(art.querySelector(`.verse[data-v="${v}"]`)!, NodeFilter.SHOW_TEXT);
      while (mers.nextNode()) {
        const n = mers.currentNode as Text;
        if (n.parentElement!.closest('sup')) continue;
        if (o <= n.length) return [n, o] as const;
        o -= n.length;
      }
      throw new Error('poziție inexistentă');
    };
    const r = document.createRange();
    r.setStart(...punct(capitole[cap as number], deLa as number[]));
    r.setEnd(...punct(capitole[capPana as number], panaLa as number[]));
    r.startContainer.parentElement!.scrollIntoView({ block: 'center' });
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  }, [deLa, panaLa, cap, capPana] as const);
}
const notite = (page: Page) => page.evaluate(() => JSON.parse(localStorage.notite ?? '[]'));
const textul = (page: Page) => page.evaluate(() => document.querySelector('.capitol')!.textContent);
const marcat = (page: Page) => page.evaluate(() => [...document.querySelectorAll('mark')].map((m) => m.textContent).join('|'));
const bara = '#sel-bara';
const buton = (page: Page, ce: string) => page.locator(`[data-sel=${ce}]`);

/* ── Fără pagină ── */

const V = [
  { v: 1, text: 'La început era Cuvântul și Cuvântul era la Dumnezeu.' },
  { v: 2, text: 'Acesta era întru început la Dumnezeu.' },
  { v: 3, text: 'Toate prin El s-au făcut.' },
  { v: 9, text: 'La sfârșit era Cuvântul și Cuvântul era la Dumnezeu.' },
];
const nota = (deLa: [number, number], panaLa: [number, number], text: string) =>
  ({ deLa: { v: deLa[0], o: deLa[1] }, panaLa: { v: panaLa[0], o: panaLa[1] }, text });

test('pasajul se regăsește și după ce textul Bibliei e îndreptat', () => {
  const p = nota([1, 44], [2, 10], '');
  p.text = textIntre(V, p);
  expect(p.text).toBe('umnezeu. Acesta era');
  expect(gaseste(V, p)).toEqual({ deLa: p.deLa, panaLa: p.panaLa });

  // Pozițiile s-au mutat cu câteva litere
  expect(gaseste(V, nota([2, 3], [2, 24], 'era întru început la'))).toEqual({ deLa: { v: 2, o: 7 }, panaLa: { v: 2, o: 27 } });
  // S-au schimbat doar semnele și diacriticele
  expect(gaseste(V, nota([1, 0], [1, 23], 'La inceput, era Cuvintul'))).toBeNull();
  expect(gaseste(V, nota([1, 0], [1, 24], 'La inceput, era Cuvantul'))).toEqual({ deLa: { v: 1, o: 0 }, panaLa: { v: 1, o: 23 } });
  // Cuvintele nu mai sunt, sau sunt prea departe: nimic, nu alt pasaj
  expect(gaseste(V, nota([1, 0], [1, 20], 'Cu totul alt text aici'))).toBeNull();
  expect(gaseste(V, nota([1, 0], [1, 22], 'La sfârșit era Cuvântul'))).toBeNull();
  // Un cuvânt scurt care apare de două ori nu se ghicește
  expect(gaseste(V, nota([1, 1], [1, 4], 'era'))).toBeNull();
  expect(gaseste(V, nota([3, 1], [3, 3], 'El'))).toEqual({ deLa: { v: 3, o: 11 }, panaLa: { v: 3, o: 13 } });
});

test('trimiterile', () => {
  const p = (capitol: string, a: number, b: number) => ({ capitol, deLa: { v: a, o: 0 }, panaLa: { v: b, o: 1 } });
  expect(trimitere('Ioan', p('ioan/3', 16, 16))).toBe('Ioan 3:16');
  expect(trimitere('Ioan', p('ioan/3', 16, 18))).toBe('Ioan 3:16–18');
  expect(trimitere('Psalmi', p('psalmi/50', 3, 3))).toBe('Psalmul 50:3');
});

/* ── Pe calculator ── */

test('selecția cu mouse-ul, de la mijlocul cuvântului, peste versete: bara vine dedesubt, evidențierea rămâne', async ({ page }) => {
  await page.goto(IOAN3);
  const inainte = await textul(page);
  const [a, b] = await page.evaluate(() => {
    const loc = (v: number, o: number) => {
      const n = document.querySelector(`[data-v="${v}"]`)!.lastChild as Text;
      n.parentElement!.scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.setStart(n, o); r.setEnd(n, o + 1);
      return r;
    };
    const r1 = loc(16, 7), r2 = loc(17, 12);
    return [r1, r2].map((r) => { const c = r.getBoundingClientRect(); return { x: c.left + 1, y: c.top + c.height / 2 }; });
  });
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.waitForTimeout(300);
  await expect(page.locator(bara)).toBeHidden(); // cât mai ții apăsat
  await page.mouse.up();
  await expect(page.locator(bara)).toBeVisible();
  const [sel, cutie] = await page.evaluate(() => [getSelection()!.getRangeAt(0).getBoundingClientRect().bottom, document.getElementById('sel-bara')!.getBoundingClientRect().top]);
  expect(cutie).toBeGreaterThan(sel);

  await buton(page, 'evidentiaza').click();
  await expect(page.locator(bara)).toBeHidden();
  await expect(page.locator('#sel-mesaj')).toContainText('Salvat în Notițe');
  const [n] = await notite(page);
  expect(n.capitol).toBe('ioan/3');
  expect(n.deLa).toEqual({ v: 16, o: 7 });
  expect(n.panaLa.v).toBe(17);
  expect(n.text).not.toMatch(/\d/); // fără numărul versetului 17
  expect(await textul(page)).toBe(inainte);
  expect((await marcat(page)).replace('|', ' ')).toBe(n.text);

  await page.reload();
  expect((await marcat(page)).replace('|', ' ')).toBe(n.text);
});

test('titlurile de pericopă nu intră în text, iar selecția începută într-un titlu pornește de la verset', async ({ page }) => {
  await page.goto(IOAN3);
  const { titlu, prim, ultim } = await page.evaluate(() => {
    const p = document.querySelectorAll('.pericopa')[1];
    const v = [...p.querySelectorAll('.verse')];
    const r = document.createRange();
    r.setStart(document.querySelectorAll('.pericopa')[0].querySelector('.verse:last-child')!.lastChild!, 3);
    r.setEnd(v[0].lastChild!, 9);
    getSelection()!.addRange(r);
    return { titlu: p.querySelector('h3')!.firstChild!.textContent!.trim(), prim: (v[0] as HTMLElement).dataset.v, ultim: v.length };
  });
  await buton(page, 'evidentiaza').click();
  const [n] = await notite(page);
  expect(ultim).toBeGreaterThan(0);
  expect(n.text).not.toContain(titlu);
  expect(n.panaLa).toEqual({ v: Number(prim), o: 9 });

  await page.evaluate(() => {
    const p = document.querySelectorAll('.pericopa')[1];
    getSelection()!.setBaseAndExtent(p.querySelector('h3')!, 0, p.querySelector('.verse')!.lastChild!, 6);
  });
  await expect(page.locator(bara)).toBeVisible();
  await buton(page, 'evidentiaza').click();
  await expect.poll(async () => (await notite(page)).length).toBe(2);
  expect((await notite(page))[1].deLa).toEqual({ v: Number(prim), o: 0 });
});

test('Copiază: textul cu trimitere, fără să stingă selecția; și când clipboardul e refuzat', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(IOAN3);
  await selecteaza(page, [16, 0], [16, 41]);
  const text = await page.evaluate(() => getSelection()!.toString());
  await buton(page, 'copiaza').click();
  await expect(buton(page, 'copiaza')).toContainText('Copiat');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`„${text}” (Ioan 3:16)`);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe(text);
  await expect(page.locator(bara)).toBeVisible();

  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('refuzat')); });
  await selecteaza(page, [17, 0], [18, 10]);
  await expect(buton(page, 'copiaza')).toContainText('Copiază');
  await buton(page, 'copiaza').click();
  await expect(buton(page, 'copiaza')).toContainText('Copiat');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('(Ioan 3:17–18)');

  await page.evaluate(() => { document.execCommand = () => false; });
  await selecteaza(page, [19, 0], [19, 10]);
  await expect(buton(page, 'copiaza')).toContainText('Copiază');
  await buton(page, 'copiaza').click();
  await expect(page.locator('#sel-mesaj')).toContainText('Nu s-a putut copia');
});

test('notița: scrisă, redeschisă, schimbată, ștearsă și adusă înapoi; textul ei nu devine HTML', async ({ page }) => {
  await page.goto(IOAN3);
  const inainte = await textul(page);
  await selecteaza(page, [16, 0], [16, 20]);
  await buton(page, 'noteaza').click();
  await expect(page.locator('#nota-titlu')).toHaveText('Ioan 3:16');
  await expect(page.locator('#nota-text')).toBeFocused();
  await page.keyboard.type('<img src=x onerror=alert(1)> / iubire');
  await page.click('#nota-salveaza');
  await expect(page.locator('mark.cu-nota')).toHaveCount(1);
  expect(await textul(page)).toBe(inainte);

  await page.locator('mark').first().click();
  await expect(page.locator('#nota-text')).toHaveValue('<img src=x onerror=alert(1)> / iubire');
  await expect(page.locator('#nota-text')).not.toBeFocused();
  expect(await page.locator('#nota-dialog img').count()).toBe(0);
  await page.fill('#nota-text', 'Altceva');
  await page.click('#nota-salveaza');
  expect((await notite(page))[0].nota).toBe('Altceva');

  await page.locator('mark').first().click();
  await page.click('#nota-sterge');
  await expect(page.locator('mark')).toHaveCount(0);
  await page.click('#sel-mesaj-actiune');
  await expect(page.locator('mark.cu-nota')).toHaveCount(1);
  expect(await textul(page)).toBe(inainte);
});

test('ciorna rămâne după Escape, după click alături și după reîncărcare', async ({ page }) => {
  await page.goto(IOAN3);
  await selecteaza(page, [16, 0], [16, 20]);
  await buton(page, 'noteaza').click();
  await page.keyboard.type('Început de gând');
  await page.keyboard.press('Escape');
  await expect(page.locator('#nota-dialog')).toBeHidden();
  await page.click('#sel-mesaj-actiune');
  await expect(page.locator('#nota-text')).toHaveValue('Început de gând');
  await page.mouse.click(5, 5);
  await expect(page.locator('#nota-dialog')).toBeHidden();
  expect(await notite(page)).toHaveLength(0);

  await page.reload();
  await expect(page.locator('#sel-mesaj')).toContainText('Notiță nesalvată la Ioan 3:16');
  await page.click('#sel-mesaj-actiune');
  await expect(page.locator('#nota-text')).toHaveValue('Început de gând');
  await page.click('#nota-salveaza');
  expect((await notite(page))[0].nota).toBe('Început de gând');
  expect(await page.evaluate(() => localStorage.getItem('notite-ciorne'))).toBeNull();
});

test('memoria plină: spune, păstrează ce ai scris și selecția', async ({ page }) => {
  await page.goto(IOAN3);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plin', 'QuotaExceededError'); }; });
  await selecteaza(page, [16, 0], [16, 20]);
  await buton(page, 'evidentiaza').click();
  await expect(page.locator('#sel-mesaj')).toContainText('Nu s-a putut salva');
  await expect(page.locator(bara)).toBeVisible();
  await expect(page.locator('mark')).toHaveCount(0);
  await buton(page, 'noteaza').click();
  await page.keyboard.type('Nu te pierde');
  await page.click('#nota-salveaza');
  await expect(page.locator('#nota-eroare')).toContainText('Nu s-a putut salva');
  await expect(page.locator('#nota-text')).toHaveValue('Nu te pierde');
});

test('evidențieri suprapuse: textul rămâne întreg, cea scurtă se deschide prima', async ({ page }) => {
  await page.goto(IOAN3);
  const inainte = await textul(page);
  for (const [a, b] of [[0, 40], [20, 60], [25, 30], [25, 30]]) {
    await selecteaza(page, [16, a], [16, b]);
    await expect(page.locator(bara)).toBeVisible();
    await buton(page, 'evidentiaza').click();
    await expect(page.locator(bara)).toBeHidden();
  }
  const note = await notite(page);
  expect(note).toHaveLength(3); // a patra e aceeași
  expect(await textul(page)).toBe(inainte);
  const scurta = page.locator(`mark[data-ids^="${note[2].id}"]`);
  await expect(scurta).toHaveText(note[2].text);
  await scurta.click();
  await expect(page.locator('#nota-citat')).toHaveText(`„${note[2].text}”`);
  await page.click('#nota-sterge');
  await expect(page.locator('mark')).toHaveCount(3);
  expect(await textul(page)).toBe(inainte);
});

test('textul îndreptat: evidențierea se mută, iar cea de negăsit nu se pictează și nu se pierde', async ({ page }) => {
  await page.goto(IOAN3);
  const data = '2026-12-20T10:00:00.000Z';
  const ales = await page.evaluate(() => document.querySelector('[data-v="16"]')!.lastChild!.textContent!.slice(10, 45).trim());
  await page.evaluate(([ales, data]) => localStorage.setItem('notite', JSON.stringify([
    { id: 'a', capitol: 'ioan/3', deLa: { v: 16, o: 3 }, panaLa: { v: 16, o: 30 }, text: ales, creat: data, modificat: data },
    { id: 'b', capitol: 'ioan/3', deLa: { v: 5, o: 0 }, panaLa: { v: 5, o: 20 }, text: 'text care nu mai există nicăieri', creat: data, modificat: data },
    { id: 'c', capitol: 'ioan/3', deLa: { v: 999, o: 0 }, panaLa: { v: 999, o: 2 }, text: 'xx', creat: data, modificat: data },
  ])), [ales, data]);
  await page.reload();
  expect(await marcat(page)).toBe(ales);
  expect(await notite(page)).toHaveLength(3);
});

test('capitolele încărcate din mers: evidențiere, selecție peste două capitole, altă filă, „Am citit”', async ({ page, context }) => {
  await page.goto('/biblia/noul-testament/ioan/2');
  await page.locator('#load-sentinel').scrollIntoViewIfNeeded();
  await expect(page.locator('.capitol').nth(1)).toBeAttached();
  await selecteaza(page, [16, 0], [16, 20], 1);
  await buton(page, 'evidentiaza').click();
  expect((await notite(page))[0].capitol).toBe('ioan/3');

  await selecteaza(page, [25, 4], [2, 10], 0, 1);
  await expect(page.locator('#sel-taiat')).toHaveText('Doar partea din Ioan 2:25');
  await buton(page, 'evidentiaza').click();
  const [, doi] = await notite(page);
  expect([doi.capitol, doi.deLa.v, doi.panaLa.v]).toEqual(['ioan/2', 25, 25]);

  const alta = await context.newPage();
  await alta.goto(IOAN3 + '#v16');
  await expect(alta.locator('.verse-target mark')).toHaveCount(1);
  await expect(alta.locator('[data-v="16"]').first()).toBeInViewport();
  await alta.locator('mark').click();
  await alta.click('#nota-sterge');
  await expect(page.locator('mark')).toHaveCount(1);

  await page.locator('.am-citit').first().click();
  await expect(page.locator('.am-citit').first()).toHaveAttribute('aria-pressed', 'true');
});

test('de la tastatură: Tab ajunge în bară, Escape o închide, Enter deschide evidențierea și focusul revine', async ({ page }) => {
  await page.goto('/biblia/vechiul-testament/psalmi/50');
  await selecteaza(page, [3, 2], [5, 12]);
  await expect(page.locator(bara)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator(bara)).toBeHidden();
  await selecteaza(page, [3, 2], [5, 12]);
  await expect(page.locator(bara)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(buton(page, 'copiaza')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const [n] = await notite(page);
  expect([n.capitol, n.deLa, n.panaLa]).toEqual(['psalmi/50', { v: 3, o: 2 }, { v: 5, o: 12 }]);
  await expect(page.locator('mark')).toHaveCount(3);
  await expect(page.locator('mark[tabindex]')).toHaveCount(1);
  await page.locator('mark[tabindex]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#nota-titlu')).toHaveText('Psalmul 50:3–5');
  await page.keyboard.press('Escape');
  await expect(page.locator('#nota-dialog')).toBeHidden();
  await expect(page.locator('mark[tabindex]')).toBeFocused();
});

/* ── Pe telefon ── */

test.describe('pe telefon', () => {
  test.use(telefon);

  test('apăsarea lungă selectează, bara e sub mânere și deasupra marginii, iar butoanele merg cu degetul', async ({ page }) => {
    await page.goto(IOAN3);
    const loc = await page.evaluate(() => {
      const e = document.querySelector('[data-v="16"]')!;
      e.scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.setStart(e.lastChild!, 8); r.setEnd(e.lastChild!, 10);
      const c = r.getBoundingClientRect();
      return { x: c.left + 2, y: c.top + c.height / 2 };
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [loc] });
    await page.waitForTimeout(900);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Chromium fără ecran nu selectează mereu la apăsare lungă
    if (await page.evaluate(() => getSelection()!.isCollapsed)) await selecteaza(page, [16, 6], [16, 14]);
    await expect(page.locator(bara)).toBeVisible();
    await expect(page.locator('#bara-citire')).not.toBeInViewport();
    const m = await page.evaluate(() => ({
      sel: getSelection()!.getRangeAt(0).getBoundingClientRect().bottom,
      bara: document.getElementById('sel-bara')!.getBoundingClientRect().toJSON(),
      butoane: [...document.querySelectorAll('#sel-bara button')].map((b) => b.getBoundingClientRect()).map((r) => Math.min(r.width, r.height)),
    }));
    expect(m.bara.top - m.sel).toBeGreaterThanOrEqual(30);
    expect(m.bara.bottom).toBeLessThanOrEqual(844);
    expect(Math.min(...m.butoane)).toBeGreaterThanOrEqual(44);
    await buton(page, 'evidentiaza').tap();
    await expect(page.locator('mark')).toHaveCount(1);
    await page.locator('mark').tap();
    await expect(page.locator('#nota-dialog')).toBeVisible();
    await expect(page.locator('#nota-text')).not.toBeFocused(); // tastatura nu sare
  });

  test('selecția de la marginea de jos: textul urcă, ca bara să încapă sub el', async ({ page }) => {
    await page.goto(IOAN3);
    await page.evaluate(() => {
      const e = document.querySelector('[data-v="20"]')!;
      e.scrollIntoView({ block: 'end' });
      getSelection()!.selectAllChildren(e);
    });
    await expect(page.locator(bara)).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.getElementById('sel-bara')!.getBoundingClientRect().bottom)).toBeLessThanOrEqual(836);
    const [sel, sus] = await page.evaluate(() => [getSelection()!.getRangeAt(0).getBoundingClientRect().bottom, document.getElementById('sel-bara')!.getBoundingClientRect().top]);
    expect(sus - sel).toBeGreaterThanOrEqual(30);
  });

  test('la capătul paginii, unde textul nu mai poate urca, bara trece deasupra selecției', async ({ page }) => {
    await page.goto(IOAN3);
    await page.evaluate(() => {
      // Pagina se termină chiar la versetul selectat
      const e = document.querySelector<HTMLElement>('[data-v="20"]')!;
      e.closest('.capitol')!.prepend(document.querySelector('.am-citit')!); // cheia capitolului
      for (let x: HTMLElement = e; x !== document.body; x = x.parentElement!) {
        while (x.nextSibling && !(x.nextSibling as Element).querySelector?.('#sel-bara') && (x.nextSibling as Element).id !== 'sel-bara') x.nextSibling.remove();
        Object.assign(x.parentElement!.style, { paddingBottom: '0', marginBottom: '0', minHeight: '0' });
      }
      scrollTo({ top: 1e6, behavior: 'instant' });
      getSelection()!.selectAllChildren(e);
    });
    await expect(page.locator(bara)).toBeVisible();
    const m = await page.evaluate(() => ({ sel: getSelection()!.getRangeAt(0).getBoundingClientRect().top, bara: document.getElementById('sel-bara')!.getBoundingClientRect().toJSON() }));
    expect(m.bara.bottom).toBeLessThanOrEqual(m.sel);
    expect(m.bara.top).toBeGreaterThanOrEqual(0);
  });

  test('selecția stinsă de telefon chiar la apăsare nu strică salvarea', async ({ page }) => {
    await page.goto(IOAN3);
    await selecteaza(page, [16, 0], [16, 20]);
    await expect(page.locator(bara)).toBeVisible();
    await page.evaluate(() => document.addEventListener('touchstart', () => getSelection()!.removeAllRanges(), { once: true }));
    await buton(page, 'noteaza').tap();
    await expect(page.locator('#nota-titlu')).toHaveText('Ioan 3:16');
  });

  test('cu tastatura deschisă, caseta încape în partea rămasă', async ({ page }) => {
    await page.goto(IOAN3);
    await selecteaza(page, [16, 0], [18, 30]);
    await buton(page, 'noteaza').tap();
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, 'height', { value: 380, configurable: true });
      visualViewport!.dispatchEvent(new Event('resize'));
    });
    const jos = await page.locator('#nota-salveaza').evaluate((e) => e.getBoundingClientRect().bottom);
    expect(jos).toBeLessThanOrEqual(380);
    const camp = await page.locator('#nota-text').evaluate((e) => ({ h: e.getBoundingClientRect().height, font: parseFloat(getComputedStyle(e).fontSize) }));
    expect(camp.h).toBeGreaterThanOrEqual(75);
    expect(camp.font).toBeGreaterThanOrEqual(16);
  });

  test('derularea automată stă cât selectezi și cât scrii, apoi continuă', async ({ page }) => {
    await page.goto('/biblia/noul-testament/ioan/1');
    await page.evaluate(() => localStorage.setItem('derulare-viteza', '10'));
    await page.reload();
    await page.tap('#derulare-porneste');
    const y = () => page.evaluate(() => scrollY);
    await expect.poll(y).toBeGreaterThan(20);
    await selecteaza(page, [14, 0], [14, 20]);
    await expect(page.locator(bara)).toBeVisible();
    const sta = async () => { await page.waitForTimeout(200); const a = await y(); await page.waitForTimeout(700); expect(await y()).toBe(a); return a; };
    await sta();
    await buton(page, 'noteaza').tap();
    await sta();
    await page.fill('#nota-text', 'pauză');
    await page.tap('#nota-salveaza');
    const a = await y();
    await expect.poll(y).toBeGreaterThan(a + 10);
    await expect(page.locator('#derulare')).toBeVisible();
  });
});
