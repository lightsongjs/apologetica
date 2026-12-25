/**
 * Evidențieri și notițe în pagina de capitol: bara de sub textul selectat, caseta de notiță
 * și <mark>-urile din text. Datele stau în lib/notite.ts.
 *
 * <mark>, nu CSS Custom Highlight API: merge și pe Safari dinainte de 17.2, iar apăsarea și
 * tastatura funcționează direct pe element. Pozițiile se socotesc în textul versetului, fără
 * număr, deci nu depind de cum e tăiat textul în <mark>-uri.
 */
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

/* ── Ciornele: ce ai scris și n-ai salvat ── */

interface Ciorna extends Pasaj { id?: string; nota: string; ref: string; la: number }
const CIORNE = 'notite-ciorne';
const cheieCiorna = (p: Pasaj & { id?: string }) => p.id ?? `${p.capitol}:${p.deLa.v}.${p.deLa.o}-${p.panaLa.v}.${p.panaLa.o}`;

function ciorne(): Record<string, Ciorna> {
  try {
    const c = JSON.parse(localStorage.getItem(CIORNE)!);
    return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
  } catch { return {}; }
}
function scrieCiorna(cheie: string, c: Ciorna | null): boolean {
  const toateCiornele = ciorne();
  if (!c && !(cheie in toateCiornele)) return true;
  if (c) toateCiornele[cheie] = c;
  else delete toateCiornele[cheie];
  try {
    if (Object.keys(toateCiornele).length) localStorage.setItem(CIORNE, JSON.stringify(toateCiornele));
    else localStorage.removeItem(CIORNE);
    return true;
  } catch { return false; }
}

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
    mesajTimp = window.setTimeout(ascundeMesajul, actiune ? 8000 : 4000);
  }
  function ascundeMesajul() {
    clearTimeout(mesajTimp);
    el('sel-mesaj').hidden = true;
  }
  el('sel-mesaj-actiune').addEventListener('click', () => { ascundeMesajul(); mesajActiune?.(); });

  /* Evidențierile din text */
  function picteazaTot() {
    // Altă filă poate schimba notițele chiar când selectezi: selecția se pune la loc
    const s = selectia();
    const ales = s.rangeCount && !s.isCollapsed && !dialog.open ? pasajul(continut, s.getRangeAt(0)) : null;
    const focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('mark.evidentiat')?.dataset.ids;
    const note = toate();
    continut.querySelectorAll('.capitol').forEach((c) => picteaza(c, note));
    if (ales && !ales.taiat) reselecteaza(ales);
    if (focus) focalizeaza(focus.split(' ')[0]);
  }
  const focalizeaza = (id: string) =>
    continut.querySelector<HTMLElement>(`mark[tabindex][data-ids~="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  function reselecteaza(p: Pasaj) {
    const range = rangePentru(continut, p);
    const s = selectia();
    if (!range || (s.rangeCount && s.toString() === range.toString())) return;
    s.removeAllRanges();
    s.addRange(range);
  }
  window.addEventListener('notite-schimbate', picteazaTot);
  window.addEventListener('storage', (e) => { if (e.key === 'notite' || e.key === null) picteazaTot(); });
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

  const seSelecteaza = () => {
    const s = selectia();
    return s.rangeCount > 0 && !s.isCollapsed && s.getRangeAt(0).intersectsNode(continut) && !dialog.open;
  };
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
    const altul = !ales || cheieCiorna(ales) !== cheieCiorna(pasaj);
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
  const salvat = (n: Notita) => mesaj('Salvat în Notițe', 'Anulează', () => { if (!sterge(n.id)) mesaj(NESALVAT); });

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
      salvat(n);
    } else {
      const n = existenta(p);
      gataSelectia();
      deschide(n ?? p, true);
    }
  });

  /* Caseta de notiță */
  let deschisa: (Pasaj & { id?: string }) | null = null;
  let initiala = '';
  let ref = '';

  const schimbat = () => camp.value !== initiala;
  const eticheta = () => { el('nota-renunta').textContent = deschisa?.id && !schimbat() ? 'Închide' : 'Renunță'; };

  function deschide(p: Pasaj & { id?: string; nota?: string }, scrie: boolean, text?: string, refStiut?: string) {
    if (dialog.open) return;
    ascundeMesajul();
    deschisa = { id: p.id, capitol: p.capitol, deLa: p.deLa, panaLa: p.panaLa, text: p.text };
    ref = refStiut ?? trimitere(numeCarte, p);
    initiala = p.nota ?? '';
    camp.value = text ?? ciorne()[cheieCiorna(deschisa)]?.nota ?? initiala;
    el('nota-titlu').textContent = ref;
    el('nota-citat').textContent = `„${p.text}”`;
    el('nota-citat').scrollTop = 0;
    el('nota-eroare').textContent = '';
    el('nota-sterge').hidden = !p.id;
    eticheta();
    dialog.showModal();
    incape();
    pauza();
    // La o evidențiere deschisă doar ca s-o vezi, tastatura telefonului nu sare
    if (scrie) { camp.focus(); camp.setSelectionRange(camp.value.length, camp.value.length); }
    else el('nota-titlu').focus();
  }

  function inchide() {
    const id = deschisa?.id;
    deschisa = null;
    dialog.close();
    pauza();
    if (id) focalizeaza(id);
  }

  /** Închidere fără salvare. `renunta` = ai apăsat butonul, deci ciorna nu se mai păstrează pe disc. */
  function lasa(renunta: boolean) {
    if (!deschisa) return;
    const p = { ...deschisa, nota: initiala };
    const [text, nescris, r] = [camp.value, !schimbat(), ref];
    const pastrata = scrieCiorna(cheieCiorna(p), renunta || nescris ? null : { ...deschisa, nota: text, ref: r, la: Date.now() });
    inchide();
    if (nescris) { if (!p.id) reselecteaza(p); return; }
    mesaj(renunta ? 'Notița nu s-a salvat' : pastrata ? 'Notița a rămas ciornă' : 'Notița nu e salvată', 'Continuă', () => deschide(p, true, text, r));
  }

  camp.addEventListener('input', () => {
    if (!deschisa) return;
    eticheta();
    scrieCiorna(cheieCiorna(deschisa), schimbat() ? { ...deschisa, nota: camp.value, ref, la: Date.now() } : null);
  });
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
    const { id, ...p } = deschisa;
    const nota = camp.value.trim() ? camp.value : '';
    const veche = initiala;
    const exista = !!id && toate().some((n) => n.id === id && !n.sters);
    let noua: Notita | null = null;
    // Ștearsă între timp în altă filă: ce ai scris se salvează ca notiță nouă
    const reusit = exista ? modifica(id!, { nota }) : !!(noua = adauga({ ...p, ...(nota ? { nota } : {}) }));
    if (!reusit) {
      el('nota-eroare').textContent = `${NESALVAT} Textul a rămas aici.`;
      return;
    }
    scrieCiorna(cheieCiorna(deschisa), null);
    inchide();
    if (noua) salvat(noua);
    else if (nota !== veche) mesaj('Notiță salvată', 'Anulează', () => { if (!modifica(id!, { nota: veche })) mesaj(NESALVAT); });
  }
  el('nota-form').addEventListener('submit', (e) => { e.preventDefault(); salveaza(); });

  el('nota-sterge').addEventListener('click', () => {
    const id = deschisa?.id;
    if (!id) return;
    if (!sterge(id)) { el('nota-eroare').textContent = 'Nu s-a putut șterge: memoria browserului e plină sau blocată.'; return; }
    const ciorna = ciorne()[id];
    scrieCiorna(id, null);
    inchide();
    mesaj('Evidențiere ștearsă', 'Anulează', () => {
      if (!refa(id)) mesaj(NESALVAT);
      else if (ciorna) scrieCiorna(id, ciorna);
    });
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
    const id = m.dataset.ids!.split(' ')[0];
    const n = toate().find((x) => x.id === id);
    if (n) deschide(n, false);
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

  // O notiță începută și nesalvată (aplicația s-a închis): o dată pe sesiune se oferă din nou
  const ramasa = Object.values(ciorne()).sort((a, b) => b.la - a.la)[0];
  if (ramasa) {
    try {
      if (sessionStorage.getItem('ciorna-vazuta') !== String(ramasa.la)) {
        sessionStorage.setItem('ciorna-vazuta', String(ramasa.la));
        const n = ramasa.id ? toate().find((x) => x.id === ramasa.id && !x.sters) : undefined;
        mesaj(`Notiță nesalvată la ${ramasa.ref}`, 'Continuă', () => {
          if (!n && ramasa.id) scrieCiorna(ramasa.id, null); // evidențierea ei nu mai există: devine notiță nouă
          deschide({ ...ramasa, id: n?.id, nota: n?.nota }, true, ramasa.nota, ramasa.ref);
        });
      }
    } catch { /* memorie blocată */ }
  }
}
