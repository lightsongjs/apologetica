/** Notițele ca Markdown și ca legături obsidian://. Funcții pure: nu ating memoria sau pagina. */
import type { Ciorna } from './ciorne';
import { CARTI, type Notita } from './notite';

/**
 * Cât poate avea o legătură. Pe Windows, legăturile spre aplicații trec printr-o limită de
 * vreo 2000 de caractere; în rest nu e una scrisă, dar cele foarte lungi pot ajunge tăiate.
 */
export const limitaLegaturii = (userAgent: string) => (/Windows/.test(userAgent) ? 2000 : 8000);

export interface Lot {
  slug: string;
  carte: string;
  ids: string[];
  url: string;
  /** O singură notiță care trece de limită: nu se poate împărți */
  preaLung: boolean;
}

/** „Leviticul 19:34”, „Psalmul 50:3–5” și legătura spre verset */
export function trimiterea(n: Pick<Notita, 'capitol' | 'deLa' | 'panaLa'>) {
  const [slug, capitol] = n.capitol.split('/');
  const c = CARTI.find((x) => x.slug === slug);
  const carte = c?.name_ro ?? slug;
  // Capătul e exclusiv: „34, poziția 0” înseamnă că selecția s-a oprit la sfârșitul lui 33
  const ultimul = Math.max(n.deLa.v, n.panaLa.o > 0 ? n.panaLa.v : n.panaLa.v - 1);
  const versete = ultimul > n.deLa.v ? `${n.deLa.v}–${ultimul}` : `${n.deLa.v}`;
  return {
    slug,
    carte,
    nume: `${slug === 'psalmi' ? 'Psalmul' : carte} ${capitol}:${versete}`,
    href: `/biblia/${c && c.code < 52 ? 'vechiul-testament' : 'noul-testament'}/${slug}/${capitol}#v${n.deLa.v}`,
  };
}

const linii = (text: string) => text.replace(/\r\n?|[\u2028\u2029]/g, '\n').trim().split('\n');

/**
 * Notița rămâne cum ai scris-o (și cu **bold**, #etichete sau [[legături]]). Se neutralizează
 * doar ce ar strica restul fișierului: titluri, linii despărțitoare, blocuri de cod,
 * comentarii, formule și HTML rămase deschise. Listele din liste își păstrează treptele.
 */
export function notaMarkdown(nota: string): string {
  let inLista = false;
  let dupaGol = true;
  return linii(nota)
    .map((l) => {
      if (/^\s*(?:[-*+]|\d+[.)])\s/.test(l)) inLista ||= !/^(?: {4}|\s*\t)/.test(l);
      else if (dupaGol && /^\S/.test(l)) inLista = false;
      dupaGol = !l.trim();
      return inLista ? l : l.replace(/^(?: {4,}|\s*\t\s*)/, ''); // altfel devine bloc de cod
    })
    .map((l) => l
      .trimEnd()
      .replace(/^(\s*)(#{1,6})(?=\s|$)/, '$1\\$2')
      .replace(/^(\s*)(?=(?:=+|-+|(?:[-*_]\s*){3,})$)/, '$1\\')
      .replace(/`{3,}|~{3,}|%{2,}|\${2,}/g, (s) => s.replace(/./g, '\\$&'))
      .replace(/<(?=[a-z/!?])/gi, '\\<'))
    .join('\n');
}

/** Textul biblic se redă literă cu literă */
const citatMarkdown = (text: string) =>
  linii(text)
    .map((l) => l.trim()
      .replace(/[\\*_`~$%<[\]=|]/g, '\\$&')
      .replace(/^(?=[#>+-])/, '\\')
      .replace(/^(\d+)(?=[.)]\s)/, '$1\\'))
    .map((l) => (l ? `> ${l}` : '>'))
    .join('\n');

export const dataLunga = (iso: string) =>
  new Date(iso).toLocaleDateString('ro', { day: 'numeric', month: 'long', year: 'numeric' });

export function intrareMarkdown(n: Notita): string {
  return [`## ${trimiterea(n).nume}`, citatMarkdown(n.text), n.nota && notaMarkdown(n.nota), dataLunga(n.creat)]
    .filter(Boolean)
    .join('\n\n') + '\n';
}

const ciornaMarkdown = (c: Ciorna) =>
  [`## ${trimiterea(c).nume} (ciornă nesalvată)`, citatMarkdown(c.text), notaMarkdown(c.nota), dataLunga(new Date(c.la).toISOString())]
    .filter(Boolean)
    .join('\n\n') + '\n';

/** Tot, într-un singur fișier; ciornele și ce nu s-a putut citi vin la sfârșit, fiecare sub titlul ei */
export const totMarkdown = (note: Notita[], ciorne: Ciorna[] = [], necitite: string[] = []) => [
  `# Notițe din Biblie\n\n${note.map(intrareMarkdown).join('\n')}`,
  ciorne.length && `# Ciorne nesalvate\n\n${ciorne.map(ciornaMarkdown).join('\n')}`,
  necitite.length && `# Ce nu s-a putut citi\n\n${necitite.map((t) => `~~~~~~~~\n${t}\n~~~~~~~~\n`).join('\n')}`,
].filter(Boolean).join('\n');

/**
 * Adaugă la sfârșitul notei „Biblia/<carte>”, în seiful deschis ultima oară. Fără „.md”, ca în
 * exemplele Obsidian; spațiile sunt %20, nu +. Rândul gol de la început desparte de ce era scris.
 */
export function legaturaObsidian(carte: string, continut: string): string {
  // encodeURIComponent aruncă la o jumătate de emoji rămasă singură
  const intreg = `\n${continut}`.replace(/\p{Cs}/gu, '\uFFFD');
  return `obsidian://new?file=${encodeURIComponent(`Biblia/${carte}`)}&append=true&content=${encodeURIComponent(intreg)}`;
}

/** Câte o legătură de carte; cărțile cu mult text se împart, dar o notiță nu se rupe niciodată. */
export function loturi(note: Notita[], limita: number): Lot[] {
  const peCarti = new Map<string, Notita[]>();
  for (const n of note) {
    const { slug } = trimiterea(n);
    peCarti.set(slug, [...(peCarti.get(slug) ?? []), n]);
  }
  return [...peCarti].flatMap(([slug, aleCartii]) => {
    const { carte } = trimiterea(aleCartii[0]);
    const bucati: { ids: string[]; text: string }[] = [];
    for (const n of aleCartii) {
      const intrare = intrareMarkdown(n);
      const b = bucati.at(-1);
      if (b && legaturaObsidian(carte, `${b.text}\n${intrare}`).length <= limita) {
        b.ids.push(n.id);
        b.text += `\n${intrare}`;
      } else bucati.push({ ids: [n.id], text: intrare });
    }
    return bucati.map(({ ids, text }) => {
      const url = legaturaObsidian(carte, text);
      return { slug, carte, ids, url, preaLung: url.length > limita };
    });
  });
}
