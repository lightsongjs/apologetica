/** „ps 50”, „ioan 3 16”, „1 cor 13:4” → unde se deschide. Funcție pură. */
export interface Carte { slug: string; testament: string; chapters: number; fullName: string }
export interface Salt { nume: string; href: string }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
/** „I Corinteni” și „1 corinteni” devin la fel */
const cifre = (s: string) => s.replace(/^(iv|iii|ii|i)\s/, (_, r) => `${{ i: 1, ii: 2, iii: 3, iv: 4 }[r as 'i']} `).replace(/^(\d)\s*(?=[a-z])/, '$1 ');

/** Alte nume folosite în vorbire; restul se găsesc după începutul numelui. */
const ALTFEL: Record<string, string> = {
  ps: 'psalmi', psalm: 'psalmi', psalmul: 'psalmi', psalmii: 'psalmi',
  mt: 'matei', mc: 'marcu', lc: 'luca', in: 'ioan', fap: 'faptele-apostolilor', apoc: 'apocalipsa',
  geneza: 'facerea', gen: 'facerea', exod: 'iesirea', exodul: 'iesirea', numeri: 'numerii', estera: 'esterei',
  proverbe: 'pilde', proverbele: 'pilde', pildele: 'pilde', sirah: 'ecclesiasticul',
  'cantarea cantarilor': 'cantari', 'intelepciunea lui solomon': 'solomon', intelepciunea: 'solomon',
};

export function salturi(text: string, carti: Carte[]): Salt[] {
  const m = cifre(norm(text)).match(/^(\d? ?[a-z][a-z ]*?) ?(\d+)(?: ?[:, ] ?(\d+)(?: ?[-–] ?\d+)?)?$/);
  if (!m) return [];
  const [, nume, cap, verset] = m;
  const capitol = Number(cap);
  const nm = (c: Carte) => cifre(norm(c.fullName));
  const exacte = carti.filter((c) => c.slug === ALTFEL[nume] || nm(c) === nume);
  const gasite = exacte.length ? exacte : carti.filter((c) => nm(c).startsWith(nume));
  return gasite
    .filter((c) => capitol >= 1 && capitol <= c.chapters)
    .slice(0, 5)
    .map((c) => ({
      nume: (c.slug === 'psalmi' ? `Psalmul ${capitol}` : `${c.fullName} ${capitol}`) + (verset ? `:${verset}` : ''),
      href: `/biblia/${c.testament === 'VT' ? 'vechiul-testament' : 'noul-testament'}/${c.slug}/${capitol}${verset ? `#v${verset}` : ''}`,
    }));
}
