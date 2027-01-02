/**
 * Compară „Citirile zilei” cu calendarul oficial al Patriarhiei și arată sfinții și citirile apărute.
 *   npm run verifica:citiri                 descarcă anul publicat acum și îl salvează în calendar-oficial/<an>.json
 *   npm run verifica:citiri -- 2026         compară din nou anul salvat, fără internet
 * Se păstrează doar numele zilei și referințele, nu și viețile sfinților.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { calculeazaCitirile } from '../src/lib/citirile-zilei';
import { FIXE } from '../src/lib/citirile-zilei-date';

type Zi = { nume: string; ap: string; ev: string };
type An = Record<string, Zi>;
const DOSAR = 'calendar-oficial';
const fisier = (an: string) => `${DOSAR}/${an}.json`;
const text = (x: string) => x.replace(/<[^>]+>/g, ' ').replace(/&#8211;|&ndash;/g, '-').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Doar referința din față („Ap. Evrei 6, 13-20”), fără textul pericopei */
const referinta = (x: string) => x.match(/^(?:\s*;?\s*(?:(?:Ap|Ev)\.\s*)?(?:(?:I{1,3}|[123])\s+)?\p{L}+\s+\d[\d\s,;–-]*(?:\([^)]*\)\s*)?)+/u)?.[0].replace(/[\s;]+$/, '').trim() ?? '';

async function descarca(): Promise<string> {
  const pagina = await (await fetch('https://calendar.patriarhia.ro/', { signal: AbortSignal.timeout(60_000) })).text();
  const ani: Record<string, An> = {};
  const camp = (bloc: string, nume: string) => {
    const m = bloc.match(new RegExp(`"${nume}":("(?:[^"\\\\]|\\\\.)*")`));
    return m ? text(JSON.parse(m[1])) : '';
  };
  for (const bloc of pagina.split(/(?=\{"id":\d+,"data_zilei":)/).slice(1)) {
    const d = bloc.match(/"data_zilei":"(\d{4})(\d\d)(\d\d)"/);
    if (d) (ani[d[1]] ??= {})[`${d[1]}-${d[2]}-${d[3]}`] = { nume: camp(bloc, 'titlu_acf'), ap: referinta(camp(bloc, 'apostolul_zilei_acf')), ev: referinta(camp(bloc, 'evanghelia_zilei_acf')) };
  }
  const gasiti = Object.entries(ani).filter(([, zile]) => Object.keys(zile).length > 300);
  if (!gasiti.length) throw new Error('Pagina Patriarhiei nu mai are forma știută: nu am găsit un an întreg.');
  for (const [an, zile] of gasiti) writeFileSync(fisier(an), JSON.stringify(zile, null, 1) + '\n');
  console.log('Publicat de Patriarhie:', gasiti.map(([an, z]) => `${an} (${Object.keys(z).length} de zile)`).join(', '));
  return gasiti.map(([an]) => an).sort().at(-1)!;
}

const simplu = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** „Ap. I Corinteni 8, 8-13; 9, 1-2” → ['corinteni 8:8-13', 'corinteni 9:1-2'] (fără numărul cărții: îl scriu în multe feluri) */
function oficiale(x: string): string[] {
  const r: string[] = [];
  let carte = '';
  for (const m of simplu(x).matchAll(/([a-z]{3,})\s+(?=\d)|(\d+)\s*,\s*((?:\d+(?:\s*-\s*\d+)?)(?:\s*[,;]\s*\d+\s*-\s*\d+(?!\s*,))*)/g))
    if (m[1]) carte = m[1];
    else r.push(`${carte} ${m[2]}:${m[3].replace(/\s/g, '').replaceAll(';', ',')}`);
  return r;
}
const aleNoastre = (azi: string, titlu: string) =>
  calculeazaCitirile(azi).filter((c) => c.titlu.startsWith(titlu)).flatMap((c) => c.parti.map(([k, v]) => {
    const [carte, capitol] = k.split('/');
    return `${carte.replace(/^\d-/, '').replace('faptele-apostolilor', 'fapte')} ${capitol}:${v}`;
  }));

function compara(an: string) {
  const zile: An = JSON.parse(readFileSync(fisier(an), 'utf8'));
  let bune = 0;
  const versete: string[] = [];
  const altele: string[] = [];
  for (const [azi, { nume, ap, ev }] of Object.entries(zile).sort()) {
    for (const [fel, scris, titlu] of [['Ap.', ap, 'Apostolul'], ['Ev.', ev, 'Evanghelia la L']]) {
      const lor = oficiale(scris);
      if (!lor.length) continue;
      const noi = aleNoastre(azi, titlu);
      const capitol = (r: string) => r.split(':')[0];
      if (lor.every((r) => noi.includes(r))) bune++;
      else if (lor.some((r) => noi.map(capitol).includes(capitol(r)))) versete.push(`${azi} ${scris} | noi: ${noi.join('; ')}`);
      else altele.push(`${azi} ${scris} | noi: ${noi.join('; ') || '—'} | ${nume.slice(0, 70)}`);
    }
  }
  console.log(`\n${an}: ${bune} citiri la fel, ${versete.length} cu alte versete, ${altele.length} diferite`);
  if (altele.length) console.log('\nCITIRI DIFERITE (Patriarhia are întâietate)\n ' + altele.join('\n '));
  if (versete.length) console.log('\nAlte versete din același capitol\n ' + versete.join('\n '));

  // Sfinții de sărbătoare (cu cruce) pe care nu îi avem în FIXE
  const fara = Object.entries(zile).sort().filter(([azi, z]) => /†/.test(z.nume) && !FIXE[azi.slice(5)]);
  console.log(`\nSFINȚI CU CRUCE fără citiri la noi (${fara.length}); Patriarhia scrie doar numele, citirile se iau din altă sursă\n ` + fara.map(([azi, z]) => `${azi.slice(5)} ${z.nume.slice(0, 130)}`).join('\n '));

  // Ce a apărut față de anul dinainte
  const inainte = readdirSync(DOSAR).map((f) => f.match(/^(\d{4})\.json$/)?.[1]).filter((a) => a && a < an).sort().at(-1);
  if (!inainte) return console.log('\nNu e salvat niciun an mai vechi, deci nu pot spune ce sfinți sunt noi.');
  const vechi: An = JSON.parse(readFileSync(fisier(inainte), 'utf8'));
  const nume = (x: string) => simplu(x.replace(/\(.*?\)/g, ' ').replace(/Ap\..*$/, '')).split(/[;,]/).map((n) => n.replace(/[^a-z ]/g, '').replace(/\b(sf|sfantul|sfanta|sfintii|cuv|mc|ier|ap)\b/g, '').replace(/\s+/g, ' ').trim()).filter((n) => n.length > 3);
  const stiuti = new Set(Object.values(vechi).flatMap((z) => nume(z.nume)));
  const noi = Object.entries(zile).sort().flatMap(([azi, z]) => nume(z.nume).filter((n) => !stiuti.has(n)).map((n) => `${azi.slice(5)} ${n}`));
  console.log(`\nNUME NOI față de ${inainte} (${noi.length})\n ` + noi.join('\n '));
}

const cerut = process.argv[2];
if (cerut && !existsSync(fisier(cerut))) throw new Error(`Nu am salvat anul ${cerut}. Rulează fără an, ca să-l descarc.`);
compara(cerut ?? (await descarca()));
