/** Ce scriu ecranele despre sincronizare, și golirea unui dispozitiv. */
import type { Motiv } from './sincronizare';
import { codul, mersul } from './sincronizare-auto';
import { altaZi, ziua } from './citirea-ui';

/** „acum”, „azi, la 21:40”, „ieri, la 9:05”, „12 ianuarie, la 7:30” */
export function candva(ms: number, acum = Date.now()): string {
  if (Math.abs(acum - ms) < MINUT) return 'acum';
  const zi = (n: number) => new Date(n).toLocaleDateString('sv');
  const azi = zi(acum), data = zi(ms);
  const ora = new Date(ms).toLocaleTimeString('ro', { hour: 'numeric', minute: '2-digit' });
  return `${data === azi ? 'azi' : data === altaZi(azi, -1) ? 'ieri' : ziua(data, azi)}, la ${ora}`;
}
const MINUT = 60_000;

const NESALVAT = 'Memoria browserului e plină sau blocată, așa că nu s-a putut salva.';
/** De ce n-a mers, pe înțelesul cititorului */
export const DE_CE: Record<Motiv, string> = {
  'fara-cod': 'Dispozitivul ăsta nu mai are niciun cod.',
  'cod-gresit': 'Codul are 16 litere și cifre. Verifică dacă l-ai scris întreg.',
  'deja-legat': 'Dispozitivul ăsta e deja conectat.',
  'cod-necunoscut': 'Serverul nu cunoaște codul ăsta. Verifică-l literă cu literă pe dispozitivul unde l-ai creat.',
  'cod-sters': 'Codul ăsta a fost șters de pe server și nu mai merge.',
  'fara-retea': 'Nu e internet, sau serverul nu răspunde.',
  'raspuns-ciudat': 'Serverul nu e gata pentru sincronizare.',
  server: 'Serverul nu e gata pentru sincronizare.',
  'prea-des': 'Din rețeaua ta s-au făcut azi prea multe sincronizări. Continuă singură mâine, sau acum, dacă treci pe altă rețea.',
  'coduri-retea': 'Din rețeaua ta s-au creat azi prea multe coduri, poate de alți oameni. Treci de pe datele mobile pe Wi-Fi sau invers, ori încearcă mâine. Dacă ai deja un cod pe alt dispozitiv, scrie-l pe acela.',
  'coduri-site': 'Azi s-au creat prea multe coduri pe site. Încearcă mâine. Dacă ai deja un cod pe alt dispozitiv, scrie-l pe acela.',
  'limita-cont': 'Ai trimis cât se poate într-o zi. Restul e în siguranță aici și pleacă singur zilele următoare.',
  'limita-retea': 'Din rețeaua ta s-a trimis azi cât se poate. Restul e în siguranță aici și pleacă singur mâine, sau acum, dacă treci pe altă rețea.',
  'limita-site': 'Serverul a primit azi cât poate de la toți cititorii. Ce n-a plecat e în siguranță aici și pleacă singur mâine.',
  plin: 'Pe server nu mai e loc pentru codul ăsta.',
  'memorie-plina': NESALVAT,
  'memorie-blocata': NESALVAT,
  'fara-criptare': 'Browserul ăsta nu poate cripta datele, deci nu le trimite.',
  'aplicatie-veche': 'Pe alt dispozitiv e o versiune mai nouă a aplicației. Închide aplicația de aici și deschide-o din nou.',
  'in-curs': 'Se sincronizează chiar acum, în altă filă.',
  oprit: 'Dispozitivul s-a deconectat între timp.',
};

/** Nu trec de la sine: trebuie făcut ceva */
const DE_REZOLVAT: Motiv[] = ['plin', 'memorie-plina', 'aplicatie-veche', 'cod-necunoscut'];

/** Rândul din Citirea ta. O problemă trecătoare nu se arată aici decât după câteva zile. */
export function peScurt(): string {
  const s = codul(), m = mersul();
  if (!s) return 'Citirile și notițele, și pe alt dispozitiv';
  if (s.oprit) return 'Istoricul de pe server a fost șters';
  if (s.inCreare) return 'Codul nu e gata încă';
  const vechi = Date.now() - (m.reusit ?? 0) > 3 * 24 * 60 * MINUT;
  if (m.motiv && (vechi || DE_REZOLVAT.includes(m.motiv))) return 'Sincronizarea s-a oprit. Vezi de ce';
  return m.reusit ? `Sincronizat ${candva(m.reusit)}` : 'Se sincronizează';
}

/**
 * Șterge de pe dispozitiv citirile, notițele, începutul ales și urmele lor. Se cheamă numai după deconectare:
 * nu lasă semne de ștergere, deci celelalte dispozitive nu pierd nimic.
 */
export function golesteDispozitivul() {
  const ale = /^(jurnal|citite|notite|ultima-citire|inceput-citire|pwa-last-path|pwa-scroll-path|pwa-scroll-y)$|^notite-ciorne$|^(jurnal|notite)-stricate-/;
  for (const cheie of Object.keys(localStorage)) if (ale.test(cheie)) localStorage.removeItem(cheie);
  for (const cheie of ['stea-noua', 'ciorna-vazuta', 'pwa-reluat']) sessionStorage.removeItem(cheie);
  for (const e of ['date-aduse', 'notite-schimbate']) window.dispatchEvent(new Event(e));
}
