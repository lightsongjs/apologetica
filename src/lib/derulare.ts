/**
 * Derularea automată din pagina de capitol, adusă din proiectul Canon
 * (canon/src/lib/reader-autoscroll.mjs): aceleași 10 viteze, în pixeli pe secundă pentru
 * un rând de 28px. Se înmulțesc cu înălțimea reală a rândului, deci ritmul în rânduri pe
 * minut rămâne același când mărești textul.
 */
import { tine, tinut } from './memorie';

export const VITEZE = [5, 7, 9, 12, 15, 19, 24, 30, 38, 48];
const RAND_DE_BAZA = 28;

export function treapta(valoare: string | number | null): number {
  const n = Math.round(Number(valoare));
  return valoare === null || valoare === '' || !Number.isFinite(n) ? 4 : Math.min(VITEZE.length, Math.max(1, n));
}

/** Pasul unui cadru. Pauzele lungi (filă în fundal) sunt plafonate, ca textul să nu sară. */
export function pas(nivel: number, inaltimeRand: number, ms: number): number {
  return (VITEZE[treapta(nivel) - 1] * (inaltimeRand / RAND_DE_BAZA) * Math.min(Math.max(0, ms), 100)) / 1000;
}

/** `opriri`: steaua de la sfârșitul fiecărui capitol, unde derularea stă dacă nu i se cere să continue. */
export function pregatesteDerularea(continut: HTMLElement, opriri: () => HTMLElement[]) {
  const el = (id: string) => document.getElementById(id) as HTMLButtonElement;
  const pastila = el('derulare');
  const html = document.documentElement;

  let nivel = treapta(tinut('derulare-viteza'));
  let continua = tinut('derulare-continua') === '1';
  let pornita = false;
  let cadru = 0;
  let ultimul = 0;
  let pozitie = 0; // cu zecimale; vezi `muta`
  let asteapta = 0;
  let deget = false;
  let oprire: HTMLElement | undefined;
  let ecran: any = null;

  function arata() {
    pastila.hidden = !pornita;
    html.classList.toggle('derulare', pornita);
    el('derulare-nivel').textContent = String(nivel);
    el('derulare-incet').disabled = nivel <= 1;
    el('derulare-repede').disabled = nivel >= VITEZE.length;
    el('derulare-continua').setAttribute('aria-pressed', String(continua));
  }

  async function tineEcranul(da: boolean) {
    try {
      if (da && !ecran && 'wakeLock' in navigator) {
        ecran = await (navigator as any).wakeLock.request('screen');
        ecran.addEventListener('release', () => { ecran = null; });
        if (!pornita) await ecran?.release();
      } else if (!da && ecran) await ecran.release();
    } catch { /* fără Wake Lock ecranul se stinge ca de obicei */ }
  }

  const mijloc = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
  const urmatoarea = () => opriri().find((e) => mijloc(e) > window.innerHeight * 0.6);

  /**
   * Browserul derulează doar cu pixeli întregi: la viteze mici textul ar sta și ar sări de vreo 14 ori pe secundă.
   * Partea de sub un pixel o duce `transform`, în același cadru, deci textul urcă puțin la fiecare imagine.
   */
  function muta() {
    const intreg = Math.floor(pozitie);
    if (window.scrollY !== intreg) window.scrollTo(0, intreg);
    continut.style.transform = `translate3d(0, ${intreg - pozitie}px, 0)`;
  }

  function pasul(acum: number) {
    if (!pornita) return;
    const trecut = ultimul ? acum - ultimul : 0;
    ultimul = acum;
    // Mișcată cu mâna (deget, rotiță): continuă de acolo
    if (Math.abs(window.scrollY - Math.floor(pozitie)) > 2) {
      pozitie = window.scrollY + (pozitie % 1); // cu tot cu fracțiune: textul nu tresare sub deget
      oprire = urmatoarea();
    }
    if (!deget && acum >= asteapta && !html.classList.contains('selectie')) { // pauză cât selectezi sau scrii
      const capat = html.scrollHeight - window.innerHeight;
      oprire ??= urmatoarea();
      if ((!continua && oprire && mijloc(oprire) <= window.innerHeight * 0.55) || pozitie >= capat - 1) return opreste();
      const rand = parseFloat(getComputedStyle(continut.querySelector('.versete')!).lineHeight);
      pozitie = Math.min(capat, pozitie + pas(nivel, rand, trecut));
      muta();
    }
    cadru = requestAnimationFrame(pasul);
  }

  function porneste() {
    pornita = true;
    ultimul = asteapta = 0;
    pozitie = window.scrollY;
    oprire = urmatoarea();
    arata();
    tineEcranul(true);
    cadru = requestAnimationFrame(pasul);
  }

  function opreste() {
    if (!pornita) return;
    pornita = false;
    cancelAnimationFrame(cadru);
    continut.style.transform = '';
    html.classList.remove('citire-jos');
    arata();
    tineEcranul(false);
  }

  function schimba(directie: number) {
    nivel = treapta(nivel + directie);
    tine('derulare-viteza', String(nivel));
    arata();
  }

  el('derulare-porneste').addEventListener('click', porneste);
  el('derulare-opreste').addEventListener('click', opreste);
  el('derulare-incet').addEventListener('click', () => schimba(-1));
  el('derulare-repede').addEventListener('click', () => schimba(1));
  el('derulare-continua').addEventListener('click', () => {
    continua = !continua;
    tine('derulare-continua', continua ? '1' : '0');
    oprire = urmatoarea();
    arata();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') opreste(); });

  // Degetul pe text pune pauză; după ce îl ridici, lasă textul să se așeze
  continut.addEventListener('touchstart', () => { deget = true; }, { passive: true });
  for (const tip of ['touchend', 'touchcancel'] as const) {
    continut.addEventListener(tip, () => { deget = false; asteapta = performance.now() + 600; }, { passive: true });
  }
  // Browserul eliberează ecranul când pleci din filă
  document.addEventListener('visibilitychange', () => { if (pornita && !document.hidden) tineEcranul(true); });
  window.addEventListener('pagehide', opreste);
  arata();
  el('derulare-porneste').disabled = false;
}
