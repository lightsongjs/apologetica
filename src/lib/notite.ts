/**
 * Evidențierile și notițele pe textul Bibliei, ținute în localStorage.notite (doar în browser).
 * Înregistrările se vor sincroniza cândva după id, cu ultimul `modificat` câștigător: de aceea
 * ștergerea lasă o urmă (`sters`), iar orice scriere înaintează `modificat`.
 * După fiecare scriere reușită, pe window pleacă evenimentul „notite-schimbate”.
 */
import { BOOKS_METADATA } from './bible-books';

/** v = numărul versetului; o = poziția în textul lui, fără număr */
export interface Pozitie { v: number; o: number }
export interface Notita {
  id: string;
  /** „ioan/1” */
  capitol: string;
  deLa: Pozitie;
  /** Exclusiv */
  panaLa: Pozitie;
  /** Exact textul biblic selectat */
  text: string;
  nota?: string;
  creat: string;
  modificat: string;
  trimis?: string;
  sters?: true;
}

const CHEIE = 'notite';

/** Toate cărțile, în ordinea din Biblie */
export const CARTI = [...BOOKS_METADATA.VT, ...BOOKS_METADATA.NT];
const locCarte = new Map(CARTI.map((c, i) => [c.slug, i]));

export const ePozitie = (p: any) => Number.isInteger(p?.v) && Number.isInteger(p?.o);
const eData = (d: any) => typeof d === 'string' && !Number.isNaN(Date.parse(d));
const eNotita = (n: any): n is Notita =>
  typeof n?.id === 'string' && /^[^/]+\/\d+$/.test(n.capitol) && ePozitie(n.deLa) && ePozitie(n.panaLa)
  && typeof n.text === 'string' && (n.nota === undefined || typeof n.nota === 'string')
  && eData(n.creat) && eData(n.modificat);

/** Tot ce e scris, și înregistrările pe care nu le înțelegem: la scriere se păstrează. Aruncă dacă memoria e blocată. */
function citeste(): { lista: unknown[]; brut: string | null; stricat: boolean } {
  const brut = localStorage.getItem(CHEIE);
  if (brut === null) return { lista: [], brut, stricat: false };
  try {
    const lista = JSON.parse(brut);
    if (Array.isArray(lista)) return { lista, brut, stricat: false };
  } catch { /* JSON stricat */ }
  return { lista: [], brut, stricat: true };
}

/**
 * Recitește memoria, aplică schimbarea și scrie. `schimba` întoarce false dacă nu are ce scrie.
 * JSON-ul stricat se pune întâi deoparte; dacă nici copia nu încape, nu se scrie nimic.
 */
function scrie(schimba: (lista: unknown[]) => boolean): boolean {
  try {
    const { lista, brut, stricat } = citeste();
    if (!schimba(lista)) return false;
    if (stricat) localStorage.setItem(`${CHEIE}-stricate-${Date.now()}`, brut!);
    localStorage.setItem(CHEIE, JSON.stringify(lista));
  } catch {
    return false; // memorie plină sau blocată: ce era scris a rămas
  }
  window.dispatchEvent(new Event('notite-schimbate'));
  return true;
}

const gaseste = (lista: unknown[], id: string) => lista.find((n): n is Notita => eNotita(n) && n.id === id);

/** Momentul scrierii, mereu după `modificat`, chiar dacă ceasul dispozitivului a dat înapoi */
const dupa = (n: Notita, cand = Date.now()) =>
  new Date(Math.max(cand, Date.parse(n.modificat) + 1)).toISOString();

/** Scrisă, dar cu același conținut: dacă era trimisă, rămâne trimisă */
function atinge(n: Notita) {
  const trimisa = eTrimisa(n);
  n.modificat = dupa(n);
  if (trimisa) n.trimis = n.modificat;
}

function inOrdine(a: Notita, b: Notita): number {
  const [ca, na] = a.capitol.split('/');
  const [cb, nb] = b.capitol.split('/');
  return (locCarte.get(ca) ?? 999) - (locCarte.get(cb) ?? 999) || Number(na) - Number(nb)
    || a.deLa.v - b.deLa.v || a.deLa.o - b.deLa.o || Date.parse(a.creat) - Date.parse(b.creat);
}

/** Cum e memoria: „blocata” = nu se poate citi deloc; „stricata” = e ceva scris, dar nu se înțelege */
export function stareaMemoriei(): 'buna' | 'blocata' | 'stricata' {
  try { return citeste().stricat ? 'stricata' : 'buna'; } catch { return 'blocata'; }
}

/** Ce nu se mai poate citi, așa cum a rămas scris: înregistrări, sau tot ce s-a pus deoparte */
export function necitite(): string[] {
  try {
    const { lista, brut, stricat } = citeste();
    return [
      ...(stricat ? [brut!] : []),
      ...lista.filter((n) => !eNotita(n)).map((n) => JSON.stringify(n)),
      ...Object.keys(localStorage).filter((k) => k.startsWith(`${CHEIE}-stricate-`)).sort().map((k) => localStorage.getItem(k)!),
    ];
  } catch {
    return [];
  }
}

/** Notițele neșterse, în ordinea din Biblie */
export function toate(): Notita[] {
  try {
    return citeste().lista.filter((n): n is Notita => eNotita(n) && !n.sters).sort(inOrdine);
  } catch {
    return [];
  }
}

export const peCapitol = (capitol: string): Notita[] => toate().filter((n) => n.capitol === capitol);

/** Trimisă și neschimbată de atunci */
export const eTrimisa = (n: Notita): boolean => !!n.trimis && Date.parse(n.trimis) >= Date.parse(n.modificat);

// Nu crypto.randomUUID: lipsește pe http
const idNou = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/** null dacă nu s-a putut salva */
export function adauga(date: Pick<Notita, 'capitol' | 'deLa' | 'panaLa' | 'text' | 'nota'>): Notita | null {
  const acum = new Date().toISOString();
  const nota = date.nota?.trim();
  const n: Notita = {
    id: idNou(), capitol: date.capitol, deLa: { ...date.deLa }, panaLa: { ...date.panaLa }, text: date.text,
    ...(nota ? { nota } : {}), creat: acum, modificat: acum,
  };
  return eNotita(n) && scrie((lista) => { lista.push(n); return true; }) ? n : null;
}

/**
 * O notiță goală lasă doar evidențierea. false dacă nu mai există sau nu s-a putut salva.
 * `dinainte` = textul de la care ai pornit. Dacă între timp l-a schimbat altă filă sau alt dispozitiv,
 * acela rămâne ca notiță separată („amandoua”); dacă tu doar l-ai golit, rămâne el („ramasa”).
 */
export function modifica(id: string, { nota }: { nota: string }, dinainte?: string): boolean | 'amandoua' | 'ramasa' {
  const noua = nota.trim();
  const veche = toate().find((n) => n.id === id);
  if (veche && (veche.nota ?? '') === noua) return true;
  const altaDecat = (n: Notita) => dinainte !== undefined && !!n.nota && n.nota !== dinainte.trim();
  if (veche && !noua && altaDecat(veche)) return 'ramasa';
  let amandoua = false;
  const scrisa = scrie((lista) => {
    const n = gaseste(lista, id);
    if (!n || n.sters) return false;
    if (altaDecat(n)) {
      const { trimis, ...alta } = n;
      const copie: Notita = { ...alta, id: idNou(), modificat: dupa(n) };
      if (eTrimisa(n)) copie.trimis = copie.modificat; // textul ei a plecat deja
      lista.push(copie);
      amandoua = true;
    }
    if (noua) n.nota = noua; else delete n.nota;
    n.modificat = dupa(n);
    return true;
  });
  return scrisa && amandoua ? 'amandoua' : scrisa;
}

export function sterge(id: string): boolean {
  return scrie((lista) => {
    const n = gaseste(lista, id);
    if (!n || n.sters) return false;
    atinge(n);
    n.sters = true;
    return true;
  });
}

/** Anulează ștergerea */
export function refa(id: string): boolean {
  if (toate().some((n) => n.id === id)) return true;
  return scrie((lista) => {
    const n = gaseste(lista, id);
    if (!n) return false;
    atinge(n);
    delete n.sters;
    return true;
  });
}

/**
 * `cand` = momentul în care a plecat textul (ISO). Ce s-a schimbat după el rămâne netrimis.
 */
export function marcheazaTrimise(ids: string[], cand: string): boolean {
  const care = new Set(ids);
  const moment = Date.parse(cand);
  if (Number.isNaN(moment)) return false;
  return scrie((lista) => {
    let scrise = 0;
    for (const n of lista) {
      if (!eNotita(n) || n.sters || !care.has(n.id) || Date.parse(n.modificat) > moment) continue;
      n.trimis = n.modificat = dupa(n, moment);
      scrise++;
    }
    return scrise > 0;
  });
}
