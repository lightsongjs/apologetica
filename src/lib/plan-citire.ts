/**
 * Provocarea: toată Biblia, fără Psalmi, cu patru ținte deodată, socotite de la ziua în care începe.
 * Doar calcule. Datele sunt text 'YYYY-MM-DD', socotite în UTC, ca fusul și ora de vară să nu mute o zi.
 */
/** Începutul, cât timp cititorul n-a ales altul (vezi inceput.ts). */
export const START = '2027-01-01';
export const CUVINTE_PE_MINUT = 200;
export const TINTE = [
  { id: '3l', nume: '3 luni', luni: 3 },
  { id: '4l', nume: '4 luni', luni: 4 },
  { id: '6l', nume: '6 luni', luni: 6 },
  { id: '1a', nume: '1 an', luni: 12 },
];
/** Ritmul e media ultimelor atâtea zile. */
const FEREASTRA = 14;

export interface Intrare {
  id: string;
  /** 'ioan/1' */
  capitol: string;
  /** 'YYYY-MM-DD', ziua locală */
  data: string;
  sters?: true;
}

export interface TintaCalculata {
  id: string;
  nume: string;
  data: string;
  /** Cât trebuie citit pe zi ca să fie atinsă; nerotunjit, 0 dacă a trecut sau s-a terminat. */
  minutePeZi: number;
  capitolePeZi: number;
  atinsa: boolean;
  trecuta: boolean;
  /** E ziua țintei și a citit deja azi: `minutePeZi` e tot ce a mai rămas, de citit chiar azi. */
  doarAzi: boolean;
}

export interface Calcul {
  inceput: boolean;
  zilePanaLaStart: number;
  capitoleCitite: number;
  capitoleTotal: number;
  cuvinteCitite: number;
  cuvinteTotal: number;
  /** După cuvinte, 0-100, nerotunjit. */
  procent: number;
  /** Minute pe zi, nerotunjit; null cât nu e nicio zi de socotit. */
  ritm: number | null;
  /** Câte zile intră în medie: cel mult 14, mai puține în primele două săptămâni. */
  zileRitm: number;
  /** Când termină în ritmul acesta; dacă a terminat deja, ziua în care a terminat. */
  dataFinal: string | null;
  tinte: TintaCalculata[];
  tintaUrmata: string | null;
  minuteInPlus: number;
  terminat: boolean;
  /** Ultimele 14 zile, ultima e azi; doar capitolele care se numără. */
  zile: { data: string; minute: number; capitole: string[] }[];
}

const ZI = 86_400_000;
const nr = (data: string) => Date.parse(`${data}T00:00:00Z`) / ZI;
const text = (n: number) => new Date(n * ZI).toISOString().slice(0, 10);
const ULTIMA_ZI = nr('9999-12-31');
/** Cât se iartă la rotunjit în sus: 365,0000001 zile sunt 365. */
const EPS = 1e-6;

/** Ultima zi din cele `luni` luni începute la `start`: 1 ianuarie → 31 martie, 25 decembrie → 24 martie. */
export function dataTinta(start: string, luni: number): string {
  const [an, luna, zi] = start.split('-').map(Number);
  // Unde ziua dinainte nu există (30 februarie), sfârșitul lunii
  const ultima = new Date(Date.UTC(an, luna + luni, 0)).getUTCDate();
  return text(Date.UTC(an, luna - 1 + luni, Math.min(zi - 1, ultima)) / ZI);
}

export function calculeaza(
  jurnal: Intrare[],
  cuvinte: Record<string, number>,
  azi: string,
  ritmFortat?: number,
  inceput = START,
): Calcul {
  // Fiecare capitol o singură dată, în prima zi în care a fost citit de la început încoace
  const prima = new Map<string, string>();
  for (const { capitol, data, sters } of jurnal) {
    if (sters || data < inceput || data > azi || !Object.hasOwn(cuvinte, capitol)) continue;
    const stiuta = prima.get(capitol);
    if (!stiuta || data < stiuta) prima.set(capitol, data);
  }
  const peZi = new Map<string, { cuvinte: number; capitole: string[] }>();
  let cuvinteCitite = 0;
  for (const [capitol, data] of prima) {
    const zi = peZi.get(data) ?? { cuvinte: 0, capitole: [] };
    zi.cuvinte += cuvinte[capitol];
    zi.capitole.push(capitol);
    peZi.set(data, zi);
    cuvinteCitite += cuvinte[capitol];
  }

  const capitoleTotal = Object.keys(cuvinte).length;
  const cuvinteTotal = Object.values(cuvinte).reduce((s, n) => s + n, 0);
  const capitoleRamase = capitoleTotal - prima.size;
  const cuvinteRamase = cuvinteTotal - cuvinteCitite;
  const terminat = capitoleTotal > 0 && capitoleRamase === 0;

  const start = nr(inceput);
  const acum = nr(azi);
  const cititAzi = peZi.has(azi);

  // Ritmul: dacă azi n-a citit încă, fereastra se încheie ieri
  const capat = cititAzi ? acum : acum - 1;
  const zileRitm = Math.max(0, Math.min(FEREASTRA, capat - start + 1));
  let ritm: number | null = null;
  if (zileRitm > 0) {
    let suma = 0;
    for (let n = capat - zileRitm + 1; n <= capat; n++) suma += peZi.get(text(n))?.cuvinte ?? 0;
    ritm = suma / zileRitm / CUVINTE_PE_MINUT;
  }
  ritm = ritmFortat ?? ritm;

  // Înainte de început, totul se socotește ca din prima zi
  const deLa = Math.max(acum, start);
  // Prima zi în care mai poate citi: azi, dacă n-a citit încă
  const primaZi = cititAzi ? deLa + 1 : deLa;
  let dataFinal: string | null = null;
  if (terminat) {
    dataFinal = [...peZi.keys()].reduce((a, b) => (a > b ? a : b));
  } else if (ritm && ritm > 0) {
    const zile = Math.max(1, Math.ceil(cuvinteRamase / (ritm * CUVINTE_PE_MINUT) - EPS));
    const n = primaZi + zile - 1;
    if (n <= ULTIMA_ZI) dataFinal = text(n);
  }

  const tinte = TINTE.map(({ id, nume, luni }): TintaCalculata => {
    const t = { id, nume, data: dataTinta(inceput, luni) };
    const trecuta = azi > t.data;
    // Același lucru cu „minutele cerute <= ritm”, dar nu poate contrazice data arătată
    const atinsa = dataFinal !== null && dataFinal <= t.data;
    if (terminat || trecuta) return { ...t, minutePeZi: 0, capitolePeZi: 0, atinsa, trecuta, doarAzi: false };
    // Chiar în ziua țintei, după ce a citit ceva, restul tot azi ar trebui citit: cel puțin o zi
    const zile = Math.max(1, nr(t.data) - primaZi + 1);
    return { ...t, minutePeZi: cuvinteRamase / zile / CUVINTE_PE_MINUT, capitolePeZi: capitoleRamase / zile, atinsa, trecuta, doarAzi: primaZi > nr(t.data) };
  });

  let tintaUrmata: string | null = null;
  let minuteInPlus = 0;
  if (!terminat) {
    const ultima = tinte[tinte.length - 1];
    const urmata = tinte.find((t) => !t.trecuta && t.atinsa);
    if (urmata) tintaUrmata = urmata.id;
    else if (!ultima.trecuta) {
      tintaUrmata = ultima.id;
      minuteInPlus = Math.max(1, Math.ceil(ultima.minutePeZi - (ritm ?? 0) - EPS));
    }
  }

  return {
    inceput: azi >= inceput,
    zilePanaLaStart: Math.max(0, start - acum),
    capitoleCitite: prima.size,
    capitoleTotal,
    cuvinteCitite,
    cuvinteTotal,
    procent: cuvinteTotal ? (cuvinteCitite / cuvinteTotal) * 100 : 0,
    ritm,
    zileRitm,
    dataFinal,
    tinte,
    tintaUrmata,
    minuteInPlus,
    terminat,
    zile: Array.from({ length: FEREASTRA }, (_, i) => {
      const data = text(acum - FEREASTRA + 1 + i);
      const zi = peZi.get(data);
      return { data, minute: (zi?.cuvinte ?? 0) / CUVINTE_PE_MINUT, capitole: zi?.capitole ?? [] };
    }),
  };
}
