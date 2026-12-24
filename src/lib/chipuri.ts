/** Cum se arată o persoană în nișa ei: nume scurt, inițială, nimb, culoare. */

const TITLURI =
  /^(Sfântul|Sfânta|Sfinții|Cuviosul|Cuvioasa|Cuvios|Apostol|Proroc|Proorocița|Proorocită|Evanghelist|Drept|Dreaptă|Patriarh|Matriarhă|Mare|Mucenic|Mironosiță|Împărăteasă|Rege|Regele|Regina|și)\s+/;

const ÎNTREG = /^(Domnul|Preasfânta)/;

/** „Sfântul Apostol și Evanghelist Luca” → „Luca” */
export function numeScurt(nume: string): string {
  if (ÎNTREG.test(nume)) return nume;
  let scurt = nume;
  while (TITLURI.test(scurt)) scurt = scurt.replace(TITLURI, '');
  return scurt;
}

/** Nimb primesc doar cei numiți sfinți în fișierul lor. */
export function areNimb(nume: string): boolean {
  return /^(Sf|Cuvio|Preasf|Domnul)/.test(nume);
}

/** Fondul nișei, după felul persoanei (culorile din --fresca-* în global.css) */
const CULORI: Record<string, string> = {
  'Dumnezeu-Om': 'aur',
  nascatoare: 'rosu',
  apostol: 'albastru',
  evanghelist: 'albastru',
  diacon: 'albastru',
  profet: 'verde',
  parinte: 'ocru',
  cuvios: 'pamant',
  mucenic: 'rosu',
  sfant: 'azur',
  patriarh: 'verde',
  conducator: 'verde',
  rege: 'visiniu',
  judecator: 'pamant',
};

export function chip(p: { id: string; data: { name: string; title: string; image: string; tip?: string } }, imagini: Set<string>) {
  const scurt = numeScurt(p.data.name);
  return {
    slug: p.id.replace('.md', ''),
    nume: p.data.name,
    scurt,
    titlu: p.data.title,
    // Inscripția din nimb: pentru Mântuitorul și Maica Domnului, cea din icoane
    initiala: /^Domnul/.test(scurt) ? 'IC XC' : /^Preasf/.test(scurt) ? 'MP ΘY' : scurt.charAt(0),
    nimb: areNimb(p.data.name),
    culoare: CULORI[p.data.tip ?? ''] ?? (areNimb(p.data.name) ? 'azur' : 'piatra'),
    imagine: imagini.has(p.data.image) ? p.data.image : null,
  };
}
export type Chip = ReturnType<typeof chip>;

/**
 * Zilele de prăznuire. Cele mai multe sunt scrise chiar în fișierele din
 * src/content/personalitati; restul sunt din calendarul BOR. Cheia: "luna-zi".
 */
export const PRAZNUIRI: Record<string, string[]> = {
  '1-1': ['vasile-cel-mare'],
  '1-2': ['serafim-de-sarov'],
  '1-3': ['maleahi'],
  '1-7': ['ioan-botezatorul'],
  '1-17': ['antonie-cel-mare'],
  '1-18': ['atanasie-cel-mare', 'chiril-al-alexandriei'],
  '1-21': ['maxim-marturisitorul'],
  '1-25': ['grigorie-teologul'],
  '1-28': ['efrem-sirul'],
  '1-30': ['vasile-cel-mare', 'grigorie-teologul', 'ioan-gura-de-aur'],
  '2-1': ['perpetua-din-cartagina'],
  '2-3': ['simeon', 'ana-profetisa'],
  '2-11': ['imparateasa-teodora'],
  '2-17': ['teodor-tiron'],
  '2-23': ['policarp'],
  '2-24': ['ioan-botezatorul'],
  '2-28': ['ioan-casian'],
  '3-4': ['gerasim-de-la-iordan'],
  '3-12': ['grigorie-dialogul', 'simeon-noul-teolog'],
  '3-14': ['benedict-de-nursia'],
  '3-18': ['chiril-al-ierusalimului'],
  '3-30': ['ioan-scararul'],
  '4-1': ['maria-egipteanca'],
  '4-4': ['zosima'],
  '4-20': ['zaheu'],
  '4-25': ['marcu-evanghelistul'],
  '4-27': ['simon-fratele-domnului'],
  '5-1': ['ieremia'],
  '5-2': ['atanasie-cel-mare'],
  '5-5': ['efrem-cel-nou'],
  '5-6': ['iov'],
  '5-8': ['ioan-evanghelistul'],
  '5-9': ['isaia'],
  '5-10': ['simon-zilotul'],
  '6-4': ['marta', 'maria-din-betania'],
  '6-9': ['chiril-al-alexandriei'],
  '6-11': ['bartolomeu', 'barnaba'],
  '6-14': ['elisei'],
  '6-15': ['amos'],
  '6-19': ['iuda-fratele-domnului'],
  '6-24': ['ioan-botezatorul'],
  '6-29': ['petru', 'pavel'],
  '7-4': ['andrei-criteanul'],
  '7-12': ['paisie-aghioritul'],
  '7-14': ['nicodim-aghioritul'],
  '7-19': ['serafim-de-sarov'],
  '7-20': ['ilie'],
  '7-22': ['maria-magdalena'],
  '7-25': ['ana'],
  '7-31': ['iosif-din-arimateea'],
  '8-2': ['nicodim'],
  '8-5': ['ioan-iacob-romanul'],
  '8-9': ['matia', 'imparateasa-irina'],
  '8-13': ['maxim-marturisitorul'],
  '8-14': ['miheia'],
  '8-15': ['maica-domnului'],
  '8-20': ['samuel'],
  '8-23': ['irineu'],
  '8-25': ['bartolomeu'],
  '8-29': ['ioan-botezatorul'],
  '9-1': ['iisus-navi'],
  '9-4': ['moise'],
  '9-5': ['zaharia-preotul', 'elisabeta'],
  '9-8': ['maica-domnului'],
  '9-9': ['ioachim', 'ana'],
  '9-13': ['corneliu-sutasul'],
  '9-24': ['siluan-atonitul'],
  '9-26': ['ioan-evanghelistul'],
  '10-3': ['dionisie-areopagitul'],
  '10-6': ['toma'],
  '10-11': ['filip-diaconul'],
  '10-16': ['longhin'],
  '10-17': ['osea', 'lazar'],
  '10-18': ['luca-evanghelistul'],
  '10-19': ['ioil'],
  '10-23': ['iacob-fratele-domnului'],
  '10-30': ['cleopa'],
  '11-11': ['teodor-studitul'],
  '11-13': ['ioan-gura-de-aur'],
  '11-14': ['filip-apostolul', 'grigorie-palama'],
  '11-16': ['matei-evanghelistul'],
  '11-19': ['avdie'],
  '11-21': ['maica-domnului'],
  '11-30': ['andrei-apostolul'],
  '12-1': ['naum'],
  '12-2': ['avacum'],
  '12-3': ['sofonie'],
  '12-4': ['ioan-damaschin'],
  '12-5': ['sava-cel-sfintit'],
  '12-13': ['cei-cinci-mucenici', 'mardarie'],
  '12-16': ['agheu'],
  '12-17': ['daniel'],
  '12-20': ['ignatie-teoforul'],
  '12-25': ['magii'],
  '12-26': ['maica-domnului', 'iacob-fratele-domnului'],
  '12-27': ['stefan-intaiul-mucenic'],
};
