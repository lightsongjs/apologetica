/**
 * Ecranele sincronizării, pe site-ul construit (`npm run build` întâi), cu serverul adevărat rulat local.
 * Două profiluri: un telefon și un calculator. Cu ECRANE=/un/folder face și capturile.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { emulator, SITE } from '../ajutoare';
import { qr } from '../../src/lib/qr';

const COD = '/biblia/citirea/cod/', IOAN = '/biblia/noul-testament/ioan';
const stare = mkdtempSync(join(tmpdir(), 'ecrane-'));
let emul: Awaited<ReturnType<typeof emulator>> | undefined, browser: Browser;
let tel: BrowserContext, calc: BrowserContext, t: Page, c: Page;
let cod = '';

before(async () => {
  assert.ok(existsSync('dist/biblia/citirea/cod/index.html'), 'rulează întâi npm run build');
  emul = await emulator('dist', stare);
  browser = await chromium.launch();
  tel = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  calc = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
  [t, c] = [await tel.newPage(), await calc.newPage()];
});
after(async () => {
  await browser?.close();
  await emul?.inchide();
  rmSync(stare, { recursive: true, force: true });
});

const capitol = (n: number) => `${SITE}${IOAN}/${n}`;
const memoria = (p: Page, cheie: string) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), cheie);
const mers = async (p: Page) => (await memoria(p, 'sincronizare-mers')) ?? {};
/** Ca la revenirea internetului: sincronizează fără să aștepte pauzele obișnuite */
async function acum(p: Page) {
  const inainte = (await mers(p)).reusit;
  await p.waitForTimeout(5);
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await mers(p)).reusit).not.toBe(inainte);
  await p.waitForTimeout(50);
}
async function captura(p: Page, nume: string, tot = true) {
  const loc = process.env.ECRANE;
  if (!loc) return;
  const lat = p.viewportSize()!.width;
  for (const tema of ['light', 'dark']) {
    await p.evaluate((x) => { document.documentElement.classList.toggle('dark', x === 'dark'); document.documentElement.classList.toggle('light', x === 'light'); }, tema);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: join(loc, `${nume}-${lat}-${tema === 'dark' ? 'noapte' : 'zi'}.png`), fullPage: tot });
  }
  await p.evaluate(() => { document.documentElement.classList.remove('dark'); });
}
async function citesteQr(p: Page): Promise<string | undefined> {
  await p.locator('#cod-qr').scrollIntoViewIfNeeded();
  const png = (await p.locator('#cod-qr').screenshot()).toString('base64');
  const pagina = await (await browser.newContext()).newPage();
  await pagina.addScriptTag({ path: 'node_modules/jsqr/dist/jsQR.js' });
  const text = await pagina.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const k = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
    k.drawImage(img, 0, 0);
    return (window as any).jsQR(k.getImageData(0, 0, img.width, img.height).data, img.width, img.height)?.data;
  }, png);
  await pagina.context().close();
  return text;
}

test('codul QR se citește la orice lungime, până la limită', async () => {
  const p = await (await browser.newContext()).newPage();
  await p.addScriptTag({ path: 'node_modules/jsqr/dist/jsQR.js' });
  for (const n of [1, 14, 15, 26, 27, 42, 43, 62, 63, 84, 85, 106]) {
    const text = Array.from({ length: n }, (_, i) => 'https://aZ09#=-/'[(i * 7 + n) % 16]).join('');
    const citit = await p.evaluate((m) => {
      const k = 4, lat = (m.length + 8) * k, d = new Uint8ClampedArray(lat * lat * 4).fill(255);
      m.forEach((r, y) => r.forEach((plin, x) => {
        if (plin) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) d.set([0, 0, 0], (((y + 4) * k + a) * lat + (x + 4) * k + b) * 4);
      }));
      return (window as any).jsQR(d, lat, lat)?.data;
    }, qr(text));
    assert.equal(citit, text, `${n} octeți`);
  }
  assert.throws(() => qr('x'.repeat(107)));
  await p.context().close();
});

test('telefonul: rândul din Citirea ta, codul nou, copiat, arătat ca QR', async () => {
  await t.goto(capitol(1));
  await t.locator('.am-citit').first().click();
  await t.goto(`${SITE}/biblia/citirea/`);
  await expect(t.locator('#ct-dispozitive')).toContainText('și pe alt dispozitiv');
  await t.locator('#ct-dispozitive').click();
  await expect(t.locator('#cod-nou')).toBeVisible();
  await captura(t, 'fara-cod');
  await t.locator('#cod-creeaza').click();
  await expect(t.locator('#cod-are')).toBeVisible();
  await expect(t.locator('#cod-stare')).toHaveText('Sincronizat acum.');
  cod = (await t.locator('#cod-text').textContent())!;
  assert.match(cod, /^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
  await t.locator('#cod-copiaza').click();
  await expect(t.locator('#cod-copiaza-text')).toHaveText('Copiat');
  assert.equal(await t.evaluate(() => navigator.clipboard.readText()), cod);
  await captura(t, 'conectat');

  const adresa = `${SITE}${COD}#cod=${cod.replaceAll('-', '')}`;
  assert.equal(await citesteQr(t), adresa);
  await t.evaluate(() => document.documentElement.classList.add('dark'));
  assert.equal(await citesteQr(t), adresa, 'și noaptea');
  await t.evaluate(() => document.documentElement.classList.remove('dark'));
  await t.goto(`${SITE}/biblia/citirea/`);
  await expect(t.locator('#ct-sincronizat')).toContainText('Sincronizat');
  await captura(t, 'citirea');
});

test('calculatorul, prin legătura din QR: codul dispare din adresă, conectarea se cere, datele se adună', async () => {
  // Are deja ale lui: o citire și o notiță
  await c.goto(capitol(2));
  await c.locator('.am-citit').first().click();
  await c.evaluate(() => localStorage.setItem('notite', JSON.stringify([{
    id: 'n1', capitol: 'ioan/2', deLa: { v: 1, o: 0 }, panaLa: { v: 1, o: 8 }, text: document.querySelector('.verse')!.textContent!.replace(/^\s*\d+\s*/, '').slice(0, 8),
    nota: 'de pe calculator', creat: '2026-12-20T10:00:00.000Z', modificat: '2026-12-20T10:00:00.000Z' }])));
  const cereri: string[] = [];
  calc.on('request', (r) => cereri.push(`${r.method()} ${r.url()} ${r.postData() ?? ''} ${JSON.stringify(r.headers())}`));
  await c.goto('about:blank');
  const nud = cod.replaceAll('-', '');
  await c.goto(`${SITE}${COD}#cod=${nud}`);
  await expect(c.locator('#cod-camp')).toHaveValue(cod);
  await expect(c.locator('#cod-mesaj')).toContainText('doar dacă e codul tău');
  assert.equal(c.url(), `${SITE}${COD}`);
  await captura(c, 'cod-scanat');
  await c.waitForTimeout(1500);
  assert.ok(!cereri.some((x) => x.includes('/api/sync')), 'nu se conectează singur');
  const urme = async () => c.evaluate(async () => {
    const cache = [];
    for (const nume of await caches.keys()) for (const r of await (await caches.open(nume)).keys()) cache.push(r.url);
    return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, cache, history.state, location.href, performance.getEntries().filter((e) => e.entryType !== 'navigation').map((e) => e.name)]);
  });
  assert.ok(!(await urme()).includes(nud), 'nicio urmă înainte de conectare');
  await c.goto(`${SITE}/biblia/citirea/`);
  await c.goBack();
  assert.ok(!c.url().includes('#'), 'nici înapoi în istoric');

  await c.locator('#cod-camp').fill(` ${cod.toLowerCase().replaceAll('-', ' ')} `);
  await c.locator('#cod-form button').click();
  await expect(c.locator('#cod-stare')).toHaveText('Sincronizat acum.');
  assert.deepEqual((await memoria(c, 'jurnal')).map((e: any) => e.capitol).sort(), ['ioan/1', 'ioan/2']);
  await captura(c, 'conectat');
  // Codul stă numai în starea sincronizării, nu în alte chei și nu pe rețea
  await c.evaluate(() => { (window as any).stare = localStorage.sincronizare; });
  const altele = await c.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== 'sincronizare')));
  assert.ok(!altele.includes(nud) && !altele.includes(cod));
  assert.ok(!cereri.some((x) => x.includes(nud) || x.includes(cod) || x.toLowerCase().includes(cod.toLowerCase())), 'codul nu pleacă pe rețea');

  await acum(t);
  assert.equal((await memoria(t, 'jurnal')).length, 2);
  await t.goto(`${SITE}/biblia/notite/`);
  await expect(t.locator('#nt-lista')).toContainText('de pe calculator');
});

test('singură, după o citire; pe celălalt ecran apar fără reîncărcare citirea, stelele și „Continuă”', async () => {
  await c.goto(`${SITE}/biblia/`);
  await c.locator('.bolta').scrollIntoViewIfNeeded();
  await expect(c.locator('#azi-stele')).toContainText('2 stele');
  const loc = await c.evaluate(() => scrollY);
  const istoric = await calc.newPage();
  await istoric.goto(`${SITE}/biblia/citirea/istoric/`);
  await istoric.locator('.ist-cap').first().click();
  await expect(istoric.locator('.ist-sterge')).toHaveCount(2);

  await t.goto(capitol(5));
  await t.locator('.am-citit').first().click();
  const reusit = (await mers(t)).reusit;
  await expect.poll(async () => (await mers(t)).reusit, { timeout: 15_000 }).not.toBe(reusit);

  await acum(c); // o filă sincronizează, amândouă se redesenează
  await expect(c.locator('#azi-stele')).toContainText('3 stele');
  await expect(c.locator('#azi-continua')).toContainText('Ioan 6');
  await expect(c.locator('[data-book-slug=ioan] .citit-din')).toHaveText('3 din 21');
  assert.ok(Math.abs(await c.evaluate(() => scrollY) - loc) < 5, 'pagina nu sare');
  await expect(istoric.locator('.ist-sterge')).toHaveCount(3);

  // Ștearsă pe calculator, dispare pe telefon, din capitolul deschis, și nu învie la reîncărcare
  await istoric.locator('[data-capitol="ioan/5"] button').click();
  await acum(istoric);
  await expect(t.locator('.am-citit').first()).toHaveAttribute('aria-pressed', 'true');
  await acum(t);
  await expect(t.locator('.am-citit').first()).toHaveAttribute('aria-pressed', 'false');
  // Reîncărcat, un capitol vechi nu ia locul celui la care ai ajuns pe alt dispozitiv
  await c.goto(capitol(9));
  await acum(c); await acum(t);
  await t.reload();
  assert.match((await memoria(t, 'ultima-citire')).cale, /ioan\/9$/);
  assert.deepEqual((await memoria(t, 'jurnal')).filter((e: any) => e.capitol === 'ioan/5').map((e: any) => !!e.sters), [true]);
  await istoric.close();
});

test('începutul ales pe telefon pleacă singur; calculatorul îl arată fără reîncărcare', async () => {
  const tel = await t.context().newPage(), pc = await calc.newPage();
  for (const p of [tel, pc]) await p.goto(`${SITE}/biblia/citirea/`);
  await tel.waitForTimeout(1500); // sincronizarea de la deschidere
  const reusit = (await mers(tel)).reusit;
  await tel.locator('#ct-schimba').click();
  await tel.locator('#ct-zi').fill('2026-12-20');
  await tel.locator('#ct-alege [type=submit]').click();
  await expect(tel.locator('#ct-inceput-text')).toContainText('20 decembrie');
  await expect.poll(async () => (await mers(tel)).reusit, { timeout: 15_000 }).not.toBe(reusit);
  await acum(c); // sincronizează altă filă a calculatorului
  await expect(pc.locator('#ct-inceput-text')).toContainText('20 decembrie');
  await expect(pc.locator('[data-tinta="3l"] .tinta-data')).toContainText('19 martie');
  await tel.close();
  await pc.close();
});

test('două file deodată: lucrează una singură', async () => {
  const alta = await calc.newPage();
  await alta.goto(`${SITE}/biblia/citirea/`);
  await alta.waitForTimeout(1200);
  let cereri = 0;
  const numara = (r: any) => { if (r.url().endsWith('/api/sync')) cereri++; };
  calc.on('request', numara);
  await Promise.all([c, alta].map((p) => p.evaluate(() => window.dispatchEvent(new Event('online')))));
  await c.waitForTimeout(1500);
  calc.off('request', numara);
  assert.ok(cereri >= 1 && cereri <= 2, `${cereri} cereri`);
  assert.equal((await mers(c)).motiv, undefined);
  await alta.close();
});

test('aceeași notiță scrisă în două locuri, unul fără internet; caseta deschisă rămâne', async () => {
  const scrie = async (p: Page, text: string) => {
    await p.goto(`${SITE}/biblia/notite/`);
    await p.getByRole('button', { name: /^Modifică notița/ }).first().click();
    await p.locator('.nt-editor').fill(text);
  };
  await acum(c); await acum(t);
  await scrie(t, 'varianta de pe telefon');
  await scrie(c, 'varianta de pe calculator');
  await calc.setOffline(true);
  await c.getByRole('button', { name: 'Salvează' }).click();
  await c.waitForTimeout(3500);
  assert.equal((await mers(c)).motiv, undefined, 'fără internet nici nu încearcă, deci nu apare nicio eroare');
  await calc.setOffline(false); // pleacă singură
  await expect.poll(async () => Object.values((await memoria(c, 'sincronizare')).harta).length).toBeGreaterThan(3);
  await acum(c);

  // Pe telefon e încă în lucru: vine cealaltă variantă, ce scrii rămâne
  await acum(t);
  await expect(t.locator('.nt-editor')).toHaveValue('varianta de pe telefon');
  await t.getByRole('button', { name: 'Renunță' }).click();
  await expect(t.locator('#nt-lista')).toContainText('varianta de pe calculator');

  // Salvate amândouă înainte să se întâlnească: rămân ambele, la fel pe ambele dispozitive
  await scrie(t, 'A de pe telefon');
  await t.getByRole('button', { name: 'Salvează' }).click();
  await scrie(c, 'B de pe calculator');
  await c.getByRole('button', { name: 'Salvează' }).click();
  await acum(t); await acum(c); await acum(t);
  for (const p of [t, c]) {
    const note = (await memoria(p, 'notite')).filter((n: any) => !n.sters).map((n: any) => n.nota).sort();
    assert.deepEqual(note, ['A de pe telefon', 'B de pe calculator']);
    await expect(p.locator('#nt-lista')).toContainText('A de pe telefon');
    await expect(p.locator('#nt-lista')).toContainText('B de pe calculator');
  }
});

test('caseta deschisă în timp ce vine altă variantă: în listă și în capitol, niciun text nu dispare', async () => {
  const profil = () => browser.newContext({ viewport: { width: 1280, height: 900 } });
  const [xa, xb] = [await profil(), await profil()];
  const [a, b] = [await xa.newPage(), await xb.newPage()];
  const LISTA = `${SITE}/biblia/notite/`, FELURI = ['salveaza', 'anuleaza', 'ciorna', 'stearsa'] as const;
  const cazuri = (['lista', 'capitol'] as const).flatMap((unde) => FELURI.map((fel) => ({ unde, fel, id: `${unde}-${fel}` })));

  // Câte o notiță pentru fiecare caz, fiecare la alt verset
  await a.goto(capitol(3));
  await a.evaluate((ids) => {
    localStorage.notite = JSON.stringify(ids.map((id, i) => {
      const v = i + 1, e = document.querySelector(`.verse[data-v="${v}"]`)!.cloneNode(true) as Element;
      e.querySelectorAll('sup').forEach((s) => s.remove());
      return { id, capitol: 'ioan/3', deLa: { v, o: 0 }, panaLa: { v, o: 9 }, text: e.textContent!.slice(0, 9), nota: `vechi ${id}`,
        creat: '2026-12-20T10:00:00.000Z', modificat: '2026-12-20T10:00:00.000Z' };
    }));
  }, cazuri.map((x) => x.id));
  await a.goto(SITE + COD);
  await a.locator('#cod-creeaza').click();
  await expect(a.locator('#cod-stare')).toHaveText('Sincronizat acum.');
  await b.goto(SITE + COD);
  await b.locator('#cod-camp').fill((await a.locator('#cod-text').textContent())!);
  await b.locator('#cod-form button').click();
  await expect(b.locator('#cod-stare')).toHaveText('Sincronizat acum.');

  const rand = (p: Page, id: string) => p.locator(`#nt-lista li[data-id="${id}"]`);
  const inLista = async (p: Page, id: string, text: string) => {
    if (p.url() !== LISTA) await p.goto(LISTA);
    await rand(p, id).getByRole('button', { name: /^Modifică/ }).click();
    await p.locator('.nt-editor').fill(text);
  };
  const inCapitol = async (p: Page, id: string, text: string) => {
    await p.goto(capitol(3));
    await p.locator(`mark[data-ids="${id}"]`).first().click();
    await p.locator('#nota-text').fill(text);
  };
  const vii = async (p: Page, id: string): Promise<string[]> =>
    (await memoria(p, 'notite')).filter((n: any) => !n.sters && n.deLa.v === cazuri.findIndex((x) => x.id === id) + 1).map((n: any) => n.nota).sort();
  const ciorne = async (p: Page): Promise<string[]> => Object.values(await memoria(p, 'notite-ciorne') ?? {}).map((x: any) => x.nota);
  const toateLaFel = async (caz: string) => {
    for (const p of [a, b, a, b]) await acum(p);
    const [na, nb] = [await memoria(a, 'notite'), await memoria(b, 'notite')].map((l) => l.sort((x: any, y: any) => (x.id < y.id ? -1 : 1)));
    assert.deepEqual(na, nb, caz);
  };

  for (const { unde, fel, id } of cazuri) {
    const A = `A ${id}`, B = `B ${id}`, eLista = unde === 'lista';
    await (eLista ? inLista : inCapitol)(a, id, A);
    const salveaza = () => a.locator(eLista ? `#nt [data-cheie^="salveaza-"]` : '#nota-salveaza').click();
    // Lăsată la jumătate: aplicația se închide
    if (fel === 'ciorna') { await a.goto('about:blank'); await a.goto(eLista ? LISTA : capitol(3)); }
    if (fel === 'anuleaza') {
      if (eLista) await a.getByRole('button', { name: 'Renunță' }).click();
      else {
        await salveaza();
        await expect(a.locator('#sel-mesaj-actiune')).toHaveText('Anulează');
        await a.locator('#sel-mesaj-actiune').focus(); // cât ești pe el, mesajul așteaptă
      }
    }

    // Între timp, pe celălalt dispozitiv
    if (fel === 'stearsa') {
      await b.goto(LISTA);
      await rand(b, id).getByRole('button', { name: /^Șterge/ }).click();
    } else {
      await inLista(b, id, B);
      await b.locator(`[data-cheie="salveaza-${id}"]`).click();
    }
    await acum(b); await acum(a);

    if (fel === 'salveaza' || fel === 'stearsa') {
      await expect(a.locator(eLista ? '.nt-editor' : '#nota-text')).toHaveValue(A);
      if (fel === 'salveaza') await expect(a.getByText('Notița s-a schimbat între timp în altă parte. Dacă salvezi').filter({ visible: true })).toBeVisible();
      await salveaza();
    } else if (fel === 'ciorna') {
      if (eLista) await a.getByRole('button', { name: /^Continuă ciorna/ }).first().click();
      else {
        await a.goto(capitol(3));
        await a.locator(`mark[data-ids="${id}"]`).first().click();
        await expect(a.locator('#nota-text')).toHaveValue(B);
        await a.locator('#nota-ciorna-da').click();
      }
      await expect(a.locator(eLista ? '.nt-editor' : '#nota-text')).toHaveValue(A);
      await salveaza();
    } else {
      await a.locator(eLista ? `[data-cheie^="inapoi-"]` : '#sel-mesaj-actiune').click();
      const peA = [...await vii(a, id), ...await ciorne(a)];
      assert.ok(peA.includes(A) && peA.includes(B), `${id}, după Anulează: ${peA}`);
      if (eLista) {
        await a.getByRole('button', { name: /^Continuă ciorna/ }).first().click();
        await salveaza();
      }
    }
    await toateLaFel(id);
    const ramase = await vii(b, id);
    if (fel === 'stearsa') assert.deepEqual(ramase, [A], id);
    else if (fel === 'anuleaza' && !eLista) {
      assert.ok(ramase.includes(B), `${id}: ${ramase}`);
      assert.ok([...ramase, ...await ciorne(a)].includes(A), `${id}: ${ramase}`);
      await a.evaluate(() => localStorage.removeItem('notite-ciorne'));
    } else assert.deepEqual(ramase, [A, B], id);
  }
  await xa.close(); await xb.close();
});

test('iPhone: codul scanat în Safari spune de aplicația de pe ecranul principal, iar în aplicație nu', async () => {
  const x = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
  const p = await x.newPage();
  await p.goto(`${SITE}${COD}#cod=K7QM4XTR9WBDHN2F`);
  await expect(p.locator('#cod-iphone')).toBeVisible();
  await captura(p, 'iphone-scanat');
  // În aplicație n-are ce căuta
  await x.addInitScript(() => {
    const vechi = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === '(display-mode: standalone)' ? { matches: true } as MediaQueryList : vechi(q));
  });
  await p.goto('about:blank');
  await p.goto(`${SITE}${COD}#cod=K7QM4XTR9WBDHN2F`);
  await expect(p.locator('#cod-camp')).toHaveValue('K7QM-4XTR-9WBD-HN2F');
  await expect(p.locator('#cod-iphone')).toBeHidden();
  await x.close();
});

test('fără voie de a ține minte, pagina Notițelor nu spune că ar sta doar aici', async () => {
  const x = await browser.newContext();
  await x.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocat', 'SecurityError'); } }); });
  const p = await x.newPage();
  await p.goto(`${SITE}/biblia/notite/`);
  await expect(p.locator('#nt-blocat')).toBeVisible();
  await expect(p.locator('#nt-blocat')).not.toContainText('doar pe acest dispozitiv');
  await x.close();
});

test('deconectarea: păstrează sau șterge de aici, iar celălalt dispozitiv nu pierde nimic', async () => {
  await c.goto(SITE + COD);
  await c.locator('#cod-pleaca').click();
  await captura(c, 'deconectare');
  await c.locator('#cod-pastreaza').click();
  await expect(c.locator('#cod-mesaj')).toHaveText('Deconectat. Citirile și notițele au rămas aici.');
  assert.ok((await memoria(c, 'jurnal')).length);
  assert.equal(await c.evaluate(() => localStorage.sincronizare), undefined);
  await expect(c.locator('#cod-text')).toBeEmpty();

  await c.locator('#cod-camp').fill('K7QM-4XTR-9WBD-HN2F');
  await c.locator('#cod-form button').click();
  await expect(c.locator('#cod-camp-eroare')).toContainText('nu cunoaște codul');
  await c.locator('#cod-camp').fill(cod.toLowerCase());
  await c.locator('#cod-form button').click();
  await expect(c.locator('#cod-stare')).toHaveText('Sincronizat acum.');
  assert.equal((await memoria(c, 'notite')).filter((n: any) => !n.sters).length, 2, 'reconectat fără dubluri');

  assert.ok(await memoria(c, 'inceput-citire'), 'golirea de mai jos are ce șterge');
  // Ceva netrimis, fără internet: se spune înainte de ștergere
  await calc.setOffline(true);
  await c.evaluate(() => (window as any).__citite.adauga('marcu/1', '2026-12-25'));
  await c.locator('#cod-pleaca').click();
  await c.locator('#cod-goleste').click();
  await expect(c.locator('#cod-pleaca-eroare')).toContainText('se pierde');
  assert.ok(await memoria(c, 'jurnal'), 'încă nimic șters');
  await calc.setOffline(false);
  await c.reload();
  await c.locator('#cod-pleaca').click();
  await c.locator('#cod-goleste').click();
  await expect(c.locator('#cod-mesaj')).toContainText('s-au șters de aici');
  assert.deepEqual(await c.evaluate(() => Object.keys(localStorage).filter((k) => !['theme', 'litera'].includes(k) && !k.startsWith('pwa-last-day'))), []);
  await acum(t);
  const j = await memoria(t, 'jurnal');
  assert.ok(j.some((e: any) => e.capitol === 'marcu/1' && !e.sters), 'ce era netrimis a ajuns înainte');
  assert.equal(j.filter((e: any) => e.sters).length, 1, 'golirea nu șterge nimic în altă parte');
});

test('ștergerea de pe server, văzută de pe celălalt dispozitiv', async () => {
  await c.locator('#cod-camp').fill(cod);
  await c.locator('#cod-form button').click();
  await expect(c.locator('#cod-stare')).toHaveText('Sincronizat acum.');
  await t.goto(SITE + COD);
  await t.locator('#cod-sterge').click();
  await captura(t, 'stergere');
  await t.locator('#cod-sterge-da').click();
  await expect(t.locator('#cod-mesaj')).toContainText('s-a șters de pe server');
  assert.ok((await memoria(t, 'jurnal')).length);

  await c.locator('#cod-acum').click();
  await expect(c.locator('#cod-mesaj')).toContainText('a fost șters de pe alt dispozitiv');
  await expect(c.locator('#cod-nou')).toBeVisible();
  await captura(c, 'sters-in-alta-parte');
  assert.ok((await memoria(c, 'jurnal')).length);
  await c.goto(`${SITE}/biblia/citirea/`);
  await expect(c.locator('#ct-sincronizat')).toHaveText('Istoricul de pe server a fost șters');
});

test('serverul lipsește încă: 503, sau pagină HTML în loc de răspuns; liniște și fără cereri multe', async () => {
  for (const raspuns of [{ status: 503, contentType: 'application/json', body: '{"v":1,"eroare":"indisponibil"}' }, { status: 200, contentType: 'text/html', body: '<!doctype html>' }]) {
    const x = await browser.newContext({ viewport: { width: 390, height: 844 } });
    let cereri = 0;
    await x.route('**/api/sync', (r) => { cereri++; return r.fulfill(raspuns); });
    const p = await x.newPage();
    const erori: string[] = [];
    p.on('pageerror', (e) => erori.push(String(e)));
    await p.goto(SITE + COD);
    await p.locator('#cod-creeaza').click();
    await expect(p.locator('#cod-asteapta')).toBeVisible();
    await expect(p.locator('#cod-asteapta-dece')).toHaveText('Serverul nu e gata pentru sincronizare.');
    if (raspuns.status === 503) await captura(p, 'server-lipsa');
    for (const n of [1, 2, 3]) {
      await p.goto(capitol(n));
      await p.locator('.am-citit').first().click();
      await p.waitForTimeout(1300);
    }
    assert.equal(cereri, 1, 'după un eșec se așteaptă');
    assert.deepEqual(erori, []);
    assert.equal((await memoria(p, 'jurnal')).length, 3);
    await p.goto(SITE + COD);
    await p.locator('#cod-renunta').click();
    await expect(p.locator('#cod-nou')).toBeVisible();
    await x.close();
  }
});

test('fără internet: pagina e în pachetul aplicației instalate și se deschide cu serverul oprit', async () => {
  const { assets, bundles } = JSON.parse(readFileSync('dist/sw-precache.json', 'utf8'));
  const pagini = JSON.parse(readFileSync(`dist${bundles.find((b: string) => b.startsWith('/_offline/pagini.'))}`, 'utf8'));
  assert.ok(pagini[COD]);
  assert.ok(assets.some((a: string) => /\/sincronizare\.[^/]+\.js$/.test(a)), 'și codul de sincronizare, încărcat abia la nevoie');

  const p = await (await browser.newContext()).newPage();
  await p.goto(SITE + COD);
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await p.reload();
  await p.locator('#cod-creeaza').click();
  await expect(p.locator('#cod-stare')).toHaveText('Sincronizat acum.');
  const al = await p.locator('#cod-text').textContent();
  await emul!.inchide();
  await p.reload();
  await expect(p.locator('#cod-text')).toHaveText(al!);
  await p.locator('#cod-acum').click();
  await expect(p.locator('#cod-dece')).toHaveText('Nu e internet, sau serverul nu răspunde.');
  await expect(p.locator('#cod-stare')).toContainText('Sincronizat');
});
