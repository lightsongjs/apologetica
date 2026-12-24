// Pregătește descărcarea pentru offline: în loc de ~3200 de cereri, paginile și capitolele
// JSON se strâng în pachete (unul de fiecare carte biblică, unul de fiecare secțiune).
// Numele pachetului conține amprenta conținutului: cele neschimbate nu se mai descarcă.
// Scrie dist/_offline/*.json și lista lor în dist/sw-precache.json.
import { createHash } from 'crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'fs/promises';
import { join } from 'path';

const DIST = join(import.meta.dirname, '..', 'dist');
const OUT = join(DIST, '_offline');
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const pachete = new Map(); // nume → { url: conținut }

/** /biblia/api/<testament>/<carte>/… și /biblia/<testament>/<carte>/… → <carte>; restul → secțiunea */
function pachetul(url) {
  const p = url.split('/').filter(Boolean);
  if (p[1] === 'citirea') return 'pagini'; // /biblia/citirea/istoric/ nu e o carte
  if (p[0] === 'biblia') return (p[1] === 'api' ? p[3] : p[2]) ?? 'pagini';
  return p.length > 1 ? p[0] : 'pagini';
}

async function walk(dir, base) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = `${base}/${entry.name}`;
    if (entry.isDirectory()) {
      if (rel !== '/_astro' && rel !== '/_offline') await walk(join(dir, entry.name), rel);
      continue;
    }
    // verse-search.json (≈7 MB) rămâne pe dinafară: se păstrează la prima căutare în text
    const capitol = rel.startsWith('/biblia/api/') && entry.name !== 'verse-search.json';
    if (entry.name !== 'index.html' && !capitol) continue;
    const url = capitol ? rel : rel.slice(0, -'index.html'.length);
    const nume = pachetul(url);
    if (!pachete.has(nume)) pachete.set(nume, {});
    pachete.get(nume)[url] = await readFile(join(dir, entry.name), 'utf8');
  }
}
await walk(DIST, '');

// Hashed CSS/JS assets and the fonts Romanian and Greek text needs
const assets = (await readdir(join(DIST, '_astro')))
  .filter((f) => /\.(css|js)$/.test(f) || /^(caudex|literata)-(latin|latin-ext|greek)-(400|700|opsz)-.*\.woff2$/.test(f))
  .map((f) => '/_astro/' + f);

const bundles = [];
let total = 0;
for (const [nume, continut] of [...pachete].sort(([a], [b]) => (a === 'pagini' ? -1 : b === 'pagini' ? 1 : a.localeCompare(b)))) {
  const json = JSON.stringify(continut);
  const url = `/_offline/${nume}.${createHash('sha256').update(json).digest('hex').slice(0, 10)}.json`;
  await writeFile(join(DIST, url), json);
  bundles.push(url);
  total += Object.keys(continut).length;
}

await writeFile(join(DIST, 'sw-precache.json'), JSON.stringify({ assets, bundles }));
console.log(`sw-precache.json: ${total} pages and chapters in ${bundles.length} bundles, ${assets.length} assets`);
