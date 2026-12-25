/**
 * Același jurnal și aceleași notițe pe toate dispozitivele, cu un cod personal și fără cont.
 *
 * localStorage rămâne sursa; sincronizarea doar unește. Codul nu pleacă de pe dispozitiv: din el se
 * derivă cheia cu care serverul recunoaște contul, cheia de criptare și cea care ascunde id-urile.
 * Serverul (functions/api/sync.ts) vede numai înregistrări criptate, fiecare cu o revizie.
 *
 * Fără framework și fără stare globală: `fetch`, memoria și ceasul se pot înlocui la teste.
 */

import { eZi } from './inceput';

// ───────────── Codul ─────────────

/** Fără I, L, O (se confundă cu 1 și 0) și fără U (Crockford) */
const ALFABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LUNGIME_COD = 16;

export function genereazaCod(): string {
  // 256 se împarte exact la 32: niciun caracter nu iese mai des
  return Array.from(crypto.getRandomValues(new Uint8Array(LUNGIME_COD)), (b) => ALFABET[b % 32]).join('');
}

/** Codul scris de om, oricum l-ar fi scris; null dacă nu poate fi un cod */
export function citesteCod(text: string): string | null {
  const cod = text.normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
  return cod.length === LUNGIME_COD && [...cod].every((c) => ALFABET.includes(c)) ? cod : null;
}

/** K7QM-4XTR-9WBD-HN2F */
export const arataCod = (cod: string): string => cod.match(/.{4}/g)!.join('-');

// ───────────── Cheile și criptarea ─────────────

const octeti = (text: string) => new TextEncoder().encode(text);

function inBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const dinBase64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export interface Chei { autentificare: string; criptare: CryptoKey; id: CryptoKey }

/** Codul are deja 80 de biți la întâmplare; repetările doar scumpesc ghicitul, deci pot fi puține */
const REPETARI = 100_000;

export async function deriva(cod: string): Promise<Chei> {
  const { subtle } = crypto;
  const parola = await subtle.importKey('raw', octeti(cod), 'PBKDF2', false, ['deriveBits']);
  const radacina = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: octeti('apologetica-sincronizare-v1'), iterations: REPETARI }, parola, 256);
  const hkdf = await subtle.importKey('raw', radacina, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const pentru = (scop: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: octeti(scop) });
  const [autentificare, criptare, id] = await Promise.all([
    subtle.deriveBits(pentru('autentificare'), hkdf, 256),
    subtle.deriveKey(pentru('criptare'), hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    subtle.deriveKey(pentru('id'), hkdf, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ]);
  return { autentificare: inBase64(new Uint8Array(autentificare)), criptare, id };
}

/** Id-ul de pe server: cel local poate conține capitolul și data */
export const ascundeId = async (chei: Chei, cheie: string): Promise<string> =>
  inBase64(new Uint8Array(await crypto.subtle.sign('HMAC', chei.id, octeti(cheie))).subarray(0, 16));

const VERSIUNE_PLIC = 1;
const TREAPTA = 256;

/** Plicul: versiunea, 12 octeți de IV, textul cifrat. Legat de id, ca serverul să nu poată schimba între ele două înregistrări. */
export async function cripteaza(chei: Chei, id: string, continut: unknown): Promise<string> {
  const text = octeti(JSON.stringify(continut));
  // Completat cu spații, pe care JSON le ignoră: mărimea nu mai arată cât e de lungă notița
  const plin = new Uint8Array(Math.ceil(text.length / TREAPTA) * TREAPTA).fill(32);
  plin.set(text);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrat = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: octeti(id) }, chei.criptare, plin);
  const plic = new Uint8Array(13 + cifrat.byteLength);
  plic[0] = VERSIUNE_PLIC;
  plic.set(iv, 1);
  plic.set(new Uint8Array(cifrat), 13);
  return inBase64(plic);
}

/** null dacă nu se poate citi. Un plic de la o versiune mai nouă a aplicației aruncă. */
export async function decripteaza(chei: Chei, id: string, date: string): Promise<any> {
  let plic: Uint8Array;
  try { plic = dinBase64(date); } catch { return null; }
  if (plic[0] > VERSIUNE_PLIC) throw new Esec('aplicatie-veche');
  try {
    const clar = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: plic.slice(1, 13), additionalData: octeti(id) }, chei.criptare, plic.slice(13));
    return JSON.parse(new TextDecoder().decode(clar));
  } catch { return null; }
}

// ───────────── Unirea ─────────────

export interface Intrare { id: string; capitol: string; data: string; sters?: true; [altceva: string]: unknown }
export interface Notita {
  id: string; capitol: string; text: string; nota?: string; creat: string; modificat: string; trimis?: string; sters?: true;
  [altceva: string]: unknown;
}
export interface Ultima { cale: string; nume: string; la?: string; [altceva: string]: unknown }
/** Ziua din care cititorul își socotește citirea; lipsa ei = n-a ales nimeni */
export interface Inceput { data: string; la: string; [altceva: string]: unknown }

/** JSON cu cheile în ordine: aceeași înregistrare dă mereu același text */
export function canonic(v: any): string {
  if (Array.isArray(v)) return `[${v.map(canonic).join()}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonic(v[k])}`).join()}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Amprentă scurtă (cyrb53), doar ca să se vadă dacă s-a schimbat ceva; nu are rol de securitate */
export function amprenta(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const timp = (iso: unknown) => (typeof iso === 'string' && Date.parse(iso)) || 0;

/** Ștergerea câștigă. Restul câmpurilor nu se schimbă niciodată; dacă totuși diferă, alegerea nu ține de ordine. */
export function unesteIntrare(a: Intrare, b: Intrare): Intrare {
  const r: any = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (r[k] === undefined || (v !== undefined && canonic(v) > canonic(r[k]))) r[k] = v;
  }
  if (a.sters || b.sters) r.sters = true;
  return r;
}

/** Ultima `modificat`; la egalitate, aceeași alegere pe orice dispozitiv */
export function unesteNotita(a: Notita, b: Notita): Notita {
  const d = timp(a.modificat) - timp(b.modificat) || (canonic(a) > canonic(b) ? 1 : -1);
  return d > 0 ? a : b;
}

/** Ultimul loc, sau începutul ales ultima dată; fără `la`, sau cu un ceas luat înainte (`la` după `limita`), e socotit cel mai vechi */
export function unesteUltima<T extends Ultima | Inceput>(a: T, b: T, limita = Infinity): T {
  const la = (u: T) => { const t = timp(u.la); return t > limita ? 0 : t; };
  const d = la(a) - la(b) || (canonic(a) > canonic(b) ? 1 : -1);
  return d > 0 ? a : b;
}

function dupaId<T extends { id: string }>(uneste: (a: T, b: T) => T) {
  return (a: T[], b: T[]): T[] => {
    const toate = new Map<string, T>();
    for (const x of [...a, ...b]) toate.set(x.id, toate.has(x.id) ? uneste(toate.get(x.id)!, x) : x);
    return [...toate.values()];
  };
}
export const unesteJurnal = dupaId(unesteIntrare);
export const unesteNotite = dupaId(unesteNotita);

/** Ce a scris omul. Ora și `trimis` nu contează: o diferență doar acolo nu e conflict. */
const scrisul = (n: Notita) => amprenta(n.sters ? 'x' : `n${n.nota ?? ''}`);

/**
 * O notiță venită de pe server, față de cea de aici. `baza` = scrisul la ultima sincronizare, `bazaLa` = `modificat` de atunci; `baza` spune
 * cine a schimbat ceva de atunci, lucru pe care ora singură nu-l poate spune. Întoarce și copia textului
 * care a pierdut, dacă notița a fost scrisă în două locuri; id-ul copiei iese la fel pe orice dispozitiv.
 */
export function rezolvaNotita(aici: Notita, server: Notita, baza?: string, bazaLa = 0): [Notita, Notita?] {
  const ultima = unesteNotita(aici, server);
  if (scrisul(aici) === scrisul(server)) return [ultima];
  // Neatinsă aici: serverul are urmarea. Orice scriere înaintează `modificat` (notite.ts), chiar cu ceasul greșit, deci
  // o variantă mai veche nu e o urmare, ci una întoarsă din trecut: atunci rămân amândouă, ca la un conflict.
  if (scrisul(aici) === baza && timp(server.modificat) >= bazaLa) return [server];
  if (scrisul(server) === baza) {
    // Pe server s-a schimbat altceva (a fost trimisă în Obsidian): scrisul de aici rămâne, și e mai nou
    const trimis = timp(aici.trimis) > timp(server.trimis) ? aici.trimis : server.trimis;
    const modificat = ultima === aici ? aici.modificat : new Date(timp(server.modificat) + 1).toISOString();
    return [{ ...aici, modificat, ...(trimis ? { trimis } : {}) }];
  }
  const pierduta = ultima === aici ? server : aici;
  if (pierduta.sters || !pierduta.nota?.trim()) return [ultima];
  const { trimis: _, ...copie } = pierduta;
  return [ultima, { ...copie, id: `${pierduta.id.split('~')[0]}~${amprenta(pierduta.nota)}` } as Notita];
}

// ───────────── Memoria dispozitivului ─────────────

export type Memorie = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Unde se ține starea sincronizării (codul, până unde s-a citit, ce are serverul) */
export const CHEIE_STARE = 'sincronizare';
/** Crește când aplicația învață un fel nou de înregistrare: se recitește totul de pe server */
const VERSIUNE_STARE = 2;

/** Revizia de pe server, amprenta înregistrării; la notițe și scrisul, `modificat` și scrisul trimis fără răspuns încă */
type Loc = [rev: number, amprenta: string, scris?: string, la?: number, inZbor?: string];
const locul = (rev: number, fel: string, d: any): Loc =>
  (fel === 'n' ? [rev, amprenta(canonic(d)), scrisul(d), timp(d.modificat)] : [rev, amprenta(canonic(d))]);
interface Stare {
  v: number;
  cod?: string;
  cursor: number;
  /** Dată de server; alta decât data trecută = baza a fost dată înapoi dintr-o copie */
  epoca?: string;
  /** După cheia locală („j:id”, „n:id”, „u:ultima”, „i:inceput”); „x:” + id-ul de pe server = nu s-a putut citi */
  harta: Record<string, Loc>;
  /** Codul e ales, dar serverul n-a confirmat încă */
  inCreare?: true;
  /** Codul a fost șters de pe un dispozitiv: aici nu se mai sincronizează nimic */
  oprit?: true;
}

export type Motiv =
  | 'fara-cod' | 'cod-gresit' | 'deja-legat' | 'cod-necunoscut' | 'cod-sters'
  | 'fara-retea' | 'raspuns-ciudat' | 'server' | 'prea-des' | 'coduri-retea' | 'coduri-site'
  | 'limita-cont' | 'limita-retea' | 'limita-site' | 'plin'
  | 'memorie-plina' | 'memorie-blocata' | 'fara-criptare' | 'aplicatie-veche' | 'in-curs' | 'oprit';

export class Esec extends Error {
  constructor(readonly motiv: Motiv) { super(motiv); }
}

function citeste(m: Memorie, cheie: string): string | null {
  try { return m.getItem(cheie); } catch { throw new Esec('memorie-blocata'); }
}
function scrie(m: Memorie, cheie: string, text: string) {
  try { m.setItem(cheie, text); } catch { throw new Esec('memorie-plina'); }
}

function stareDin(brut: string | null): Stare | null {
  let s: any;
  try { s = JSON.parse(brut ?? 'null'); } catch { return null; }
  if (!s || typeof s !== 'object' || (!s.oprit && !(typeof s.cod === 'string' && citesteCod(s.cod) === s.cod))) return null;
  const buna = s.v === VERSIUNE_STARE && Number.isSafeInteger(s.cursor);
  return { ...s, v: VERSIUNE_STARE, cursor: buna ? s.cursor : 0, harta: s.harta && typeof s.harta === 'object' ? s.harta : {} };
}

/** Pentru ecrane: codul de arătat și dacă sincronizarea merge */
export function stare(m: Memorie): { cod?: string; oprit: boolean; inCreare: boolean } | null {
  const s = stareDin(citeste(m, CHEIE_STARE));
  return s && { cod: s.cod, oprit: !!s.oprit, inCreare: !!s.inCreare };
}

/** Amprenta a ce s-a schimbat aici de la ultima sincronizare; '' dacă nimic (sau dacă nu e niciun cod) */
export function deTrimis(m: Memorie): string {
  const s = stareDin(citeste(m, CHEIE_STARE));
  if (!s?.cod) return '';
  const schimbate = [...citesteLocal(m).dupaCheie]
    .map(([k, d]) => [k, amprenta(canonic(d))])
    .filter(([k, a]) => s.harta[k]?.[1] !== a);
  return schimbate.length ? amprenta(schimbate.join()) : '';
}

/** Dispozitivul uită codul; datele de aici și cele de pe server rămân */
export const deconecteaza = (m: Memorie) => m.removeItem(CHEIE_STARE);

// Aceleași reguli ca în Base.astro și notite.ts: ce nu le respectă rămâne în memorie, dar nu circulă
const eIntrare = (e: any): e is Intrare => typeof e?.id === 'string'
  && typeof e.capitol === 'string' && /^[a-z0-9-]+\/[1-9]\d*$/.test(e.capitol) && typeof e.data === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.data);
const eNotita = (n: any): n is Notita => typeof n?.id === 'string' && typeof n.capitol === 'string' && typeof n.text === 'string'
  && (n.nota === undefined || typeof n.nota === 'string') && timp(n.modificat) > 0;
const eUltima = (u: any): u is Ultima => typeof u?.cale === 'string' && typeof u.nume === 'string';
const eInceput = (i: any): i is Inceput => eZi(i?.data) && timp(i.la) > 0;

const FELURI = { j: eIntrare, n: eNotita, u: eUltima, i: eInceput } as const;
type Fel = keyof typeof FELURI;
/** Felurile cu o singură înregistrare: cheia din hartă și cea din localStorage */
const SINGURE = { u: ['u:ultima', 'ultima-citire'], i: ['i:inceput', 'inceput-citire'] } as const;
const eSingur = (fel: Fel): fel is keyof typeof SINGURE => Object.hasOwn(SINGURE, fel);
const cheiaLui = (fel: Fel, d: any) => (eSingur(fel) ? SINGURE[fel][0] : `${fel}:${d.id}`);

interface Local { jurnal: any[]; notite: any[]; dupaCheie: Map<string, any> }

function citesteLocal(m: Memorie): Local {
  const lista = (cheie: string): any[] => {
    const brut = citeste(m, cheie);
    if (brut === null) return [];
    try {
      const l = JSON.parse(brut);
      if (Array.isArray(l)) return l;
    } catch { /* JSON stricat */ }
    // Se pune deoparte, ca în notite.ts, înainte să fie înlocuit
    scrie(m, `${cheie}-stricate-${amprenta(brut)}`, brut);
    return [];
  };
  const jurnal = lista('jurnal'), notite = lista('notite');
  const dupaCheie = new Map<string, any>();
  for (const e of unesteJurnal(jurnal.filter(eIntrare), [])) dupaCheie.set(`j:${e.id}`, e);
  for (const n of unesteNotite(notite.filter(eNotita), [])) dupaCheie.set(`n:${n.id}`, n);
  for (const fel of ['u', 'i'] as const) {
    const [k, cheie] = SINGURE[fel];
    let d: any = null;
    try { d = JSON.parse(citeste(m, cheie) ?? 'null'); } catch (e) { if (e instanceof Esec) throw e; }
    if (FELURI[fel](d)) dupaCheie.set(k, d);
  }
  return { jurnal, notite, dupaCheie };
}

/**
 * Jurnalul împreună cu `citite`, ultima dată a fiecărui capitol, derivată din el (Base.astro). Fără asta, o citire
 * ștearsă pe alt dispozitiv, rămasă în `citite`, ar părea marcată din nou aici și ar învia. Întâi `citite`, ca acolo.
 */
function scrieJurnal(m: Memorie, text: string, vechi: any[], nou: any[]) {
  const vii = (l: any[]): Intrare[] => l.filter((e) => eIntrare(e) && !e.sters);
  const inainte = citeste(m, 'citite');
  let citite: Record<string, string> = {};
  try { citite = { ...JSON.parse(inainte ?? '{}') }; } catch { /* se reface din jurnal */ }
  // Ce e doar în `citite`, pus de o pagină veche, rămâne: îl trece Base.astro în jurnal
  for (const e of vii(vechi)) if (citite[e.capitol] === e.data) delete citite[e.capitol];
  for (const e of vii(nou)) if (!(citite[e.capitol] >= e.data)) citite[e.capitol] = e.data;
  scrie(m, 'citite', JSON.stringify(citite));
  try {
    scrie(m, 'jurnal', text);
  } catch (e) {
    try { if (inainte === null) m.removeItem('citite'); else m.setItem('citite', inainte); } catch { /* memorie plină */ }
    throw e;
  }
}

/** Scrie numai listele în care s-a schimbat ceva. Ordinea și înregistrările neînțelese rămân. */
function scrieLocal(m: Memorie, vechi: Local, nou: Map<string, any>): boolean {
  let schimbat = false;
  for (const [fel, cheie, lista, e] of [['j', 'jurnal', vechi.jurnal, eIntrare], ['n', 'notite', vechi.notite, eNotita]] as const) {
    const puse = new Set<string>();
    const rezultat = lista.flatMap((x) => {
      if (!e(x)) return [x];
      if (puse.has(x.id)) return [];
      puse.add(x.id);
      return [nou.get(`${fel}:${x.id}`)];
    });
    for (const [k, x] of nou) if (k.startsWith(`${fel}:`) && !puse.has(x.id)) rezultat.push(x);
    const text = JSON.stringify(rezultat);
    if (text === JSON.stringify(lista)) continue;
    if (fel === 'j') scrieJurnal(m, text, lista, rezultat);
    else scrie(m, cheie, text);
    schimbat = true;
  }
  for (const [k, cheie] of Object.values(SINGURE)) {
    const d = nou.get(k);
    if (!d || canonic(d) === canonic(vechi.dupaCheie.get(k))) continue;
    scrie(m, cheie, JSON.stringify(d));
    schimbat = true;
  }
  return schimbat;
}

// ───────────── Cererile ─────────────

export interface Optiuni {
  memorie: Memorie;
  fetch?: typeof fetch;
  adresa?: string;
  /** Milisecunde până se renunță la o cerere */
  rabdare?: number;
  /** Ca două taburi să nu sincronizeze deodată; implicit navigator.locks, când memoria e chiar localStorage */
  lacat?: Pick<LockManager, 'request'> | null;
}

/** Limitele serverului (functions/api/sync.ts), puțin mai jos pentru cerere, ca să încapă și ambalajul */
const MAX_TRIMISE = 100;
const MAX_DATE = 65_536;
const MAX_PACHET = 240_000;

async function cere(o: Optiuni, metoda: 'PUT' | 'POST' | 'DELETE', autentificare: string, corp?: unknown): Promise<any> {
  const oprire = new AbortController();
  const ceas = setTimeout(() => oprire.abort(), o.rabdare ?? 20_000);
  let status: number, tip: string, text: string;
  try {
    const r = await (o.fetch ?? fetch)(o.adresa ?? '/api/sync', {
      method: metoda,
      headers: { Authorization: `Bearer ${autentificare}`, ...(corp ? { 'Content-Type': 'application/json' } : {}) },
      body: corp ? JSON.stringify(corp) : undefined,
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: oprire.signal,
    });
    status = r.status;
    tip = r.headers.get('Content-Type') ?? '';
    text = await r.text();
  } catch {
    throw new Esec('fara-retea');
  } finally {
    clearTimeout(ceas);
  }
  // Fără funcția de pe server, site-ul poate răspunde cu o pagină HTML și status 200
  let j: any;
  try { j = /\bjson\b/i.test(tip) ? JSON.parse(text) : null; } catch { /* rămâne nedefinit */ }
  if (j?.v !== 1) throw new Esec(status >= 500 ? 'server' : 'raspuns-ciudat');
  if (status === 200) return j;
  if (status === 409 && j.eroare === 'cursor') return j;
  if (status === 410) throw new Esec('cod-sters');
  if (status === 404 && j.eroare === 'cod-necunoscut') throw new Esec('cod-necunoscut');
  if (status === 429) throw new Esec(j.eroare === 'coduri-retea' || j.eroare === 'coduri-site' ? j.eroare : 'prea-des');
  throw new Esec(status >= 500 ? 'server' : 'raspuns-ciudat');
}

const eRaspuns = (r: any) => Number.isSafeInteger(r.cursor) && typeof r.epoca === 'string' && typeof r.maiSunt === 'boolean'
  && Array.isArray(r.inregistrari) && r.inregistrari.every((x: any) => typeof x?.id === 'string' && Number.isSafeInteger(x.rev) && typeof x.date === 'string')
  && Array.isArray(r.acceptate) && r.acceptate.every((x: any) => typeof x?.id === 'string' && Number.isSafeInteger(x.rev));

async function incearca<T extends object>(f: () => Promise<T>): Promise<({ ok: true } & T) | { ok: false; motiv: Motiv }> {
  try {
    if (!globalThis.crypto?.subtle) throw new Esec('fara-criptare'); // pe http, în afară de localhost
    return { ok: true, ...(await f()) };
  } catch (e) {
    if (e instanceof Esec) return { ok: false, motiv: e.motiv };
    throw e;
  }
}

// ───────────── Ce folosesc ecranele ─────────────

/** Un cod nou. Dacă răspunsul se pierde, următoarea încercare folosește același cod. */
export const creeaza = (o: Optiuni) => incearca(async () => {
  const s = stareDin(citeste(o.memorie, CHEIE_STARE));
  if (s && !s.oprit && !s.inCreare) throw new Esec('deja-legat');
  const cod = s?.inCreare ? s.cod! : genereazaCod();
  const noua: Stare = { v: VERSIUNE_STARE, cod, cursor: 0, harta: {}, inCreare: true };
  scrie(o.memorie, CHEIE_STARE, JSON.stringify(noua));
  await cere(o, 'PUT', (await deriva(cod)).autentificare);
  delete noua.inCreare;
  scrie(o.memorie, CHEIE_STARE, JSON.stringify(noua));
  return { cod };
});

/** Leagă dispozitivul de un cod care există deja. Nu creează nimic: un cod greșit e spus ca atare. */
export const leaga = (o: Optiuni, text: string) => incearca(async () => {
  const cod = citesteCod(text);
  if (!cod) throw new Esec('cod-gresit');
  const s = stareDin(citeste(o.memorie, CHEIE_STARE));
  if (s && !s.oprit && !s.inCreare) {
    if (s.cod === cod) return { cod };
    throw new Esec('deja-legat');
  }
  await cere(o, 'POST', (await deriva(cod)).autentificare, { cursor: 0, trimise: [] });
  scrie(o.memorie, CHEIE_STARE, JSON.stringify({ v: VERSIUNE_STARE, cod, cursor: 0, harta: {} } satisfies Stare));
  return { cod };
});

/** Șterge tot de pe server, pentru toate dispozitivele. Ce e în memoria fiecăruia rămâne. */
export const stergeDePeServer = (o: Optiuni) => incearca(async () => {
  const s = stareDin(citeste(o.memorie, CHEIE_STARE));
  if (!s?.cod) throw new Esec('fara-cod');
  try {
    await cere(o, 'DELETE', (await deriva(s.cod)).autentificare);
  } catch (e) {
    if (!(e instanceof Esec && (e.motiv === 'cod-sters' || e.motiv === 'cod-necunoscut'))) throw e;
  }
  deconecteaza(o.memorie);
  return {};
});

export interface Bilant {
  /** S-a scris ceva în memorie: ecranul trebuie redesenat */
  schimbat: boolean;
  primite: number;
  trimise: number;
  /** Notițe prea lungi ca să încapă pe server; rămân doar aici */
  preaMari: string[];
}

/**
 * Trage ce e nou, unește, trimite ce s-a schimbat aici. Se poate opri oriunde și relua: starea se scrie
 * abia după date, iar ce se repetă nu schimbă nimic.
 */
export async function sincronizeaza(o: Optiuni): Promise<(Bilant & { ok: true }) | (Partial<Bilant> & { ok: false; motiv: Motiv })> {
  const bilant: Bilant = { schimbat: false, primite: 0, trimise: 0, preaMari: [] };
  const ruleaza = async () => {
    const r = await incearca(async () => { await tura(o, bilant); return {}; });
    return { ...bilant, preaMari: bilant.preaMari.map((k) => k.slice(2)), ...r };
  };
  let lacat = o.lacat;
  if (lacat === undefined) {
    try { lacat = o.memorie === globalThis.localStorage ? globalThis.navigator?.locks : null; } catch { lacat = null; }
  }
  if (!lacat) return ruleaza();
  return lacat.request('sincronizare', { ifAvailable: true }, async (l) => (l ? ruleaza() : { ok: false, motiv: 'in-curs' }));
}

/** Pagini de 200 și loturi de 100: destul pentru cel mai mare cont, dar o buclă greșită tot se oprește */
const MAX_TURE = 500;

async function tura(o: Optiuni, bilant: Bilant): Promise<void> {
  const m = o.memorie;
  let chei: Chei | undefined, codCurent: string | undefined;
  let laZi = false;
  let refuz: Motiv | undefined;
  let reluat = false;

  for (let i = 0; i < MAX_TURE; i++) {
    // De la capăt în fiecare tură: între timp poate a scris alt tab
    let brut = citeste(m, CHEIE_STARE);
    const s = stareDin(brut);
    if (!s) throw new Esec(i ? 'oprit' : 'fara-cod');
    if (s.oprit) throw new Esec('cod-sters');
    if (codCurent && s.cod !== codCurent) throw new Esec('oprit');
    codCurent = s.cod!;
    chei ??= await deriva(codCurent);
    const pastreaza = () => { brut = JSON.stringify(s); scrie(m, CHEIE_STARE, brut); };

    try {
      if (s.inCreare) {
        await cere(o, 'PUT', chei.autentificare);
        if (citeste(m, CHEIE_STARE) !== brut) continue;
        delete s.inCreare;
        pastreaza();
      }

      const local = citesteLocal(m).dupaCheie;
      // O înregistrare știută de server, dar dispărută de aici (memorie golită pe jumătate): se cere tot din nou
      const pierdute = Object.keys(s.harta).filter((k) => !k.startsWith('x:') && s.harta[k][1] && !local.has(k));
      if (pierdute.length) {
        for (const k of pierdute) delete s.harta[k];
        s.cursor = 0;
        laZi = false;
      }

      const schimbate = refuz ? [] : [...local].filter(([k, d]) => s.harta[k]?.[1] !== amprenta(canonic(d)));
      const deTrimis: { cheie: string; id: string; d: any; baza: number; date: string }[] = [];
      // Întâi se trage tot la un dispozitiv nou (altfel s-ar trimite degeaba ce are deja serverul) și după un
      // răspuns pierdut (altfel s-ar uita ce plecase, iar textul nostru vechi ar părea scris de altcineva)
      if (laZi || (s.cursor > 0 && !schimbate.some(([k]) => s.harta[k]?.[4] !== undefined))) {
        let marime = 0;
        for (const [cheie, d] of schimbate) {
          if (deTrimis.length === MAX_TRIMISE || bilant.preaMari.includes(cheie)) continue;
          const id = await ascundeId(chei, cheie);
          const date = await cripteaza(chei, id, { t: cheie[0], d });
          if (date.length > MAX_DATE) { bilant.preaMari.push(cheie); continue; }
          if (marime + date.length + 80 > MAX_PACHET) break;
          marime += date.length + 80;
          deTrimis.push({ cheie, id, d, date, baza: Math.max(s.harta[cheie]?.[0] ?? 0, s.harta[`x:${id}`]?.[0] ?? 0) });
        }
      }
      if (laZi && !deTrimis.length) {
        if (refuz) throw new Esec(refuz);
        return;
      }

      // Se notează ce pleacă: dacă răspunsul se pierde, varianta de pe server e recunoscută ca a noastră
      const note = deTrimis.filter((t) => t.cheie[0] === 'n');
      if (note.length) {
        if (citeste(m, CHEIE_STARE) !== brut) continue;
        for (const t of note) {
          const loc = s.harta[t.cheie] ?? [0, ''];
          s.harta[t.cheie] = [loc[0], loc[1], loc[2] ?? '', loc[3] ?? 0, scrisul(t.d)];
        }
        pastreaza();
      }

      const r = await cere(o, 'POST', chei.autentificare, {
        cursor: s.cursor, trimise: deTrimis.map(({ id, baza, date }) => ({ id, baza, date })),
      });
      if (r.eroare !== 'cursor' && !eRaspuns(r)) throw new Esec('raspuns-ciudat');
      if (r.eroare === 'cursor' || (s.epoca ?? r.epoca) !== r.epoca) {
        // Serverul a fost dat înapoi dintr-o copie: ce știam despre el nu mai e adevărat
        if (reluat) throw new Esec('raspuns-ciudat');
        if (citeste(m, CHEIE_STARE) !== brut) continue;
        reluat = true;
        laZi = false;
        s.cursor = 0;
        s.harta = {};
        s.epoca = r.epoca; // la „cursor” nu vine: se ia din răspunsul următor
        pastreaza();
        continue;
      }
      const primite: { id: string; rev: number; plic: any }[] = [];
      for (const { id, rev, date } of r.inregistrari) primite.push({ id, rev, plic: await decripteaza(chei, id, date) });

      // De aici nu mai e niciun `await`: ce s-a scris între timp se citește acum și se unește
      if (citeste(m, CHEIE_STARE) !== brut) continue;
      const acum = citesteLocal(m);
      const nou = new Map(acum.dupaCheie);
      for (const { id, rev, plic } of primite) {
        const fel = plic?.t as Fel;
        if (!Object.hasOwn(FELURI, fel) || !FELURI[fel](plic.d)) { s.harta[`x:${id}`] = [rev, '']; continue; }
        const cheie = cheiaLui(fel, plic.d);
        const aici = nou.get(cheie);
        const loc = s.harta[cheie];
        nou.set(cheie, aici ? uneste(fel, aici, plic.d, loc, timp(r.acum), nou) : plic.d);
        s.harta[cheie] = locul(rev, fel, plic.d);
      }
      const dupaId = new Map(deTrimis.map((t) => [t.id, t]));
      for (const { id, rev } of r.acceptate) {
        const t = dupaId.get(id);
        if (!t || (s.harta[t.cheie]?.[0] ?? 0) > rev) continue;
        s.harta[t.cheie] = locul(rev, t.cheie[0], t.d);
        delete s.harta[`x:${id}`];
      }
      if (scrieLocal(m, acum, nou)) bilant.schimbat = true;
      s.cursor = r.cursor;
      s.epoca = r.epoca;
      pastreaza();

      bilant.primite += primite.length;
      bilant.trimise += r.acceptate.length;
      laZi = !r.maiSunt;
      if (r.refuz) refuz = r.refuz === 'plin' ? 'plin' : r.refuz === 'cont' ? 'limita-cont' : r.refuz === 'retea' ? 'limita-retea' : 'limita-site';
      else if (laZi && deTrimis.length && !r.acceptate.length && !primite.length) {
        // Serverul refuză bazele noastre, dar n-are nimic nou de dat: o singură dată, totul de la capăt
        if (reluat) throw new Esec('raspuns-ciudat');
        reluat = true;
        laZi = false;
        s.cursor = 0;
        pastreaza();
      }
    } catch (e) {
      if (e instanceof Esec && e.motiv === 'cod-sters' && stareDin(citeste(m, CHEIE_STARE))?.cod === codCurent) {
        // Se ține minte, ca aplicația să nu mai întrebe și să nu recreeze contul
        try { m.setItem(CHEIE_STARE, JSON.stringify({ v: VERSIUNE_STARE, cursor: 0, harta: {}, oprit: true } satisfies Stare)); } catch { /* data viitoare */ }
      }
      throw e;
    }
  }
  throw new Esec('raspuns-ciudat');
}

function uneste(fel: Fel, aici: any, server: any, loc: Loc | undefined, acumServer: number, nou: Map<string, any>): any {
  if (fel === 'j') return unesteIntrare(aici, server);
  if (eSingur(fel)) {
    if (loc && loc[1] === amprenta(canonic(aici))) return server;
    return unesteUltima(aici, server, (acumServer || Date.now()) + 300_000);
  }
  // Varianta de pe server e chiar cea trimisă de aici data trecută: scrisul de acum vine după ea
  const baza = loc?.[4] !== undefined && loc[4] === scrisul(server) ? loc[4] : loc?.[2];
  const [rezultat, copie] = rezolvaNotita(aici, server, baza || undefined, loc?.[3]);
  if (copie) {
    const cheie = `n:${copie.id}`;
    nou.set(cheie, nou.has(cheie) ? unesteNotita(nou.get(cheie), copie) : copie);
  }
  return rezultat;
}
