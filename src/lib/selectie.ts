/**
 * Evidențieri și notițe în pagina de capitol: bara de sub textul selectat, caseta de notiță
 * și <mark>-urile din text. Datele stau în lib/notite.ts.
 *
 * <mark>, nu CSS Custom Highlight API: merge și pe Safari dinainte de 17.2, iar apăsarea și
 * tastatura funcționează direct pe element. Pozițiile se socotesc în textul versetului, fără
 * număr, deci nu depind de cum e tăiat textul în <mark>-uri.
 */
import { ciornele, ciornePentru, ePeZi, incepe, type Baza, type CiornaCuCheie, type Scriere } from './ciorne';
import { adauga, modifica, peCapitol, refa, sterge, toate, type Notita } from './notite';

export interface Loc { v: number; o: number }
export interface Pasaj { capitol: string; deLa: Loc; panaLa: Loc; text: string }
export interface VersetText { v: number; text: string }
type Interval = Pick<Pasaj, 'deLa' | 'panaLa'>;

/* ── Partea fără pagină: se testează singură ── */

/** Textul dintre două locuri; versetele se leagă printr-un spațiu. */
export function textIntre(versete: VersetText[], { deLa, panaLa }: Interval): string {
  return versete
    .filter(({ v }) => v >= deLa.v && v <= panaLa.v)
    .map(({ v, text }) => text.slice(v === deLa.v ? deLa.o : 0, v === panaLa.v ? panaLa.o : undefined))
    .join(' ');
}

const DEPARTE = 3; // versete
const SCURT = 12; // litere

/**
 * Unde se află acum pasajul. Dacă textul Bibliei a fost îndreptat, îl caută în apropiere: întâi
 * exact, apoi doar după litere (fără semne, diacritice, majuscule). Null = mai bine nimic decât
 * alt pasaj. Un pasaj scurt se mută doar în versetul lui și doar dacă apare acolo o singură dată.
 */
export function gaseste(versete: VersetText[], n: Interval & { text: string }): Interval | null {
  if (textIntre(versete, n) === n.text) return { deLa: n.deLa, panaLa: n.panaLa };

  const litere: { c: string; litera: string; v: number; o: number }[] = [];
  versete.forEach(({ v, text }, i) => {
    if (i) litere.push({ c: ' ', litera: '', v, o: 0 });
    for (let o = 0; o < text.length; o++) litere.push({ c: text[o], litera: simplu(text[o]), v, o });
  });
  const cautat = [...n.text].map(simplu).join('');
  if (!cautat) return null;

  for (const exact of [true, false]) {
    const sir = exact ? litere : litere.filter((l) => l.litera);
    const text = sir.map((l) => (exact ? l.c : l.litera)).join('');
    const ce = exact ? n.text : cautat;
    const gasite: Interval[] = [];
    for (let i = text.indexOf(ce); i >= 0; i = text.indexOf(ce, i + 1)) {
      const a = sir[i];
      const b = sir[i + ce.length - 1];
      gasite.push({ deLa: { v: a.v, o: a.o }, panaLa: { v: b.v, o: b.o + 1 } });
    }
    if (cautat.length < SCURT) {
      const aici = gasite.filter((g) => g.deLa.v === n.deLa.v);
      if (aici.length) return aici.length === 1 ? aici[0] : null;
      continue;
    }
    const distanta = (g: Interval) => Math.abs(g.deLa.v - n.deLa.v) * 10000 + Math.abs(g.deLa.o - n.deLa.o);
    const aproape = gasite
      .filter((g) => Math.abs(g.deLa.v - n.deLa.v) <= DEPARTE)
      .sort((x, y) => distanta(x) - distanta(y));
    if (aproape.length) return aproape[0];
  }
  return null;
}

/** O literă fără diacritice și majuscule; '' pentru orice altceva. Lungimea rămâne cel mult 1. */
function simplu(c: string): string {
  const s = c.normalize('NFD')[0].toLowerCase();
  return s.length === 1 && /[\p{L}\p{N}]/u.test(s) ? s : '';
}

export function trimitere(numeCarte: string, { capitol, deLa, panaLa }: Omit<Pasaj, 'text'>): string {
  const [carte, nr] = capitol.split('/');
  const versete = deLa.v === panaLa.v ? deLa.v : `${deLa.v}–${panaLa.v}`;
  return `${carte === 'psalmi' ? 'Psalmul' : numeCarte} ${nr}:${versete}`;
}

/* ── Textul din pagină ── */

/** Nodurile de text ale versetului, fără numărul lui, cu poziția fiecăruia. */
function noduri(verset: Element): { nod: Text; o: number }[] {
  const mers = document.createTreeWalker(verset, NodeFilter.SHOW_TEXT, (n) =>
    n.parentElement!.closest('sup, a') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  const rez: { nod: Text; o: number }[] = [];
  for (let o = 0; mers.nextNode(); o += (mers.currentNode as Text).length) rez.push({ nod: mers.currentNode as Text, o });
  return rez;
}
const versetele = (capitol: Element) => [...capitol.querySelectorAll<HTMLElement>('.verse')];
const nrVerset = (e: HTMLElement) => Number(e.dataset.v);
const texte = (capitol: Element): VersetText[] =>
  versetele(capitol).map((e) => ({ v: nrVerset(e), text: noduri(e).map((n) => n.nod.data).join('') }));
const cheia = (capitol: Element) => capitol.querySelector<HTMLElement>('.am-citit')!.dataset.cheie!;

/** Selecția ca pasaj. Cea întinsă peste mai multe capitole se oprește la sfârșitul primului. */
function pasajul(continut: HTMLElement, range: Range): (Pasaj & { taiat: boolean }) | null {
  let rez: Pasaj | null = null;
  for (const capitol of continut.querySelectorAll('.capitol')) {
    if (!range.intersectsNode(capitol)) continue;
    let deLa: Loc | undefined;
    let panaLa: Loc | undefined;
    for (const e of versetele(capitol)) {
      if (!range.intersectsNode(e)) continue;
      for (const { nod, o } of noduri(e)) {
        if (!range.intersectsNode(nod)) continue;
        const a = nod === range.startContainer ? range.startOffset : 0;
        const b = nod === range.endContainer ? range.endOffset : nod.length;
        const ales = nod.data.slice(a, b);
        if (!ales.trim()) continue;
        // Spațiile de la margini nu se evidențiază
        deLa ??= { v: nrVerset(e), o: o + a + ales.length - ales.trimStart().length };
        panaLa = { v: nrVerset(e), o: o + a + ales.trimEnd().length };
      }
    }
    if (!deLa || !panaLa) continue;
    if (rez) return { ...rez, taiat: true };
    rez = { capitol: cheia(capitol), deLa, panaLa, text: textIntre(texte(capitol), { deLa, panaLa }) };
  }
  return rez && { ...rez, taiat: false };
}

/** Pasajul înapoi în pagină, dacă capitolul lui e încărcat. */
function rangePentru(continut: HTMLElement, { capitol, deLa, panaLa }: Omit<Pasaj, 'text'>): Range | null {
  const art = [...continut.querySelectorAll('.capitol')].find((c) => cheia(c) === capitol);
  const punct = (loc: Loc, laSfarsit: boolean) => {
    const e = art?.querySelector(`.verse[data-v="${loc.v}"]`);
    return e && noduri(e).find(({ nod, o }) => (laSfarsit ? loc.o <= o + nod.length : loc.o < o + nod.length));
  };
  const a = punct(deLa, false);
  const b = punct(panaLa, true);
  if (!a || !b) return null;
  const range = document.createRange();
  range.setStart(a.nod, deLa.o - a.o);
  range.setEnd(b.nod, panaLa.o - b.o);
  return range;
}

const pictat = new WeakMap<Element, string>();

/** Un capăt al selecției. În verset e o poziție în text, care rămâne bună după pictare; în rest, nodul nu se schimbă. */
type Capat = { verset: Element; o: number } | { nod: Node; o: number };
function capat(nod: Node, offset: number): Capat {
  const verset = (nod instanceof Element ? nod : nod.parentElement)?.closest('.verse');
  if (!verset || nod.parentElement?.closest('sup')) return { nod, o: offset };
  const pana = document.createRange();
  pana.setStart(verset, 0);
  pana.setEnd(nod, offset);
  let o = 0;
  for (const n of noduri(verset)) {
    if (n.nod === pana.endContainer) o += pana.endOffset;
    else if (pana.comparePoint(n.nod, n.nod.length) <= 0) o += n.nod.length;
  }
  return { verset, o };
}
function loculCapatului(c: Capat): [Node, number] {
  if ('nod' in c) return [c.nod, c.o];
  const n = noduri(c.verset).find(({ nod, o }) => c.o <= o + nod.length);
  return n ? [n.nod, c.o - n.o] : [c.verset, 0];
}

/** Pune <mark>-urile unui capitol. Suprapunerile se taie în bucăți; fiecare știe toate id-urile ei. */
function picteaza(capitol: Element, toateNotitele: Notita[]) {
  const cheie = cheia(capitol);
  const note = toateNotitele.filter((n) => n.capitol === cheie);
  const semnatura = JSON.stringify(note.map((n) => [n.id, n.deLa, n.panaLa, n.text, !!n.nota]));
  if ((pictat.get(capitol) ?? '[]') === semnatura) return;
  pictat.set(capitol, semnatura);

  for (const m of capitol.querySelectorAll('mark.evidentiat')) m.replaceWith(...m.childNodes);
  const versete = versetele(capitol);
  versete.forEach((e) => e.normalize());
  const text = texte(capitol);

  const locuri = note
    .flatMap((n) => { const loc = gaseste(text, n); return loc ? [{ ...loc, id: n.id, lung: n.text.length, nota: !!n.nota }] : []; })
    .sort((x, y) => x.lung - y.lung); // cea mai scurtă e deasupra: ea se deschide la apăsare
  const vazute = new Set<string>();
  // Inițiala mare plutește în afara <mark>-ului, deci se colorează separat
  versete[0]?.closest('.versete')?.classList.toggle('initiala-evidentiata', locuri.some((l) => l.deLa.v === text[0].v && l.deLa.o === 0));

  versete.forEach((e, i) => {
    const v = text[i].v;
    const aici = locuri
      .filter((l) => l.deLa.v <= v && l.panaLa.v >= v)
      .map((l) => ({ ...l, a: l.deLa.v === v ? l.deLa.o : 0, b: l.panaLa.v === v ? l.panaLa.o : text[i].text.length }));
    if (!aici.length) return;
    const taieturi = [...new Set(aici.flatMap((l) => [l.a, l.b]))].sort((x, y) => x - y);
    for (const { nod, o } of noduri(e)) {
      let rest = nod;
      let la = o;
      const capat = o + nod.length;
      for (const t of [...taieturi.filter((t) => t > o && t < capat), capat]) {
        const bucata = rest;
        if (t < capat) rest = rest.splitText(t - la);
        const peste = aici.filter((l) => l.a <= la && l.b >= t);
        if (peste.length && t > la) {
          const m = document.createElement('mark');
          m.className = 'evidentiat';
          m.dataset.ids = peste.map((l) => l.id).join(' ');
          if (peste.some((l) => l.nota && l.panaLa.v === v && l.b === t)) m.classList.add('cu-nota');
          // O singură oprire cu Tab pentru fiecare evidențiere
          if (!vazute.has(peste[0].id)) {
            vazute.add(peste[0].id);
            m.tabIndex = 0;
            m.setAttribute('role', 'button');
            m.setAttribute('aria-haspopup', 'dialog');
          }
          bucata.replaceWith(m);
          m.append(bucata);
        }
        la = t;
      }
    }
  });
}

const cheiePasaj = (p: Pasaj) => `${p.capitol}:${p.deLa.v}.${p.deLa.o}-${p.panaLa.v}.${p.panaLa.o}`;

async function copiaza(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fără voie sau pe http: calea veche, care nu strică selecția
    let pus = false;
    const pune = (e: ClipboardEvent) => { e.preventDefault(); e.clipboardData?.setData('text/plain', text); pus = !!e.clipboardData; };
    document.addEventListener('copy', pune, { once: true });
    try { return document.execCommand('copy') && pus; } catch { return false; } finally { document.removeEventListener('copy', pune); }
  }
}

const NESALVAT = 'Nu s-a putut salva: memoria browserului e plină sau blocată.';

export function pregatesteSelectia(continut: HTMLElement) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const html = document.documentElement;
  const numeCarte = continut.dataset.nume!;
  const bara = el('sel-bara');
  const dialog = el<HTMLDialogElement>('nota-dialog');
  const camp = el<HTMLTextAreaElement>('nota-text');
  const selectia = () => window.getSelection()!;

  /* Mesajul scurt */
  let mesajTimp = 0;
  let mesajActiune: (() => void) | undefined;
  function mesaj(text: string, eticheta = '', actiune?: () => void) {
    clearTimeout(mesajTimp);
    el('sel-mesaj').hidden = false;
    el('sel-mesaj-text').textContent = text;
    el('sel-mesaj-actiune').textContent = eticheta;
    el('sel-mesaj-actiune').hidden = !actiune;
    mesajActiune = actiune;
    const expira = () => {
      // Cât ești pe el, cu mouse-ul sau cu tastatura, mesajul așteaptă
      if (el('sel-mesaj').matches(':hover, :focus-within')) mesajTimp = window.setTimeout(expira, 2000);
      else ascundeMesajul();
    };
    mesajTimp = window.setTimeout(expira, actiune ? 8000 : 4000);
  }
  function ascundeMesajul() {
    clearTimeout(mesajTimp);
    el('sel-mesaj').hidden = true;
  }
  el('sel-mesaj-actiune').addEventListener('click', (e) => {
    ascundeMesajul();
    mesajActiune?.();
    // De la tastatură, focusul trece pe butonul mesajului următor
    if (!e.detail && !el('sel-mesaj-actiune').hidden) el('sel-mesaj-actiune').focus();
  });

  /* Evidențierile din text */
  function picteazaTot() {
    // Altă filă poate schimba notițele chiar când selectezi: selecția se pune la loc, cu tot cu direcție
    const s = selectia();
    const capete = s.anchorNode && s.focusNode && !s.isCollapsed && !dialog.open && seSelecteaza()
      ? [capat(s.anchorNode, s.anchorOffset), capat(s.focusNode, s.focusOffset)] : null;
    const focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('mark.evidentiat')?.dataset.ids;
    const note = toate();
    continut.querySelectorAll('.capitol').forEach((c) => picteaza(c, note));
    if (capete) {
      const [[a, ao], [b, bo]] = capete.map(loculCapatului);
      // Un capitol nou, fără evidențieri, n-a atins selecția: nu se umblă la ea
      if (a !== s.anchorNode || ao !== s.anchorOffset || b !== s.focusNode || bo !== s.focusOffset) s.setBaseAndExtent(a, ao, b, bo);
    }
    if (focus) focalizeaza(focus.split(' ')[0]);
    if (dialog.open) improspateaza();
  }
  const focalizeaza = (id: string) =>
    continut.querySelector<HTMLElement>(`mark[tabindex][data-ids~="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  function reselecteaza(p: Pasaj) {
    const range = rangePentru(continut, p);
    const s = selectia();
    if (!range) return;
    s.removeAllRanges();
    s.addRange(range);
  }
  window.addEventListener('notite-schimbate', picteazaTot);
  window.addEventListener('storage', (e) => { if (e.key === 'notite' || e.key === null) picteazaTot(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) picteazaTot(); });
  // Capitolele adăugate din mers
  new MutationObserver(picteazaTot).observe(continut, { childList: true });
  picteazaTot();

  /* Bara de sub selecție */
  let ales: Pasaj | null = null; // rămâne valabil și dacă telefonul stinge selecția la apăsare
  let rangeAles: Range | null = null;
  let asteptare = 0;
  let mouseJos = false;
  let baraApasata = -Infinity;
  let cuDegetul = matchMedia('(pointer: coarse)').matches;

  function seSelecteaza() {
    const s = selectia();
    return s.rangeCount > 0 && !s.isCollapsed && s.getRangeAt(0).intersectsNode(continut) && !dialog.open;
  }
  const pauza = () => html.classList.toggle('selectie', dialog.open || !bara.hidden || seSelecteaza());

  function ascundeBara() {
    clearTimeout(asteptare);
    bara.hidden = true;
    ales = rangeAles = null;
    pauza();
  }

  function verifica(linistit = false) {
    clearTimeout(asteptare);
    if (mouseJos) return;
    if (!seSelecteaza()) {
      // Pe unele telefoane selecția dispare înainte să ajungă apăsarea la buton
      const ramas = 800 - (performance.now() - baraApasata);
      if (!bara.hidden && ramas > 0) asteptare = window.setTimeout(verifica, ramas);
      else ascundeBara();
      return;
    }
    const p = pasajul(continut, selectia().getRangeAt(0));
    if (!p) return ascundeBara();
    const { taiat, ...pasaj } = p;
    const altul = !ales || cheiePasaj(ales) !== cheiePasaj(pasaj);
    ales = pasaj;
    rangeAles = rangePentru(continut, pasaj);
    if (altul) el('sel-copiaza-text').textContent = 'Copiază';
    el('sel-taiat').hidden = !taiat;
    el('sel-taiat').textContent = taiat ? `Doar partea din ${trimitere(numeCarte, pasaj)}` : '';
    const eraAscunsa = bara.hidden;
    bara.hidden = false;
    pauza();
    const lipsa = asazaBara();
    if (lipsa <= 0 || (!altul && !eraAscunsa && !linistit)) return;
    // Fără loc dedesubt: textul urcă puțin, dar nu cât degetul mai trage de selecție
    if (cuDegetul && !linistit) {
      bara.hidden = true;
      asteptare = window.setTimeout(() => verifica(true), 500);
    } else window.scrollBy({ top: lipsa, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /** Întoarce câți pixeli lipsesc ca bara să încapă sub selecție. */
  function asazaBara(): number {
    if (!rangeAles) return 0;
    const cutii = [...rangeAles.getClientRects()].filter((r) => r.width);
    const ultima = cutii.at(-1);
    if (!ultima) return 0;
    const jos = Math.max(...cutii.map((r) => r.bottom));
    const sus = Math.min(...cutii.map((r) => r.top));
    // Loc pentru mânerele selecției; sus de tot, meniul telefonului coboară și el sub text
    const spatiu = !cuDegetul ? 10 : sus < 72 ? 88 : 36;
    const limita = window.innerHeight - parseFloat(getComputedStyle(bara).scrollMarginBottom) - bara.offsetHeight;
    const ideal = jos + spatiu;
    // Ultimul rând e cu totul sub ecran: bara stă la marginea de jos. Dacă se vede măcar o parte din el, textul urcă.
    const subEcran = ultima.top >= window.innerHeight;
    let y = subEcran && sus < limita ? limita : ideal;
    let lipsa = subEcran ? 0 : ideal - limita;
    // La capătul paginii textul nu mai are cât urca: bara trece deasupra, lăsând loc meniului telefonului.
    // Se măsoară body, nu scrollHeight: pe acela îl lungește chiar bara.
    if (lipsa > document.body.getBoundingClientRect().bottom - window.innerHeight + 1) {
      const deasupra = sus - bara.offsetHeight - (cuDegetul ? 72 : 10);
      y = deasupra >= 0 ? deasupra : limita;
      lipsa = 0;
    }
    const cadru = continut.getBoundingClientRect();
    const x = Math.max(cadru.left, Math.min(cadru.right - bara.offsetWidth, (ultima.left + ultima.right - bara.offsetWidth) / 2));
    bara.style.top = `${Math.round(y + window.scrollY)}px`;
    bara.style.left = `${Math.round(x + window.scrollX)}px`;
    return lipsa;
  }

  document.addEventListener('selectionchange', () => {
    if (dialog.open) return;
    clearTimeout(asteptare);
    if (seSelecteaza()) pauza();
    asteptare = window.setTimeout(verifica, cuDegetul ? 300 : 120);
  });
  let baraLaApasare = false;
  document.addEventListener('pointerdown', (e) => {
    cuDegetul = e.pointerType !== 'mouse';
    baraLaApasare = !bara.hidden;
    if (bara.contains(e.target as Node)) baraApasata = performance.now();
    else mouseJos = e.pointerType === 'mouse' && e.button === 0;
  }, true);
  for (const tip of ['pointerup', 'pointercancel'] as const) {
    document.addEventListener(tip, () => {
      if (!mouseJos) return;
      mouseJos = false;
      clearTimeout(asteptare);
      asteptare = window.setTimeout(verifica, 30);
    }, true);
  }
  bara.addEventListener('mousedown', (e) => e.preventDefault()); // selecția rămâne
  window.addEventListener('scroll', () => { if (!bara.hidden) asazaBara(); }, { passive: true });
  window.addEventListener('resize', () => { if (!bara.hidden) asazaBara(); });

  document.addEventListener('keydown', (e) => {
    if (bara.hidden) return;
    const inBara = bara.contains(document.activeElement);
    if (e.key === 'Escape') {
      e.stopPropagation(); // Escape închide bara, nu și derularea automată
      selectia().removeAllRanges();
      ascundeBara();
    } else if (e.key === 'Tab' && !e.shiftKey && !inBara) {
      e.preventDefault();
      bara.querySelector('button')!.focus({ preventScroll: true });
    } else if (inBara && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.shiftKey) {
      const butoane = [...bara.querySelectorAll('button')];
      const i = butoane.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowRight' ? 1 : -1);
      butoane[(i + butoane.length) % butoane.length].focus();
      e.preventDefault();
    }
  }, true);

  const existenta = (p: Pasaj) => peCapitol(p.capitol).find((n) =>
    n.deLa.v === p.deLa.v && n.deLa.o === p.deLa.o && n.panaLa.v === p.panaLa.v && n.panaLa.o === p.panaLa.o);
  const gataSelectia = () => { selectia().removeAllRanges(); ascundeBara(); };
  bara.addEventListener('click', async (e) => {
    const ce = (e.target as Element).closest<HTMLElement>('[data-sel]')?.dataset.sel;
    if (!ce || !ales) return;
    const p = ales;
    if (ce === 'copiaza') {
      const reusit = await copiaza(`„${p.text}” (${trimitere(numeCarte, p)})`);
      if (reusit) el('sel-copiaza-text').textContent = 'Copiat';
      else mesaj('Nu s-a putut copia. Încearcă din meniul telefonului sau cu Ctrl+C.');
    } else if (ce === 'evidentiaza') {
      if (existenta(p)) { gataSelectia(); mesaj('E deja evidențiat'); return; }
      const n = adauga(p);
      if (!n) return mesaj(NESALVAT);
      gataSelectia();
      focalizeaza(n.id);
      salvat(n.id, p, '', null);
    } else {
      const n = existenta(p);
      gataSelectia();
      deschide(n ? [n] : [p], true);
    }
  });

  /* Caseta de notiță */
  let deschisa: Baza | null = null;
  let vecine: Baza[] = []; // evidențierile suprapuse din locul apăsat; una acoperită cu totul nu se poate apăsa altfel
  let initiala = ''; // ce e salvat
  let scriere: Scriere;
  let oferta: CiornaCuCheie | undefined;
  let ref = '';
  let pastrata = true; // ce ai scris e și pe disc, nu doar pe ecran

  const vie = (id?: string) => (id ? toate().find((n) => n.id === id) : undefined);
  const schimbat = () => camp.value.trim() !== initiala;
  const taie = (text: string, cat = 60) => (text.length > cat ? `${text.slice(0, cat).trimEnd()}…` : text);
  function eticheta() {
    el('nota-renunta').textContent = deschisa?.id && !schimbat() ? 'Închide' : 'Renunță';
    el('nota-sterge').textContent = initiala || camp.value.trim() ? 'Șterge evidențierea și notița' : 'Șterge evidențierea';
  }

  /** `pasaje`: cel de deschis, apoi cele suprapuse cu el */
  function deschide(pasaje: Baza[], scrie: boolean, reluata?: Partial<CiornaCuCheie> & { nota: string }) {
    const [p] = vecine = pasaje;
    ascundeMesajul();
    const n = vie(p.id); // ștearsă între timp: ce scrii devine notiță nouă
    deschisa = { ...(n && { id: n.id }), capitol: p.capitol, deLa: p.deLa, panaLa: p.panaLa, text: p.text };
    ref = trimitere(numeCarte, p);
    initiala = n?.nota ?? '';
    // Ciorna se pune singură în casetă doar dacă notița n-a fost schimbată de atunci; altfel se oferă
    const ale = ciornePentru(deschisa, toate());
    reluata ??= ale.find((c) => ePeZi(c, initiala));
    scriere = incepe(deschisa, ref, reluata ? reluata.dinainte ?? '' : initiala, reluata);
    oferta = ale.find((c) => c.cheie !== scriere.cheie && c.nota.trim() !== initiala);
    camp.value = reluata?.nota ?? initiala;
    el('nota-titlu').textContent = ref;
    el('nota-citat').textContent = `„${p.text}”`;
    el('nota-citat').scrollTop = 0;
    el('nota-eroare').textContent = '';
    el('nota-ciorna').hidden = !oferta;
    if (oferta) el('nota-ciorna-text').textContent = `Ai aici și o ciornă nesalvată: „${taie(oferta.nota)}”`;
    el('nota-schimbata').hidden = ePeZi(scriere, initiala) || !initiala;
    el('nota-sterge').hidden = !n;
    el('nota-alta').hidden = pasaje.length < 2;
    if (pasaje.length > 1) el('nota-alta').textContent = `Altă evidențiere de aici: ${trimitere(numeCarte, pasaje[1])}, „${taie(pasaje[1].text, 30)}”`;
    eticheta();
    if (!dialog.open) dialog.showModal();
    pastreaza();
    incape();
    pauza();
    // La o evidențiere deschisă doar ca s-o vezi, tastatura telefonului nu sare
    if (scrie) { camp.focus(); camp.setSelectionRange(camp.value.length, camp.value.length); }
    else el('nota-titlu').focus();
  }

  /** Notița deschisă s-a schimbat în altă filă sau pe alt dispozitiv */
  function improspateaza() {
    const n = vie(deschisa?.id);
    if (!n || (n.nota ?? '') === initiala) return;
    if (schimbat()) { el('nota-schimbata').hidden = false; return; }
    initiala = camp.value = n.nota ?? '';
    scriere = incepe(deschisa!, ref, initiala);
    eticheta();
  }

  /** Ține ciorna la zi. false dacă nu încape pe disc, adică textul e doar pe ecran. */
  function pastreaza(): boolean {
    if (schimbat()) pastrata = scriere.scrie(camp.value);
    else { scriere.gata(); pastrata = true; }
    if (!pastrata) el('nota-eroare').textContent = 'Memoria browserului e plină sau blocată. Dacă închizi, textul se pierde: copiază-l întâi în altă parte.';
    else if (el('nota-eroare').textContent) el('nota-eroare').textContent = '';
    return pastrata;
  }

  function inchide(focus = deschisa?.id) {
    deschisa = null;
    dialog.close();
    pauza();
    if (focus) focalizeaza(focus);
  }

  /** Închidere fără salvare. `renunta` = ai apăsat butonul, deci ciorna nu se mai păstrează pe disc. */
  function lasa(renunta: boolean) {
    if (!deschisa) return;
    const nescris = !schimbat();
    if (!renunta && !pastreaza()) {
      if (!dialog.open) dialog.showModal(); // închisă din greșeală: textul nu e nicăieri altundeva
      return;
    }
    const [p, c] = [vecine, scriere.ciorna(camp.value)];
    if (renunta) scriere.gata();
    const { id } = deschisa;
    inchide();
    if (nescris) { if (!id) reselecteaza(c); return; }
    mesaj(renunta ? 'Notița nu s-a salvat' : 'Notița a rămas ciornă', 'Continuă', () => deschide(p, true, renunta ? c : ciornele().find((x) => x.cheie === c.cheie)));
  }

  camp.addEventListener('input', () => { if (deschisa) { eticheta(); pastreaza(); } });
  window.addEventListener('beforeunload', (e) => { if (deschisa && !pastrata) e.preventDefault(); });
  el('nota-ciorna-da').addEventListener('click', () => { if (oferta && pastreaza()) deschide(vecine, true, oferta); });
  el('nota-alta').addEventListener('click', () => { if (pastreaza()) deschide([...vecine.slice(1), vecine[0]], false); });
  el('nota-renunta').addEventListener('click', () => lasa(true));
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); lasa(false); }); // butonul Înapoi de pe Android
  dialog.addEventListener('close', () => { if (deschisa) lasa(false); });
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation(); // tastele scrise aici nu sunt comenzi pentru pagină
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); lasa(false); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); salveaza(); }
  });
  // Apăsare pe lângă casetă; o selecție de text începută înăuntru și scăpată afară nu închide
  let apasatAfara = false;
  const afara = (e: Event) => !(e.target as Element).closest('.nota-panou');
  dialog.addEventListener('pointerdown', (e) => { apasatAfara = afara(e); });
  dialog.addEventListener('click', (e) => { if (apasatAfara && afara(e)) lasa(false); });

  function salveaza() {
    if (!deschisa) return;
    const nota = camp.value.trim();
    const p = deschisa;
    if (p.id && !schimbat()) { scriere.gata(); inchide(); return; } // nimic de scris: poate altă filă a salvat ceva nou
    const veche = vie(p.id);
    let noua: Notita | null = null;
    // Ștearsă între timp în altă filă: ce ai scris se salvează ca notiță nouă
    const reusit = veche ? modifica(veche.id, { nota }, scriere.dinainte) : !!(noua = adauga({ ...p, nota }));
    if (!reusit) {
      el('nota-eroare').textContent = `${NESALVAT} Textul a rămas aici.`;
      return;
    }
    scriere.gata();
    inchide(noua?.id ?? p.id);
    if (reusit === 'amandoua') mesaj('Notița fusese schimbată între timp în altă parte. Ambele texte sunt în Notițe.', 'Vezi', laNotite);
    else if (reusit === 'ramasa') mesaj('Notița fusese schimbată între timp în altă parte și a rămas cum e acum.');
    else if (noua) salvat(noua.id, p, nota, null);
    else salvat(veche!.id, p, nota, veche!.nota ?? '');
  }
  el('nota-form').addEventListener('submit', (e) => { e.preventDefault(); salveaza(); });
  const laNotite = () => { location.href = '/biblia/notite/'; };

  /** `veche` = ce era înainte; null dacă evidențierea e nouă. Anularea nu pierde textul: îl lasă ciornă. */
  function salvat(id: string, p: Baza, nota: string, veche: string | null) {
    mesaj(veche === null ? 'Salvat în Notițe' : 'Notiță salvată', 'Anulează', () => {
      const n = vie(id);
      if (!n) return;
      if ((n.nota ?? '') !== nota) return mesaj('Notița s-a schimbat între timp și a rămas cum e acum.');
      const baza = { ...p, id: veche === null ? undefined : id };
      const s = incepe(baza, trimitere(numeCarte, p), veche ?? '');
      if (nota && !s.scrie(nota)) return mesaj('Memoria browserului e plină. Notița a rămas salvată.');
      if (!(veche === null ? sterge(id) : modifica(id, { nota: veche }))) { s.gata(); return mesaj(NESALVAT); }
      if (nota) mesaj('Textul a rămas ciornă', 'Continuă', () => deschide([baza], true, s.ciorna(nota)));
    });
  }

  el('nota-sterge').addEventListener('click', (e) => {
    const p = deschisa;
    if (!p?.id) return;
    const { id } = p;
    if (vie(id) && !sterge(id)) { el('nota-eroare').textContent = 'Nu s-a putut șterge: memoria browserului e plină sau blocată.'; return; }
    const [text, s, cuNota] = [schimbat() ? camp.value : '', scriere, !!(initiala || camp.value.trim())];
    s.gata();
    inchide();
    mesaj(cuNota ? 'Evidențierea și notița au fost șterse' : 'Evidențiere ștearsă', 'Anulează', () => {
      if (!refa(id)) return mesaj(NESALVAT);
      if (text) s.scrie(text);
      focalizeaza(id);
    });
    // Marcajul nu mai există. De la tastatură, focusul merge la „Anulează”; altfel, la verset.
    if (!e.detail) el('sel-mesaj-actiune').focus();
    else {
      const verset = [...continut.querySelectorAll('.capitol')].find((c) => cheia(c) === p.capitol)?.querySelector<HTMLElement>(`.verse[data-v="${p.deLa.v}"]`);
      if (verset) { verset.tabIndex = -1; verset.focus({ preventScroll: true }); }
    }
  });

  // Caseta stă în partea de ecran pe care tastatura n-o acoperă
  const vv = window.visualViewport;
  function incape() {
    if (!vv || !dialog.open) return;
    dialog.style.setProperty('--vv-sus', `${vv.offsetTop}px`);
    dialog.style.setProperty('--vv-inalt', `${vv.height}px`);
  }
  vv?.addEventListener('resize', incape);
  vv?.addEventListener('scroll', incape);

  /* Apăsarea pe o evidențiere */
  function deschideMarcajul(m: HTMLElement) {
    const note = m.dataset.ids!.split(' ').flatMap((id) => vie(id) ?? []);
    if (note.length) deschide(note, false);
  }
  continut.addEventListener('click', (e) => {
    const m = (e.target as Element).closest<HTMLElement>('mark.evidentiat');
    // Apăsarea care doar stinge o selecție nu deschide nimic
    if (m && !baraLaApasare && selectia().isCollapsed) deschideMarcajul(m);
  });
  continut.addEventListener('keydown', (e) => {
    const m = (e.target as Element).closest<HTMLElement>('mark.evidentiat');
    if (m && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); deschideMarcajul(m); }
  });

  // Ce a rămas nesalvat (aplicația s-a închis): o dată pe sesiune se oferă din nou; toate stau în Notițe
  const ramase = ciornele();
  if (ramase.length) {
    const [c] = ramase;
    try {
      if (sessionStorage.getItem('ciorna-vazuta') !== String(c.la)) {
        sessionStorage.setItem('ciorna-vazuta', String(c.la));
        if (ramase.length > 1) mesaj(`Ai ${ramase.length} notițe nesalvate`, 'Vezi', laNotite);
        else mesaj(`Notiță nesalvată la ${c.ref}`, 'Continuă', () => {
          const acum = ciornele().find((x) => x.cheie === c.cheie);
          if (acum) deschide([acum], true, acum);
          else mesaj('Ciorna a fost deja salvată sau ștearsă.');
        });
      }
    } catch { /* memorie blocată */ }
  }
}
