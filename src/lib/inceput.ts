/** Ziua de la care se numără citirea, aleasă de cititor. Nealeasă, stricată sau cu memoria blocată: START. */
import { START } from './plan-citire';

const CHEIE = 'inceput-citire';

/** O zi care chiar există, din 2000 încoace: un an scris pe jumătate („0026”) nu e o alegere. */
export const eZi = (d: unknown): d is string =>
  typeof d === 'string' && /^[2-9]\d{3}-\d\d-\d\d$/.test(d)
  && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

const scris = () => JSON.parse(localStorage.getItem(CHEIE) ?? 'null') as { data?: unknown; la?: unknown } | null;

/** Se citește din nou la fiecare desenare: o poate schimba altă filă sau alt dispozitiv. */
export function inceput(): string {
  try {
    const data = scris()?.data;
    return eZi(data) ? data : START;
  } catch { return START; }
}

/** Întoarce false dacă memoria n-a primit-o. Jurnalul nu se atinge. */
export function puneInceput(data: string): boolean {
  let inainte = NaN;
  try { inainte = Date.parse(String(scris()?.la)); } catch { /* stricat: se scrie peste */ }
  // Mereu după alegerea dinainte, și cu ceasul dat înapoi: la sincronizare câștigă ultima
  const la = Math.max(Date.now(), (inainte || 0) + 1);
  try {
    localStorage.setItem(CHEIE, JSON.stringify({ data, la: new Date(la).toISOString() }));
  } catch { return false; }
  window.dispatchEvent(new Event('inceput-schimbat'));
  return true;
}
