/**
 * Calendarul zilei (calendarul îndreptat, folosit de Biserica Ortodoxă Română).
 * Doar praznicele mari, cu Evanghelia lor de la Liturghie; restul zilelor primesc
 * citirea pe rând a Evangheliilor (vezi citire.ts). Funcții pure: merg și în browser.
 */

export interface Praznic {
  nume: string;
  /** Capitolul de citit și versetul afișat pe prima pagină */
  carte: string;
  capitol: number;
  verset: number;
}

/** Cheia: "luna-zi" */
export const PRAZNICE_FIXE: Record<string, Praznic> = {
  '1-1': { nume: 'Tăierea împrejur cea după Trup a Domnului', carte: 'luca', capitol: 2, verset: 21 },
  '1-6': { nume: 'Botezul Domnului', carte: 'matei', capitol: 3, verset: 17 },
  '2-2': { nume: 'Întâmpinarea Domnului', carte: 'luca', capitol: 2, verset: 30 },
  '3-25': { nume: 'Buna Vestire', carte: 'luca', capitol: 1, verset: 38 },
  '6-24': { nume: 'Nașterea Sfântului Ioan Botezătorul', carte: 'luca', capitol: 1, verset: 76 },
  '8-6': { nume: 'Schimbarea la Față a Domnului', carte: 'matei', capitol: 17, verset: 2 },
  '8-15': { nume: 'Adormirea Maicii Domnului', carte: 'luca', capitol: 10, verset: 42 },
  '9-8': { nume: 'Nașterea Maicii Domnului', carte: 'luca', capitol: 10, verset: 42 },
  '9-14': { nume: 'Înălțarea Sfintei Cruci', carte: 'ioan', capitol: 19, verset: 30 },
  '11-21': { nume: 'Intrarea Maicii Domnului în biserică', carte: 'luca', capitol: 10, verset: 42 },
  '12-24': { nume: 'Ajunul Nașterii Domnului', carte: 'luca', capitol: 2, verset: 11 },
  '12-25': { nume: 'Nașterea Domnului', carte: 'matei', capitol: 2, verset: 10 },
};

/** Zile față de Paști */
export const PRAZNICE_PASCALE: Record<number, Praznic> = {
  [-7]: { nume: 'Intrarea Domnului în Ierusalim', carte: 'ioan', capitol: 12, verset: 13 },
  [-2]: { nume: 'Vinerea Mare', carte: 'luca', capitol: 23, verset: 43 },
  [0]: { nume: 'Învierea Domnului', carte: 'ioan', capitol: 1, verset: 5 },
  [7]: { nume: 'Duminica Sfântului Apostol Toma', carte: 'ioan', capitol: 20, verset: 29 },
  [39]: { nume: 'Înălțarea Domnului', carte: 'luca', capitol: 24, verset: 51 },
  [49]: { nume: 'Pogorârea Sfântului Duh', carte: 'ioan', capitol: 7, verset: 37 },
};

const ZI = 86_400_000;

/** Paștile ortodoxe: calculul iulian (Meeus) + 13 zile. Valabil 1900–2099. */
export function pasti(an: number): Date {
  const a = an % 4;
  const b = an % 7;
  const c = an % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const luna = Math.floor((d + e + 114) / 31);
  const zi = ((d + e + 114) % 31) + 1;
  return new Date(Date.UTC(an, luna - 1, zi + 13));
}

/** Data locală, așezată la miezul nopții UTC, ca diferențele să fie zile întregi. */
export function ziUTC(data: Date): Date {
  return new Date(Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()));
}

export function praznicul(zi: Date): Praznic | null {
  // Paștile și praznicele legate de ele au întâietate când cad peste unul fix
  const dePasti = Math.round((zi.getTime() - pasti(zi.getUTCFullYear()).getTime()) / ZI);
  return (
    PRAZNICE_PASCALE[dePasti] ||
    PRAZNICE_FIXE[`${zi.getUTCMonth() + 1}-${zi.getUTCDate()}`] ||
    null
  );
}

/** Următorul praznic din cel mult `orizont` zile. */
export function praznicUrmator(zi: Date, orizont = 14): { nume: string; peste: number } | null {
  for (let i = 1; i <= orizont; i++) {
    const p = praznicul(new Date(zi.getTime() + i * ZI));
    if (p) return { nume: p.nume, peste: i };
  }
  return null;
}

/** 0 pentru 1 ianuarie */
export function ziuaDinAn(zi: Date): number {
  return Math.round((zi.getTime() - Date.UTC(zi.getUTCFullYear(), 0, 1)) / ZI);
}
