/**
 * Citirile rânduite de Biserică pe zile. Sursa: calendar.patriarhia.ro (cum se iau pentru alt an: CLAUDE.md).
 * Doar referințele; textul e al Bibliei de pe site. O zi care lipsește nu se arată deloc: nu se ghicește.
 */
import type { Carte } from './citirea-ui';

export interface Citire {
  slujba: 'Utrenie' | 'Liturghie';
  fel: 'Apostolul' | 'Evanghelia';
  /** Capitolele pericopei, cu versetele din fiecare: [['marcu/9', '42-50'], ['marcu/10', '1']] */
  parti: [capitol: string, versete: string][];
  /** Doar când ziua are două rânduri de citiri */
  pentru?: string;
}

const ap = (parti: Citire['parti'], pentru?: string): Citire => ({ slujba: 'Liturghie', fel: 'Apostolul', parti, pentru });
const ev = (parti: Citire['parti'], pentru?: string): Citire => ({ slujba: 'Liturghie', fel: 'Evanghelia', parti, pentru });

export const CITIRILE_ZILEI: Record<string, Citire[]> = {
  '2026-12-27': [
    { slujba: 'Utrenie', fel: 'Evanghelia', parti: [['ioan/20', '11-18']] }, // voscreasna 8
    ap([['galateni/1', '11-19']], 'Duminica după Nașterea Domnului'),
    ap([['faptele-apostolilor/6', '8-15'], ['faptele-apostolilor/7', '1-5, 47-60']], 'Sfântul Ștefan'),
    ev([['matei/2', '13-23']], 'Duminica după Nașterea Domnului'),
    ev([['matei/21', '33-44']], 'Sfântul Ștefan'),
  ],
  '2026-12-28': [ap([['evrei/11', '17-31']]), ev([['marcu/9', '42-50'], ['marcu/10', '1']])],
  '2026-12-29': [ap([['evrei/12', '25-29']]), ev([['marcu/10', '2-12']])],
  '2026-12-30': [ap([['iacov/1', '1-18']]), ev([['marcu/10', '11-16']])],
  '2026-12-31': [ap([['iacov/1', '19-27']]), ev([['marcu/10', '17-27']])],
};

export interface RandCitire { titlu: string; nume: string; versete: string; pentru?: string; href: string; citit?: string }

/** Câte un rând pe capitol, că se citește capitolul întreg. `citite`: ultima dată a fiecărui capitol. */
export function randurileZilei(azi: string, carti: Carte[], citite: Record<string, string>): RandCitire[] {
  return (CITIRILE_ZILEI[azi] ?? []).flatMap(({ slujba, fel, parti, pentru }) => parti.map(([cheie, versete]) => {
    const [slug, n] = cheie.split('/');
    const carte = carti.find((c) => c.slug === slug)!;
    return {
      titlu: `${fel} la ${slujba}`,
      nume: `${carte.nume} ${n}`,
      versete: `${/^\d+$/.test(versete) ? 'versetul' : 'versetele'} ${versete}`,
      pentru,
      href: `/biblia/${carte.testament === 'VT' ? 'vechiul-testament' : 'noul-testament'}/${cheie}`,
      citit: citite[cheie],
    };
  }));
}
