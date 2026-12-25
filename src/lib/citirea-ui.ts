/**
 * Ce au în comun ecranele provocării de citire: datele puse în pagină, datele calendaristice
 * și pluralele scrise românește, „Continuă”. Calculul ritmului și al țintelor stă în plan-citire.ts.
 */
import { calculeaza, START, type Calcul, type Intrare as IntrareJurnal } from './plan-citire';

/** Un rând pe carte: slug, nume, testament, cuvintele fiecărui capitol (la Psalmi, doar câți sunt). */
export type RandCarte = [slug: string, nume: string, testament: 'VT' | 'NT', cuvinte: number[] | number];
export interface Intrare { id: string; capitol: string; data: string }
export interface Loc { cheie: string; nume: string; href: string }

export function desfaDatele(randuri: RandCarte[]) {
  const cuvinte: Record<string, number> = {};
  const carti = randuri.map(([slug, nume, testament, c]) => {
    if (Array.isArray(c)) c.forEach((n, i) => { cuvinte[`${slug}/${i + 1}`] = n; });
    return { slug, nume, testament, capitole: Array.isArray(c) ? c.length : c, inTinta: Array.isArray(c) };
  });
  return { carti, cuvinte };
}
export type Carte = ReturnType<typeof desfaDatele>['carti'][number];

/** Datele puse în pagină de DateCitire.astro */
export const dateDinPagina = () =>
  desfaDatele(JSON.parse(document.getElementById('date-citire')!.textContent!));

/** 1 → „o zi”, 2 → „2 zile”, 20 → „20 de zile” */
export function cate(n: number, unu: string, multe: string): string {
  if (n === 1) return unu;
  return `${n}${n >= 20 && (n % 100 === 0 || n % 100 > 19) ? ' de' : ''} ${multe}`;
}
export const minute = (n: number) => cate(n, 'un minut', 'minute');

const laPranz = (data: string) => new Date(`${data}T12:00`);

/** „6 iunie”; anul apare doar când nu e cel de azi */
export function ziua(data: string, azi: string, saptamana = false): string {
  return laPranz(data).toLocaleDateString('ro', {
    weekday: saptamana ? 'long' : undefined,
    day: 'numeric',
    month: 'long',
    year: data.slice(0, 4) === azi.slice(0, 4) ? undefined : 'numeric',
  });
}

export function altaZi(data: string, peste: number): string {
  const d = laPranz(data);
  d.setDate(d.getDate() + peste);
  return d.toLocaleDateString('sv');
}

/** Rotunjit în jos: 100% înseamnă chiar tot. */
export const procente = (p: number) => (p > 0 && p < 1 ? 'sub 1%' : `${Math.floor(p)}%`);

/**
 * Socoteala pentru ecran, cu ritmul așa cum se arată: minute întregi, sau cel adevărat când e sub un minut.
 * Datele și țintele pornesc de la el, ca să nu contrazică ritmul scris lângă ele. `incercat`: minutele din cursor.
 */
export function socoteste(jurnal: IntrareJurnal[], cuvinte: Record<string, number>, azi: string, incercat?: number, inceput = START): Calcul {
  const rez = calculeaza(jurnal, cuvinte, azi, incercat, inceput);
  return rez.ritm && rez.ritm >= 1 ? calculeaza(jurnal, cuvinte, azi, Math.round(rez.ritm), inceput) : rez;
}

/** Ce cere o țintă, mereu în sus și fără legătură cu ritmul, și cât lipsește până acolo de la ritmul arătat. */
export function minuteTinta(t: { minutePeZi: number; atinsa: boolean }, ritm: number | null): { nevoie: string; inca: number | string } {
  // 1e-6: 10,0000001 din împărțire sunt tot 10 minute
  const subUnu = t.minutePeZi < 1 - 1e-6;
  const cere = Math.ceil(t.minutePeZi - 1e-6);
  return {
    nevoie: subUnu ? 'sub 1' : String(cere),
    inca: t.atinsa ? 0 : subUnu ? 'sub 1' : cere - Math.floor(ritm ?? 0),
  };
}

/** Cheamă `f` când citirile, începutul ales sau ziua s-au putut schimba fără ca pagina să știe: altă filă, alt dispozitiv, întoarcerea la ea, miezul nopții. */
export function laSchimbare(f: () => void) {
  window.addEventListener('storage', (e) => { if (e.key === null || ['jurnal', 'citite', 'inceput-citire'].includes(e.key)) f(); });
  window.addEventListener('inceput-schimbat', f);
  window.addEventListener('date-aduse', f); // sincronizarea, din fila asta
  window.addEventListener('pageshow', (e) => { if (e.persisted) f(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) f(); });
  // Nu un singur ceas până la miezul nopții: acela stă pe loc cât doarme laptopul
  const azi = () => new Date().toDateString();
  let zi = azi();
  setInterval(() => { if (azi() !== zi) { zi = azi(); f(); } }, 20_000);
}

const locul = (c: Carte, n: number): Loc => ({
  cheie: `${c.slug}/${n}`,
  nume: `${c.nume} ${n}`,
  href: `/biblia/${c.testament === 'VT' ? 'vechiul-testament' : 'noul-testament'}/${c.slug}/${n}`,
});

/**
 * Câte un loc de unde continui în fiecare Testament: capitolul la care ai ajuns ultima oară,
 * sau, dacă l-ai citit deja, primul necitit de după el. După începutul provocării contează doar
 * citirile de atunci încoace. Psalmii au legătura lor.
 */
export function deUndeContinui(carti: Carte[], jurnal: Intrare[], azi: string, ultimaCale?: string, inceput = START): Loc[] {
  const bune = jurnal.filter((i) => azi < inceput || i.data >= inceput);
  const citite = new Set(bune.map((i) => i.capitol));
  const ultima = ultimaCale?.split('/').slice(-2).join('/');
  return (['VT', 'NT'] as const).flatMap((t) => {
    const toate = carti
      .filter((c) => c.testament === t && c.inTinta)
      .flatMap((c) => Array.from({ length: c.capitole }, (_, i) => locul(c, i + 1)));
    const pozitii = new Map(toate.map((l, i) => [l.cheie, i]));
    let dela = pozitii.get(ultima ?? '');
    if (dela === undefined) {
      const aleLui = bune.filter((i) => pozitii.has(i.capitol));
      if (!aleLui.length) return [];
      dela = pozitii.get(aleLui.reduce((a, b) => (b.data >= a.data ? b : a)).capitol)!;
    }
    const urmator = [...toate.slice(dela), ...toate.slice(0, dela)].find((l) => !citite.has(l.cheie));
    return urmator ? [urmator] : [];
  });
}
