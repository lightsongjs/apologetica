/**
 * Când se sincronizează: la câteva secunde după o schimbare, la deschidere, la întoarcerea în aplicație și când
 * revine internetul. Numai dacă dispozitivul are un cod; altfel nici nu se descarcă sincronizare.ts.
 * Filele își împart starea prin localStorage, iar lacătul din sincronizare.ts lasă una singură să lucreze.
 *
 * Pe window pleacă „date-aduse” și „notite-schimbate” (a venit ceva nou: ecranul se redesenează), apoi
 * „sincronizare-stare” (altă stare de arătat).
 */
import { tine, tinut } from './memorie';
import type { Bilant, Motiv } from './sincronizare';

const CHEIE_MERS = 'sincronizare-mers';
const MINUT = 60_000, ORA = 60 * MINUT;

/** Cum a mers ultima oară. Orele sunt în milisecunde. */
export interface Mers {
  reusit?: number;
  motiv?: Motiv;
  esecuri?: number;
  /** Până atunci nu se mai încearcă singur */
  asteapta?: number;
  /** Ce n-a putut pleca nici la o sincronizare reușită (notițe prea lungi): nu e motiv să se încerce iar */
  ramase?: string;
  preaMari?: number;
}
export type Rezultat = Partial<Bilant> & { ok: boolean; motiv?: Motiv };

function obiect(cheie: string): any {
  try {
    const o = JSON.parse(tinut(cheie) ?? 'null');
    return o && typeof o === 'object' ? o : null;
  } catch { return null; }
}
export const mersul = (): Mers => obiect(CHEIE_MERS) ?? {};
/** Codul acestui dispozitiv, fără să se încarce criptarea; null dacă nu e niciunul */
export const codul = (): { cod?: string; oprit?: true; inCreare?: true } | null => obiect('sincronizare');
const legat = () => { const s = codul(); return !!s?.cod && !s.oprit; };

const anunta = (...ce: ('date-aduse' | 'notite-schimbate' | 'sincronizare-stare')[]) => ce.forEach((e) => window.dispatchEvent(new Event(e)));
export function schimbaMersul(m: Mers | null) {
  if (m) tine(CHEIE_MERS, JSON.stringify(m));
  else try { localStorage.removeItem(CHEIE_MERS); } catch { /* memorie blocată */ }
  anunta('sincronizare-stare');
}

/** Cât se așteaptă după un eșec. 503 și lipsa funcției de pe server (site-ul de dinainte de bază) se răresc la o oră. */
function pauza(motiv: Motiv, esecuri: number): number {
  const treapta = 2 ** Math.min(esecuri - 1, 10);
  if (motiv === 'fara-retea') return Math.min(MINUT / 2 * treapta, 10 * MINUT);
  if (motiv === 'server' || motiv === 'raspuns-ciudat') return Math.min(MINUT * treapta, ORA);
  return ORA;
}

export function noteazaEsec(motiv: Motiv) {
  const { reusit, esecuri = 0 } = mersul();
  schimbaMersul({ reusit, motiv, esecuri: esecuri + 1, asteapta: Date.now() + pauza(motiv, esecuri + 1) });
}

let inMers: Promise<Rezultat> | undefined;
let ultimaIncercare = -Infinity;

/** O sincronizare chiar acum. Nu aruncă; două apeluri deodată fac una singură. */
export function sincronizeazaAcum(): Promise<Rezultat> {
  return (inMers ??= (async (): Promise<Rezultat> => {
    clearTimeout(ceas);
    ceas = undefined;
    const S = await import('./sincronizare');
    const r: Rezultat = await S.sincronizeaza({ memorie: localStorage });
    if (r.motiv === 'in-curs') programeaza(4000); // lucrează altă filă; dacă mai rămâne ceva, se vede atunci
    else if (r.ok) schimbaMersul({ reusit: Date.now(), ramase: S.deTrimis(localStorage), preaMari: r.preaMari?.length });
    else if (r.motiv !== 'oprit' && r.motiv !== 'fara-cod') noteazaEsec(r.motiv!);
    // Și la un eșec pe la mijloc: ce a venit până atunci e scris
    if (r.schimbat) anunta('date-aduse', 'notite-schimbate');
    return r;
  })()
    .catch((): Rezultat => ({ ok: false, motiv: 'fara-retea' })) // n-a venit nici codul de sincronizare
    .finally(() => { inMers = undefined; ultimaIncercare = performance.now(); }));
}

/** Ce s-a schimbat aici și n-a plecat încă */
export async function areDeTrimis(): Promise<boolean> {
  const d = (await import('./sincronizare')).deTrimis(localStorage);
  return !!d && d !== mersul().ramase;
}

/** Sincronizează dacă are ce trimite sau dacă ultima dată e mai veche de `prag` */
async function incearca(prag: number) {
  if (!legat() || inMers || navigator.onLine === false) return;
  const m = mersul();
  const acum = Date.now();
  // Un ceas dat înapoi nu blochează: mai mult de o oră nu se așteaptă niciodată
  const ramas = (m.asteapta ?? 0) - acum;
  if (ramas > 0 && ramas <= ORA) { programeaza(ramas); return; }
  const deCand = acum - (m.reusit ?? 0);
  try {
    if (deCand >= 0 && deCand < prag && !(await areDeTrimis())) return;
  } catch { return; } // memorie blocată sau fără internet la prima încărcare
  await sincronizeazaAcum();
}

let ceas: ReturnType<typeof setTimeout> | undefined;
let termen = 0;
/** Peste `ms`, dar la cel puțin 10 secunde după ultima. Schimbările făcute până atunci pleacă împreună. */
function programeaza(ms: number) {
  if (!legat()) return;
  const cand = Math.max(performance.now() + ms, ultimaIncercare + 10_000);
  if (ceas !== undefined && termen <= cand) return;
  clearTimeout(ceas);
  termen = cand;
  ceas = setTimeout(() => { ceas = undefined; incearca(Infinity); }, cand - performance.now());
}

/** O dată pe pagină, din Base.astro */
export function porneste() {
  for (const e of ['jurnal-schimbat', 'notite-schimbate', 'inceput-schimbat']) window.addEventListener(e, () => programeaza(3000));
  // Derulând prin capitole, locul se schimbă des
  window.addEventListener('ultima-schimbata', () => programeaza(15_000));
  window.addEventListener('online', () => {
    const m = mersul();
    if (m.motiv === 'fara-retea') schimbaMersul({ ...m, asteapta: undefined, esecuri: 0 });
    incearca(0);
  });
  const inapoi = () => { if (!document.hidden) incearca(MINUT / 2); };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) inapoi();
    else if (ceas !== undefined) incearca(Infinity); // pleacă din aplicație: ce aștepta se trimite acum
  });
  window.addEventListener('focus', inapoi);
  window.addEventListener('pageshow', (e) => { if (e.persisted) inapoi(); });
  // Deschiderea, după ce pagina s-a așezat
  setTimeout(() => incearca(MINUT / 2), 1000);
}
