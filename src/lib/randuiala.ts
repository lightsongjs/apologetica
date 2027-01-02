/**
 * Algoritmul săptămânilor: ce rând de citiri are fiecare zi din timpul Octoihului (de la Rusalii la Triod), în orice an.
 * Sărbătorile sfinților sunt în citirile-zilei-date.ts. Verificare cu Patriarhia: `npm run verifica:citiri`.
 * De unde știm fiecare regulă și cât e de sigură: calendar-oficial/README.md.
 */
import { pasti } from './calendar';

const ZI = 86_400_000;
const utc = (azi: string) => Date.parse(`${azi}T00:00:00Z`);
const intre = (x: string, a: string, b: string) => x >= a && x <= b;
const plus = (azi: string, zile: number) => new Date(utc(azi) + zile * ZI).toISOString().slice(0, 10);

/** Unde se află ziua față de Paști și de Rusalii */
export function locul(azi: string) {
  const an = Number(azi.slice(0, 4));
  const fata = (a: number) => Math.round((utc(azi) - pasti(a).getTime()) / ZI);
  const dePasti = fata(an);
  const dupaRusalii = (dePasti > 49 ? dePasti : fata(an - 1)) - 49;
  const panaLaPasti = -(dePasti > 49 ? fata(an + 1) : dePasti);
  return {
    dePasti,
    ziua: new Date(utc(azi)).getUTCDay() || 7, // 1 = luni … 7 = duminică
    /** A câta săptămână după Rusalii; duminica o încheie */
    saptamana: Math.ceil(dupaRusalii / 7),
    /** Săptămâna pe care o încheie Duminica Vameșului, începutul Triodului */
    vames: Math.round((dupaRusalii + panaLaPasti - 70) / 7),
  };
}

/** Rândul de citiri (luni – sâmbătă) al săptămânii `s` după Rusalii, când Duminica Vameșului încheie săptămâna `vames`. */
export function rand(s: number, vames: number): number {
  // Spre Triod se numără înapoi de la Duminica Vameșului (33); săptămânile în plus repetă ultimele rânduri până la 31.
  // Când sunt multe în plus, a 32-a se citește întâi la locul ei (Ziarul Lumina, ianuarie 2021), apoi se face întoarcerea
  if (s <= 31 || (s === 32 && vames >= 37)) return s;
  return 33 - (vames - s);
}

/** Duminicile dintre Înălțarea Crucii și Nașterea Domnului: patru au loc după dată, celelalte umplu golurile în ordine. */
function toamna(azi: string): number {
  const LOC: [string, string, number][] = [['10-11', '10-17', 21], ['10-30', '11-05', 22], ['12-04', '12-10', 27], ['12-11', '12-17', 28]];
  const loc = (z: string) => LOC.find(([a, b]) => intre(z.slice(5), a, b))?.[2];
  const fix = loc(azi);
  if (fix) return fix;
  let goluri = 0;
  for (let z = plus(azi, -7); z.slice(5) > '09-21'; z = plus(z, -7)) if (!loc(z)) goluri++;
  return [18, 19, 20, 23, 24, 25, 26, 30, 31][goluri];
}

/** Duminicile dintre cea de după Botezul Domnului și Triod: după câte încap până la Duminica Vameșului. */
const IARNA: Record<number, number[]> = {
  1: [32],
  2: [29, 32],
  3: [29, 32, 17],
  4: [29, 31, 32, 17],
  5: [29, 31, 32, 16, 17],
  6: [29, 32, 14, 15, 16, 17],
};

function iarna(azi: string, panaLaVames: number): number {
  const aCata = Math.ceil((Number(azi.slice(8)) + (azi.slice(5, 7) === '02' ? 31 : 0) - 13) / 7); // după 13 ianuarie
  return IARNA[aCata - 1 + panaLaVames][aCata - 1];
}

export type Duminica = number | 'inainte-cruce' | 'dupa-cruce' | 'inainte-craciun' | 'dupa-craciun' | 'inainte-botez' | 'dupa-botez';

/** Ce duminică se citește la `azi` (o duminică din timpul Octoihului). Numărul e cel din calendar, „a N-a după Rusalii”. */
export function duminica(azi: string): Duminica {
  const { saptamana, vames } = locul(azi);
  const z = azi.slice(5);
  if (z <= '01-06') return 'inainte-botez';
  if (z <= '01-13') return 'dupa-botez';
  if (z < '05-01') return saptamana >= vames ? 33 + saptamana - vames : iarna(azi, vames - saptamana);
  if (z < '09-07') return saptamana;
  if (z <= '09-13') return 'inainte-cruce';
  if (z <= '09-14') return saptamana;
  if (z <= '09-21') return 'dupa-cruce';
  if (z <= '12-17') return toamna(azi);
  return z <= '12-24' ? 'inainte-craciun' : 'dupa-craciun';
}

/** Sâmbetele din jurul Crucii și al Botezului, care au citirile lor pe lângă cele de rând */
export function sambata(azi: string): 'inainte-cruce' | 'dupa-cruce' | 'inainte-botez' | 'dupa-botez' | undefined {
  const z = azi.slice(5);
  if (intre(z, '09-07', '09-13')) return 'inainte-cruce';
  if (intre(z, '09-15', '09-21')) return 'dupa-cruce';
  if (z >= '12-30' || z <= '01-05') return 'inainte-botez';
  if (intre(z, '01-07', '01-13')) return 'dupa-botez';
}

/** Cheia „lună-zi” a sărbătorii cu dată fixă ținute la `azi`. Sfântul Gheorghe căzut în Săptămâna Patimilor sau de Paști se ține a doua zi de Paști (2019, 2022); mai devreme în Post rămâne pe loc (2016, 2021, 2024). */
export function sarbatoarea(azi: string): string | undefined {
  const { dePasti } = locul(azi);
  const gheorghe = `${azi.slice(0, 4)}-04-23`;
  const undeCade = locul(gheorghe).dePasti;
  const mutat = undeCade >= -6 && undeCade <= 0;
  if (mutat && azi === gheorghe) return undefined;
  return mutat && dePasti === 1 ? '04-23' : azi.slice(5);
}

/** Duminica Sfinților Părinți: de la Sinodul al IV-lea (13–19 iulie) și al VII-lea (11–17 octombrie) */
export function sfintiiParinti(azi: string): 'al IV-lea' | 'al VII-lea' | undefined {
  const z = azi.slice(5);
  if (intre(z, '07-13', '07-19')) return 'al IV-lea';
  if (intre(z, '10-11', '10-17')) return 'al VII-lea';
}
