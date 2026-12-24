/**
 * Ce au în comun ecranele provocării de citire: datele puse în pagină, datele calendaristice
 * și pluralele scrise românește, „Continuă”. Calculul ritmului și al țintelor stă în plan-citire.ts.
 */
import { START } from './plan-citire';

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

/** Ritmul rotunjit; un ritm foarte mic nu se arată ca 0 */
export const ritmAratat = (ritm: number | null) => (ritm ? Math.max(1, Math.round(ritm)) : 0);

/**
 * Minutele unei ținte, rotunjite după ritmul arătat: o țintă atinsă nu cere niciodată mai mult
 * decât ritmul, iar una neatinsă cere mereu cu cel puțin un minut mai mult.
 */
export function minuteTinta(t: { minutePeZi: number; atinsa: boolean }, ritm: number | null) {
  const r = ritmAratat(ritm);
  const nevoie = t.atinsa ? Math.min(r, Math.max(1, Math.round(t.minutePeZi))) : Math.max(r + 1, Math.ceil(t.minutePeZi));
  return { nevoie, inca: Math.max(0, nevoie - r) };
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
export function deUndeContinui(carti: Carte[], jurnal: Intrare[], azi: string, ultimaCale?: string): Loc[] {
  const bune = jurnal.filter((i) => azi < START || i.data >= START);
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
