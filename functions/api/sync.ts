/**
 * /api/sync — păstrează, pentru fiecare cod personal, înregistrări criptate pe dispozitiv.
 * Serverul nu vede nici codul, nici conținutul. Clientul: src/lib/sincronizare.ts.
 *
 *   PUT     creează contul (repetarea e fără efect; un cont șters nu se recreează)
 *   POST    { cursor, trimise: [{ id, baza, date }] }  →  { cursor, maiSunt, inregistrari, acceptate, refuz?, acum, epoca }
 *   DELETE  șterge contul și tot conținutul
 *
 * O înregistrare se scrie doar dacă `baza` e chiar revizia ei de pe server (0 = nu există): cine a
 * pierdut cursa primește varianta nouă, o unește la el și trimite din nou.
 * `epoca` se schimbă de mână după ce baza e dată înapoi dintr-o copie (CLAUDE.md): dispozitivele o iau de la capăt.
 */

interface Rezultat { results: any[] }
interface Instructiune { bind(...v: unknown[]): Instructiune }
interface D1 { prepare(sql: string): Instructiune; batch(i: Instructiune[]): Promise<Rezultat[]> }
export interface Mediu { DB?: D1; LIMITE_SYNC?: string }

/**
 * Se pot schimba din panou: variabila LIMITE_SYNC = {"creariZi": 20}, apoi un deploy nou.
 * Planul gratuit D1 dă pe zi, pentru tot contul Cloudflare, 100.000 de rânduri scrise și 5 milioane citite.
 */
export const LIMITE = {
  /** Coduri noi pe zi, dintr-o rețea (pe mobil, o adresă e împărțită de mulți oameni) și de pe tot site-ul */
  creariRetea: 30,
  creariZi: 500,
  /** Înregistrări scrise pe zi, pe cont, dintr-o rețea și de pe tot site-ul (una = 2 rânduri) */
  scriseCont: 3000,
  scriseRetea: 4000,
  scriseZi: 15000,
  /** Cereri pe zi dintr-o rețea, numai cele care trimit sau primesc ceva */
  cereriRetea: 1000,
  /** Cât încape într-un cont */
  bucati: 20000,
  octeti: 10_000_000,
};
/** Limitele unei cereri; clientul are aceleași valori */
const MAX_CERERE = 262_144;
const MAX_TRIMISE = 100;
const MAX_DATE = 65_536;
/** Cât se trimite înapoi odată */
const PAGINA = 200;
const PAGINA_OCTETI = 400_000;

class Refuz extends Error {
  constructor(readonly status: number, readonly cod: string) { super(cod); }
}

const raspuns = (corp: object, status = 200) => new Response(JSON.stringify({ v: 1, ...corp }), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(status === 429 ? { 'Retry-After': '3600' } : {}),
    ...(status === 405 ? { Allow: 'PUT, POST, DELETE' } : {}),
  },
});

const sha256 = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');

function doarDePeSite(request: Request) {
  const origine = request.headers.get('Origin');
  const bun = origine ? origine === new URL(request.url).origin : request.headers.get('Sec-Fetch-Site') === 'same-origin';
  if (!bun) throw new Refuz(403, 'origine');
}

async function cheiaContului(request: Request): Promise<string> {
  const cheie = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!cheie) throw new Refuz(401, 'autentificare');
  return sha256(cheie);
}

/** Rețeaua: /24 la IPv4, /48 la IPv6 (un singur abonat are adesea un /56 întreg) */
export function retea(ip: string): string {
  if (!ip.includes(':')) return ip.split('.').slice(0, 3).join('.');
  const [st, dr] = ip.toLowerCase().split('::');
  const grupe = st ? st.split(':') : [];
  if (dr !== undefined) {
    const coada = dr ? dr.split(':') : [];
    while (grupe.length + coada.length < 8) grupe.push('0');
    grupe.push(...coada);
  }
  return grupe.slice(0, 3).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

async function citesteCorpul(request: Request): Promise<any> {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') ?? '')) throw new Refuz(415, 'tip');
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_CERERE) throw new Refuz(413, 'prea-mare');
  const bucati: Uint8Array[] = [];
  let lungime = 0;
  const cititor = request.body?.getReader();
  while (cititor) {
    const { done, value } = await cititor.read();
    if (done) break;
    lungime += value.length;
    if (lungime > MAX_CERERE) { await cititor.cancel(); throw new Refuz(413, 'prea-mare'); }
    bucati.push(value);
  }
  const tot = new Uint8Array(lungime);
  let loc = 0;
  for (const b of bucati) { tot.set(b, loc); loc += b.length; }
  try { return JSON.parse(new TextDecoder().decode(tot)); } catch { throw new Refuz(400, 'json'); }
}

interface Trimisa { id: string; baza: number; date: string }

function verifica(corp: any): { cursor: number; trimise: Trimisa[] } {
  const eNumar = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
  if (!corp || typeof corp !== 'object' || !eNumar(corp.cursor) || !Array.isArray(corp.trimise)) throw new Refuz(400, 'forma');
  if (corp.trimise.length > MAX_TRIMISE) throw new Refuz(413, 'prea-multe');
  const vazute = new Set<string>();
  const trimise = corp.trimise.map((t: any) => {
    if (!t || typeof t.id !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(t.id) || vazute.has(t.id) || !eNumar(t.baza)
      || typeof t.date !== 'string' || !t.date || t.date.length > MAX_DATE || !/^[A-Za-z0-9_-]+$/.test(t.date)) throw new Refuz(400, 'forma');
    vazute.add(t.id);
    return { id: t.id, baza: t.baza, date: t.date };
  });
  return { cursor: corp.cursor, trimise };
}

/** Rețeaua, amestecată cu ziua: nu se poate urmări de la o zi la alta */
const grupul = async (azi: string, ip: string) => (await sha256(`${azi} ${retea(ip)}`)).slice(0, 32);

async function creeaza(db: D1, cheie: string, ip: string, L: typeof LIMITE) {
  const azi = new Date().toISOString().slice(0, 10);
  const lot = crypto.randomUUID();
  const grup = await grupul(azi, ip);
  const [, , , stare, site] = await db.batch([
    db.prepare('DELETE FROM zile WHERE zi < ?').bind(azi),
    db.prepare(`INSERT INTO conturi (cheie, creat, folosit, lot)
      SELECT ?1, ?2, ?2, ?3
      WHERE NOT EXISTS (SELECT 1 FROM conturi WHERE cheie = ?1)
        AND coalesce((SELECT creari FROM zile WHERE zi = ?2 AND grup = ''), 0) < ?5
        AND coalesce((SELECT creari FROM zile WHERE zi = ?2 AND grup = ?4), 0) < ?6`)
      .bind(cheie, azi, lot, grup, L.creariZi, L.creariRetea),
    db.prepare(`INSERT INTO zile (zi, grup, creari)
      SELECT ?1, g.value, 1 FROM json_each(?2) g WHERE EXISTS (SELECT 1 FROM conturi WHERE cheie = ?3 AND lot = ?4)
      ON CONFLICT (zi, grup) DO UPDATE SET creari = creari + 1`)
      .bind(azi, JSON.stringify(['', grup]), cheie, lot),
    db.prepare('SELECT sters FROM conturi WHERE cheie = ?').bind(cheie),
    db.prepare("SELECT creari FROM zile WHERE zi = ? AND grup = ''").bind(azi),
  ]);
  const cont = stare.results[0];
  if (!cont) throw new Refuz(429, (site.results[0]?.creari ?? 0) >= L.creariZi ? 'coduri-site' : 'coduri-retea');
  if (cont.sters) throw new Refuz(410, 'cod-sters');
  return {};
}

async function sincronizeaza(db: D1, cheie: string, ip: string, corp: unknown, L: typeof LIMITE) {
  const { cursor, trimise } = verifica(corp);
  const acum = new Date().toISOString();
  const azi = acum.slice(0, 10);
  const grup = await grupul(azi, ip);

  // Întâi, ieftin: are ceva de făcut? Cele mai multe cereri doar întreabă, și acelea nu scriu nimic, nici în numărătoare.
  // Peste limită, numărul se oprește la limită + 1, deci nici cererile refuzate nu mai scriu.
  const inainte = (await db.batch([
    db.prepare(`INSERT INTO zile (zi, grup, cereri)
      SELECT ?1, ?2, 1 WHERE EXISTS (SELECT 1 FROM conturi WHERE cheie = ?3 AND sters = 0 AND (?4 OR rev > ?5))
      ON CONFLICT (zi, grup) DO UPDATE SET cereri = cereri + 1 WHERE cereri <= ?6`)
      .bind(azi, grup, cheie, trimise.length ? 1 : 0, cursor, L.cereriRetea),
    db.prepare('UPDATE conturi SET folosit = ?2 WHERE cheie = ?1 AND sters = 0 AND folosit <> ?2').bind(cheie, azi),
    db.prepare(`SELECT nr, rev, sters, epoca, coalesce((SELECT cereri FROM zile WHERE zi = ?2 AND grup = ?3), 0) AS cereri
      FROM conturi WHERE cheie = ?1`).bind(cheie, azi, grup),
  ]))[2].results[0];
  if (!inainte) throw new Refuz(404, 'cod-necunoscut');
  if (inainte.sters) throw new Refuz(410, 'cod-sters');
  // Se poate întâmpla doar dacă baza de date a fost dată înapoi dintr-o copie
  if (cursor > inainte.rev) throw new Refuz(409, 'cursor');
  const { nr, epoca } = inainte;
  if (!trimise.length && cursor === inainte.rev) return { acum, epoca, cursor, maiSunt: false, inregistrari: [], acceptate: [] };
  if (inainte.cereri > L.cereriRetea) throw new Refuz(429, 'prea-multe-cereri');

  const lot = crypto.randomUUID();
  const pachet = JSON.stringify(trimise);
  // Un batch D1 e o singură tranzacție: ori se face tot, ori nimic, și nimeni nu scrie între timp
  const pasi: Instructiune[] = [
    db.prepare(`SELECT rev, sters, bucati, octeti, lot = ?2 AS scris, CASE zi WHEN ?4 THEN scrise ELSE 0 END AS scrise,
        CASE WHEN lot = ?2 THEN 0 ELSE (SELECT count(*) FROM json_each(?3) t LEFT JOIN inregistrari i ON i.cont = ?1 AND i.id = t.value ->> '$.id'
          WHERE coalesce(i.rev, 0) = t.value ->> '$.baza') END AS ramase,
        coalesce((SELECT z.scrise FROM zile z WHERE z.zi = ?4 AND z.grup = ?5), 0) AS retea
      FROM conturi WHERE nr = ?1`).bind(nr, lot, pachet, azi, grup),
    // Ce era de dinainte și n-a văzut dispozitivul; ce scrie chiar el acum are revizii mai mari.
    // Se ordonează mai jos, nu aici: încă un ORDER BY ar mai număra o dată toate rândurile.
    db.prepare(`SELECT id, rev, date FROM (
        SELECT id, rev, date, sum(length(date)) OVER (ORDER BY rev) AS total
        FROM inregistrari WHERE cont = ?1 AND rev > ?2 AND rev <= ?3 ORDER BY rev LIMIT ${PAGINA + 1}
      ) WHERE total <= ${PAGINA_OCTETI} OR total = length(date)`)
      .bind(nr, cursor, inainte.rev),
    db.prepare('SELECT max(rev) AS rev FROM inregistrari WHERE cont = ?1 AND rev <= ?2').bind(nr, inainte.rev),
  ];
  if (trimise.length) {
    pasi.unshift(
      // Rezervă reviziile, dacă e loc. Contul șters, lipsă sau plin nu primește `lot`, deci nu se scrie nimic.
      db.prepare(`UPDATE conturi SET
          rev = rev + ?2, lot = ?3, lot_nr = d.toate,
          bucati = bucati + d.noi, octeti = octeti + d.lungime,
          scrise = CASE zi WHEN ?4 THEN scrise ELSE 0 END + d.toate, zi = ?4
        FROM (
          SELECT count(*) AS toate, coalesce(sum(i.id IS NULL), 0) AS noi,
            coalesce(sum(length(t.value ->> '$.date') - coalesce(length(i.date), 0)), 0) AS lungime
          FROM json_each(?5) t
          LEFT JOIN inregistrari i ON i.cont = ?1 AND i.id = t.value ->> '$.id'
          WHERE coalesce(i.rev, 0) = t.value ->> '$.baza'
        ) d
        WHERE nr = ?1 AND sters = 0 AND d.toate > 0
          AND (d.noi = 0 OR bucati + d.noi <= ?6)
          AND (d.lungime <= 0 OR octeti + d.lungime <= ?7)
          AND CASE zi WHEN ?4 THEN scrise ELSE 0 END + d.toate <= ?8
          AND coalesce((SELECT z.scrise FROM zile z WHERE z.zi = ?4 AND z.grup = ''), 0) + d.toate <= ?9
          AND coalesce((SELECT z.scrise FROM zile z WHERE z.zi = ?4 AND z.grup = ?10), 0) + d.toate <= ?11`)
        .bind(nr, trimise.length, lot, azi, pachet, L.bucati, L.octeti, L.scriseCont, L.scriseZi, grup, L.scriseRetea),
      db.prepare(`INSERT INTO inregistrari (cont, id, rev, date)
        SELECT c.nr, t.value ->> '$.id', c.rev - ?3 + t.key + 1, t.value ->> '$.date'
        FROM json_each(?1) t
        JOIN conturi c ON c.nr = ?2 AND c.lot = ?4
        LEFT JOIN inregistrari i ON i.cont = c.nr AND i.id = t.value ->> '$.id'
        WHERE coalesce(i.rev, 0) = t.value ->> '$.baza'
        ON CONFLICT (cont, id) DO UPDATE SET rev = excluded.rev, date = excluded.date
        RETURNING id, rev`)
        .bind(pachet, nr, trimise.length, lot),
      db.prepare(`INSERT INTO zile (zi, grup, scrise)
        SELECT ?1, g.value, c.lot_nr FROM json_each(?4) g JOIN conturi c ON c.nr = ?2 AND c.lot = ?3 WHERE true
        ON CONFLICT (zi, grup) DO UPDATE SET scrise = scrise + excluded.scrise`)
        .bind(azi, nr, lot, JSON.stringify(['', grup])),
    );
  }

  const rezultate = (await db.batch(pasi)).map((r) => r.results);
  const [[cont], pagina, [capat]] = rezultate.slice(-3);
  if (!cont || cont.sters) throw new Refuz(410, 'cod-sters');
  const scrise = (trimise.length ? rezultate[1] : []).sort((a, b) => a.rev - b.rev);

  const randuri = pagina.sort((a, b) => a.rev - b.rev).slice(0, PAGINA);
  const intreaga = (randuri.at(-1)?.rev ?? cursor) >= (capat.rev ?? 0);
  // Peste ce a scris chiar el se trece doar dacă nu s-a strecurat nimeni între cele două citiri
  const ultima = !intreaga ? randuri.at(-1)!.rev
    : cont.scris && cont.rev === inainte.rev + trimise.length ? cont.rev : inainte.rev;
  return {
    acum,
    epoca,
    cursor: ultima,
    maiSunt: ultima < cont.rev,
    inregistrari: randuri.map(({ id, rev, date }) => ({ id, rev, date })),
    acceptate: scrise.map(({ id, rev }) => ({ id, rev })),
    // Bazele erau bune, dar nu s-a scris: o limită, și care
    ...(trimise.length && !cont.scris && cont.ramase ? {
      refuz: cont.bucati + cont.ramase > L.bucati || cont.octeti + pachet.length > L.octeti ? 'plin'
        : cont.scrise + cont.ramase > L.scriseCont ? 'cont'
        : cont.retea + cont.ramase > L.scriseRetea ? 'retea' : 'site',
    } : {}),
  };
}

async function sterge(db: D1, cheie: string) {
  const [, , stare] = await db.batch([
    db.prepare('DELETE FROM inregistrari WHERE cont = (SELECT nr FROM conturi WHERE cheie = ?)').bind(cheie),
    db.prepare(`UPDATE conturi SET sters = 1, bucati = 0, octeti = 0, lot = '' WHERE cheie = ? AND sters = 0`).bind(cheie),
    db.prepare('SELECT sters FROM conturi WHERE cheie = ?').bind(cheie),
  ]);
  if (!stare.results[0]) throw new Refuz(404, 'cod-necunoscut');
  return {};
}

export async function onRequest({ request, env }: { request: Request; env: Mediu }): Promise<Response> {
  try {
    if (!['PUT', 'POST', 'DELETE'].includes(request.method)) throw new Refuz(405, 'metoda');
    doarDePeSite(request);
    const cheie = await cheiaContului(request);
    if (!env.DB) throw new Refuz(503, 'indisponibil');
    const L = { ...LIMITE, ...(env.LIMITE_SYNC ? JSON.parse(env.LIMITE_SYNC) : {}) };
    const ip = request.headers.get('CF-Connecting-IP') ?? '';
    if (request.method === 'PUT') return raspuns(await creeaza(env.DB, cheie, ip, L));
    if (request.method === 'POST') return raspuns(await sincronizeaza(env.DB, cheie, ip, await citesteCorpul(request), L));
    return raspuns(await sterge(env.DB, cheie));
  } catch (e) {
    if (e instanceof Refuz) return raspuns({ eroare: e.cod }, e.status);
    // Doar mesajul, în jurnalul Cloudflare: fără cheie și fără corpul cererii
    console.error('sync:', e instanceof Error ? e.message : 'eroare');
    return raspuns({ eroare: 'indisponibil' }, 503);
  }
}
