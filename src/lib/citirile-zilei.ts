/**
 * Citirile rânduite de Biserică, așezate pe zile după data Paștilor. Doar referințele; textul e al Bibliei de pe site.
 * Regula, dedusă și verificată pe calendarul Patriarhiei din 2026, e scrisă în CLAUDE.md („Citirile zilei”).
 */
import { pasti } from './calendar';
import { FIXE, PASCALE, PENTICOSTAR, POST, RAND, ZILE, type Randuiala } from './citirile-zilei-date';
import type { Carte } from './citirea-ui';

/** Duminicile de toamnă și zilele din jurul praznicelor sunt scrise doar până aici. Dincolo nu se arată nimic: nu se ghicește. */
const DE_LA = '2026-12-27';
const PANA_LA = '2027-12-31';

const ZI = 86_400_000;
const VOSCRESNE = ['matei 28:16-20', 'marcu 16:1-8', 'marcu 16:9-20', 'luca 24:1-12', 'luca 24:12-35', 'luca 24:36-53', 'ioan 20:1-10', 'ioan 20:11-18', 'ioan 20:19-31', 'ioan 21:1-14', 'ioan 21:15-25'];
const MAICA_SI_DOMNUL = ['01-06', '02-02', '08-06', '08-15', '09-08', '09-14', '11-21', '12-25']; // au Utrenia lor și duminica

export interface Citire {
  titlu: string;
  /** Capitolele pericopei, cu versetele din fiecare: [['marcu/9', '42-50'], ['marcu/10', '1']] */
  parti: [capitol: string, versete: string][];
  /** Sfântul sau ziua, când nu e citirea de rând */
  pentru?: string;
}

/** 'matei 9:36-38 10:1-8; luca 1:5' → câte un șir de capitole pe pericopă */
function desfa(text: string): Citire['parti'][] {
  return text.split(';').map((p) => p.trim()).filter(Boolean).map((pericopa) => {
    let carte = '';
    const parti: Citire['parti'] = [];
    for (const bucata of pericopa.split(' ')) {
      const [capitol, versete] = bucata.split(':');
      if (versete) parti.push([`${carte}/${capitol}`, versete]);
      else carte = bucata;
    }
    return parti;
  });
}

/** Rândul din RAND pentru săptămâna `s` după Rusalii, când Duminica Vameșului încheie săptămâna `vames`. */
export function rand(s: number, vames: number): number {
  // Spre Triod se numără înapoi de la Duminica Vameșului (33); săptămânile în plus repetă ultimele rânduri până la 31
  // Când sunt multe în plus, a 32-a se citește întâi la locul ei (Ziarul Lumina, ianuarie 2021), apoi se face întoarcerea
  if (s <= 31 || (s === 32 && vames >= 37)) return s;
  return 33 - (vames - s);
}

function randuieli(azi: string): { zi: Randuiala[]; post: boolean } {
  const [an, luna, zi] = azi.split('-').map(Number);
  const acum = Date.UTC(an, luna - 1, zi);
  const zile = (de: Date) => Math.round((acum - de.getTime()) / ZI);
  const saptamana = new Date(acum).getUTCDay() || 7; // 1 = luni … 7 = duminică
  const duminica = saptamana === 7;
  const dePasti = zile(pasti(an));

  const fix = FIXE[azi.slice(5)];
  const speciale = ZILE[azi] ?? [];
  const pascale = PASCALE[dePasti] ?? [];
  const deRand: Randuiala[] = [];

  // Săptămânile după Rusalii, de la ultimele Rusalii trecute
  const rusalii = dePasti > 49 ? dePasti - 49 : zile(pasti(an - 1)) - 49;
  const s = Math.ceil(rusalii / 7);
  if (duminica && (dePasti < -7 || dePasti > 49) && !MAICA_SI_DOMNUL.includes(azi.slice(5)))
    deRand.push({ u: VOSCRESNE[(s - 1) % 11] });

  if (dePasti >= 0 && dePasti <= 49) deRand.push({ l: PENTICOSTAR[dePasti] });
  else if (POST[dePasti]) deRand.push({ c: POST[dePasti][0], v: POST[dePasti][1] });
  else if (dePasti < -55 || dePasti > 49) {
    const urmatoarele = pasti(dePasti > 49 ? an + 1 : an);
    const vames = Math.round((rusalii - zile(urmatoarele) - 70) / 7);
    const l = RAND[rand(s, vames)]?.[saptamana - 1];
    if (l && !(duminica && speciale.length)) deRand.push({ l });
  }

  const ramane = fix?.singur && !duminica ? deRand.filter((r) => r.c || r.v) : deRand;
  const alte = fix?.singur && !duminica ? [] : speciale;
  return { zi: [...ramane, ...pascale, ...alte, ...(fix ? [fix] : [])], post: !!POST[dePasti] };
}

const SLUJBE: [cheie: 'a' | 'u' | 'c' | 'v' | 'd', titlu: string][] = [
  ['a', 'La Vecernia din ajun'],
  ['u', 'Evanghelia la Utrenie'],
  ['c', 'La Ceasuri'],
];

export function citirileZilei(azi: string): Citire[] {
  if (azi < DE_LA || azi > PANA_LA) return [];
  const { zi, post } = randuieli(azi);
  const iau = (titlu: string, text: (r: Randuiala) => string | undefined): Citire[] =>
    zi.flatMap((r) => desfa(text(r) ?? '').map((parti) => ({ titlu, parti, pentru: r.nume })));
  return [
    ...SLUJBE.flatMap(([cheie, titlu]) => iau(cheie === 'c' && post ? 'La Ceasul al șaselea' : titlu, (r) => r[cheie])),
    ...iau('Apostolul la Liturghie', (r) => r.l?.split('|')[0]),
    ...iau('Evanghelia la Liturghie', (r) => r.l?.split('|')[1]),
    ...iau('La Vecernie', (r) => r.v),
    ...iau('Cele 12 Evanghelii, la Denie', (r) => r.d),
  ];
}

export interface RandCitire { titlu: string; nume: string; versete: string; pentru?: string; href: string; citit?: string }

/** Câte un rând pe capitol, că se citește capitolul întreg. `citite`: ultima dată a fiecărui capitol. */
export function randurileZilei(azi: string, carti: Carte[], citite: Record<string, string>): RandCitire[] {
  return citirileZilei(azi).flatMap(({ titlu, parti, pentru }) => parti.map(([cheie, versete]) => {
    const [slug, n] = cheie.split('/');
    const carte = carti.find((c) => c.slug === slug)!;
    return {
      titlu,
      nume: `${carte.nume} ${n}`,
      versete: `${/^\d+$/.test(versete) ? 'versetul' : 'versetele'} ${versete.replaceAll(',', ', ')}`,
      pentru,
      href: `/biblia/${carte.testament === 'VT' ? 'vechiul-testament' : 'noul-testament'}/${cheie}`,
      citit: citite[cheie],
    };
  }));
}
