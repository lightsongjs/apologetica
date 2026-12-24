/**
 * Câte cuvinte are fiecare capitol, numărate la build din src/content/biblia.
 * Folosește fișiere: doar în partea de server a paginilor, nu în <script>.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOOKS_METADATA } from './bible-books';
import { formatVerses } from './bible-format';

let gata: Record<string, number> | undefined;

/** { 'facerea/1': 700, ... }, fără Psalmi, în ordinea canonică a citirii. */
export function cuvinteCapitole(): Record<string, number> {
  return (gata ??= numara());
}

function numara(): Record<string, number> {
  const cuvinte: Record<string, number> = {};
  for (const testament of ['VT', 'NT'] as const) {
    const radacina = join(process.cwd(), 'src/content/biblia', testament);
    // Numele dosarelor diferă de slug-uri (02-ieșirea, 09-i-regi); numărul din față e codul cărții
    const dosare = new Map(readdirSync(radacina).map((d) => [parseInt(d, 10), join(radacina, d)]));
    for (const carte of BOOKS_METADATA[testament]) {
      if (carte.slug === 'psalmi') continue;
      const dosar = dosare.get(carte.code);
      if (!dosar) throw new Error(`Lipsește dosarul cărții ${carte.slug}`);

      const peCapitol = new Map<number, number>();
      for (const fisier of readdirSync(dosar).filter((f) => f.endsWith('.md'))) {
        const [, antet, text] = readFileSync(join(dosar, fisier), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/) ?? [];
        const capitol = Number(antet?.match(/^chapter:\s*(\d+)/m)?.[1]);
        if (!capitol) throw new Error(`Fără capitol în antet: ${join(dosar, fisier)}`);
        // Textul așa cum se vede pe pagină, fără numerele versetelor
        const n = formatVerses(text).replace(/<sup>.*?<\/sup>/g, ' ').replace(/<[^>]+>/g, ' ').match(/\S*\p{L}\S*/gu)?.length ?? 0;
        peCapitol.set(capitol, (peCapitol.get(capitol) ?? 0) + n);
      }
      for (let c = 1; c <= carte.chapters; c++) {
        const n = peCapitol.get(c);
        if (!n) throw new Error(`Capitol fără text: ${carte.slug}/${c}`);
        cuvinte[`${carte.slug}/${c}`] = n;
      }
    }
  }
  return cuvinte;
}
