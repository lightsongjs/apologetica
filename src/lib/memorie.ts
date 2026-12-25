/** localStorage care nu aruncă: memoria plină sau blocată nu oprește pagina, doar nu ține minte. */
export function tine(cheie: string, valoare: string) {
  try { localStorage.setItem(cheie, valoare); } catch { /* plină sau blocată */ }
}
export function tinut(cheie: string): string | null {
  try { return localStorage.getItem(cheie); } catch { return null; }
}
