/**
 * Citirile rânduite de Biserică, așezate pe zile după data Paștilor. Doar referințele; textul e al Bibliei de pe site.
 * Regula, dedusă și verificată pe calendarul Patriarhiei din 2026, e scrisă în CLAUDE.md („Citirile zilei”).
 */
import { duminica, locul, rand, sambata, sarbatoarea, sfintiiParinti } from './randuiala';
import { DUMINICI, FIXE, PASCALE, PENTICOSTAR, POST, RAND, SAMBETE, parinti, type Randuiala } from './citirile-zilei-date';
import type { Carte } from './citirea-ui';

/** Cititorul vede doar anii verificați; algoritmul merge pentru orice an. Se mută după `npm run verifica:citiri`. */
const DE_LA = '2026-12-27';
const PANA_LA = '2027-12-31';

const VOSCRESNE = ['matei 28:16-20', 'marcu 16:1-8', 'marcu 16:9-20', 'luca 24:1-12', 'luca 24:12-35', 'luca 24:36-53', 'ioan 20:1-10', 'ioan 20:11-18', 'ioan 20:19-31', 'ioan 21:1-14', 'ioan 21:15-25'];
const CU_UTRENIA_LOR = ['01-06', '02-02', '08-06', '08-15', '09-08', '09-14', '11-21', '12-25']; // au Utrenia lor și duminica

const IN_LOCUL_DUMINICII = ['01-06', '08-06', '09-14', '12-25']; // praznicele Domnului; la celelalte, duminica rămâne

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

function randuieli(azi: string): { zi: Randuiala[]; post: boolean } {
  const { dePasti, ziua, saptamana, vames } = locul(azi);
  const esteDuminica = ziua === 7;
  const fix = FIXE[sarbatoarea(azi) ?? ''];
  const octoih = dePasti < -55 || dePasti > 49;
  const deRand: Randuiala[] = [];
  const speciale: Randuiala[] = [];

  if (esteDuminica && (dePasti < -7 || dePasti > 49) && !CU_UTRENIA_LOR.includes(azi.slice(5)))
    deRand.push({ u: VOSCRESNE[(saptamana - 1) % 11] });

  if (dePasti >= 0 && dePasti <= 49) deRand.push({ l: PENTICOSTAR[dePasti] });
  else if (POST[dePasti]) deRand.push({ c: POST[dePasti][0], v: POST[dePasti][1] });
  else if (octoih && esteDuminica) {
    const care = duminica(azi);
    // Vara și în Triod duminica e cea a săptămânii ei, fără nume
    if (care === saptamana || (typeof care === 'number' && care >= 33)) deRand.push({ l: RAND[care]?.[6] ?? DUMINICI[care]?.l });
    else speciale.push(DUMINICI[care]!);
    const sinod = sfintiiParinti(azi);
    if (sinod) speciale.push(parinti(sinod));
  } else if (octoih) {
    deRand.push({ l: RAND[rand(saptamana, vames)]?.[ziua - 1] });
    const s = ziua === 6 && sambata(azi);
    if (s) speciale.push(SAMBETE[s]);
  }

  const doarPraznicul = fix?.singur && (!esteDuminica || IN_LOCUL_DUMINICII.includes(azi.slice(5)));
  return {
    zi: [...(doarPraznicul ? deRand.filter((r) => r.c || r.v) : deRand), ...(PASCALE[dePasti] ?? []), ...(doarPraznicul ? [] : speciale), ...(fix ? [fix] : [])],
    post: !!POST[dePasti],
  };
}

const SLUJBE: [cheie: 'a' | 'u' | 'c' | 'v' | 'd', titlu: string][] = [
  ['a', 'La Vecernia din ajun'],
  ['u', 'Evanghelia la Utrenie'],
  ['c', 'La Ceasuri'],
];

/** Citirile de pe site: doar pentru zilele verificate */
export const citirileZilei = (azi: string): Citire[] => (azi < DE_LA || azi > PANA_LA ? [] : calculeazaCitirile(azi));

/** Algoritmul, pentru orice zi, și din anii neverificați */
export function calculeazaCitirile(azi: string): Citire[] {
  const { zi, post } = randuieli(azi);
  const iau = (titlu: string, text: (r: Randuiala) => string | undefined): Citire[] =>
    zi.flatMap((r) => desfa(text(r) ?? '').map((parti) => ({ titlu, parti, pentru: r.nume })));
  return [
    ...SLUJBE.flatMap(([cheie, titlu]) => iau(cheie === 'c' && post ? 'La Ceasul al șaselea' : titlu, (r) => r[cheie])),
    ...iau('Apostolul la Liturghie', (r) => r.l?.split('|')[0]),
    ...iau('Evanghelia la Liturghie', (r) => r.l?.split('|')[1]),
    ...iau('La Vecernie', (r) => r.v),
    ...iau('La Pavecernița Mare', (r) => r.p),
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
