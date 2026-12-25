/**
 * Ciornele: ce ai scris într-o notiță și n-ai salvat. Stau în localStorage["notite-ciorne"], doar pe
 * acest dispozitiv, și le folosesc la fel caseta din capitol și pagina Notițelor.
 * Fiecare ciornă știe de la ce text a pornit (`dinainte`): dacă notița s-a schimbat de atunci, ciorna
 * nu se mai pune singură în locul ei.
 */
import { ePozitie, type Notita } from './notite';

/** Pasajul la care scrii; `id` doar dacă e deja evidențiat */
export type Baza = Pick<Notita, 'capitol' | 'deLa' | 'panaLa' | 'text'> & { id?: string };
export interface Ciorna extends Baza { nota: string; dinainte?: string; ref: string; la: number }
export type CiornaCuCheie = Ciorna & { cheie: string };

const CHEIE = 'notite-ciorne';

const eCiorna = (c: any): c is Ciorna =>
  typeof c?.nota === 'string' && typeof c.text === 'string' && /^[^/]+\/\d+$/.test(c.capitol)
  && ePozitie(c.deLa) && ePozitie(c.panaLa) && Number.isFinite(c.la);

/** Aruncă dacă memoria e blocată */
function citeste(): { date: Record<string, unknown>; stricat: string | null } {
  const brut = localStorage.getItem(CHEIE);
  if (brut === null) return { date: {}, stricat: null };
  try {
    const date = JSON.parse(brut);
    if (date && typeof date === 'object' && !Array.isArray(date)) return { date, stricat: null };
  } catch { /* JSON stricat */ }
  return { date: {}, stricat: brut };
}

function pune(cheie: string, c: Ciorna | null): boolean {
  try {
    const { date, stricat } = citeste();
    if (!c && !(cheie in date)) return true;
    if (c) date[cheie] = c; else delete date[cheie];
    if (stricat !== null) localStorage.setItem(`notite-stricate-ciorne-${Date.now()}`, stricat);
    if (Object.keys(date).length) localStorage.setItem(CHEIE, JSON.stringify(date));
    else localStorage.removeItem(CHEIE);
    return true;
  } catch { return false; } // memorie plină sau blocată: ce era scris a rămas
}

/** Cele mai noi primele */
export function ciornele(): CiornaCuCheie[] {
  try {
    return Object.entries(citeste().date)
      .flatMap(([cheie, c]) => (eCiorna(c) ? [{ ...c, cheie }] : []))
      .sort((a, b) => b.la - a.la);
  } catch { return []; }
}

const acelasiLoc = (a: Baza, b: Baza) => a.capitol === b.capitol
  && a.deLa.v === b.deLa.v && a.deLa.o === b.deLa.o && a.panaLa.v === b.panaLa.v && a.panaLa.o === b.panaLa.o;

/** Ciornele unui pasaj: ale evidențierii lui, sau de pe același loc, dacă nu țin de altă evidențiere. */
export const ciornePentru = (p: Baza, note: Notita[]): CiornaCuCheie[] => ciornele().filter((c) =>
  (!!p.id && c.id === p.id) || (acelasiLoc(c, p) && !note.some((n) => n.id === c.id)));

/** Notița salvată e tot cea de la care a pornit ciorna */
export const ePeZi = (c: Pick<Ciorna, 'dinainte'>, nota = ''): boolean => (c.dinainte ?? '') === nota;

/**
 * Cât scrii la o notiță. Două file nu scriu în aceeași ciornă: dacă a ta a fost schimbată sau
 * salvată în altă parte, continui într-una nouă, iar la sfârșit se șterge doar ce ai scris tu.
 */
export function incepe(baza: Baza, ref: string, dinainte: string, reluata?: { cheie?: string; nota: string }) {
  const noua = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let cheie = reluata?.cheie ?? noua();
  let scrisa = reluata?.nota;
  const peDisc = () => ciornele().find((c) => c.cheie === cheie);
  const ciorna = (nota: string): CiornaCuCheie => ({
    ...(baza.id ? { id: baza.id } : {}), capitol: baza.capitol, deLa: baza.deLa, panaLa: baza.panaLa, text: baza.text,
    nota, dinainte, ref, la: Date.now(), cheie,
  });
  return {
    dinainte,
    ciorna,
    get cheie() { return cheie; },
    /** false dacă nu încape: textul e doar pe ecran */
    scrie(nota: string): boolean {
      const acolo = peDisc();
      if (acolo && acolo.nota !== scrisa) cheie = noua();
      else if (acolo?.nota === nota) return true;
      const { cheie: _, ...c } = ciorna(nota);
      if (!pune(cheie, c)) return false;
      scrisa = nota;
      return true;
    },
    /** Salvată sau lăsată: ciorna nu mai e de trebuință */
    gata() { if (peDisc()?.nota === scrisa) pune(cheie, null); },
  };
}
export type Scriere = ReturnType<typeof incepe>;
