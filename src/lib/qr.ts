/**
 * Cod QR făcut pe dispozitiv (ISO 18004): octeți, corecție M, versiunile 1–6, adică până la 106 octeți.
 * Destul pentru adresa cu codul personal, care nu trebuie să ajungă la un serviciu din afară.
 */

/** Pe versiuni: octeții de corecție ai unui bloc, câte blocuri, octeții de date ai unui bloc */
const VERSIUNI = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]];

/** Înmulțirea în GF(256), polinomul 0x11d */
function inmulteste(a: number, b: number): number {
  let r = 0;
  for (; b; b >>= 1, a = (a << 1) ^ (a & 128 ? 0x11d : 0)) if (b & 1) r ^= a;
  return r;
}

/** Octeții de corecție Reed–Solomon */
function corectie(date: number[], cati: number): number[] {
  let generator = [1];
  for (let i = 0, radacina = 1; i < cati; i++, radacina = inmulteste(radacina, 2)) {
    const nou = [...generator, 0];
    generator.forEach((g, k) => { nou[k + 1] ^= inmulteste(g, radacina); });
    generator = nou;
  }
  const rest = [...date, ...Array(cati).fill(0)];
  date.forEach((_, i) => {
    const f = rest[i];
    generator.forEach((g, k) => { rest[i + k] ^= inmulteste(g, f); });
  });
  return rest.slice(date.length);
}

const MASTI = [
  (x: number, y: number) => (x + y) % 2, (_: number, y: number) => y % 2, (x: number) => x % 3, (x: number, y: number) => (x + y) % 3,
  (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3),
  (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

/** Cât de greu se citește: șiruri lungi de aceeași culoare, pătrate pline, modele ca în colțuri, dezechilibru */
function penalizare(m: boolean[][]): number {
  const n = m.length;
  let p = 0;
  for (const linii of [m, m[0].map((_, x) => m.map((rand) => rand[x]))]) {
    for (const linie of linii) {
      const s = linie.map(Number).join('');
      for (const sir of s.match(/0{5,}|1{5,}/g) ?? []) p += sir.length - 2;
      p += 40 * (s.match(/(?=00001011101|10111010000)/g) ?? []).length;
    }
  }
  for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) if (m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
  const pline = m.flat().filter(Boolean).length / (n * n);
  return p + 10 * Math.floor(Math.abs(pline - 0.5) * 20);
}

/** Pătratele, pe rânduri; true = închis */
export function qr(text: string): boolean[][] {
  const octeti = [...new TextEncoder().encode(text)];
  const v = VERSIUNI.findIndex(([, blocuri, date]) => octeti.length <= blocuri * date - 2) + 1;
  if (!v) throw new RangeError('Text prea lung pentru codul QR');
  const [deCorectie, blocuri, pe] = VERSIUNI[v - 1];

  // Antetul (octeți, lungimea), textul, terminatorul, umplutura
  const biti = `0100${[octeti.length, ...octeti].map((o) => o.toString(2).padStart(8, '0')).join('')}0000`;
  const date = biti.match(/.{8}/g)!.map((b) => parseInt(b, 2));
  for (let i = 0; date.length < blocuri * pe; i++) date.push(i % 2 ? 0x11 : 0xec);

  // Blocurile se împletesc: întâi datele, apoi corecția
  const b = Array.from({ length: blocuri }, (_, i) => date.slice(i * pe, (i + 1) * pe));
  const c = b.map((x) => corectie(x, deCorectie));
  const impletite = [b, c].flatMap((g) => g[0].flatMap((_, i) => g.map((x) => x[i])));

  const n = 17 + 4 * v;
  const m = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const ocupat = m.map((rand) => [...rand]);
  const pune = (x: number, y: number, plin: boolean) => {
    if (x < 0 || y < 0 || x >= n || y >= n) return;
    m[y][x] = plin;
    ocupat[y][x] = true;
  };
  const patrat = (cx: number, cy: number, raza: number, gol: number[]) => {
    for (let y = -raza; y <= raza; y++) for (let x = -raza; x <= raza; x++) pune(cx + x, cy + y, !gol.includes(Math.max(Math.abs(x), Math.abs(y))));
  };
  for (let i = 0; i < n; i++) { pune(6, i, i % 2 === 0); pune(i, 6, i % 2 === 0); }
  for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]]) patrat(x, y, 4, [2, 4]);
  if (v > 1) patrat(n - 7, n - 7, 2, [1]);
  const format = (masca: number) => {
    let rest = masca; // corecția M are biții 00
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const f = ((masca << 10) | rest) ^ 0x5412;
    const bit = (i: number) => ((f >> i) & 1) === 1;
    for (let i = 0; i < 6; i++) pune(8, i, bit(i));
    pune(8, 7, bit(6)); pune(8, 8, bit(7)); pune(7, 8, bit(8));
    for (let i = 9; i < 15; i++) pune(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) pune(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) pune(8, n - 15 + i, bit(i));
    pune(8, n - 8, true);
  };
  format(0); // ține locul

  // Datele, în zigzag de la dreapta la stânga, pe câte două coloane
  let i = 0;
  for (let dr = n - 1; dr > 0; dr -= 2) {
    if (dr === 6) dr = 5;
    for (let k = 0; k < n; k++) {
      const y = ((dr + 1) & 2) === 0 ? n - 1 - k : k;
      for (const x of [dr, dr - 1]) {
        if (ocupat[y][x]) continue;
        m[y][x] = i < impletite.length * 8 && ((impletite[i >> 3] >> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }

  const mascheaza = (masca: number) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!ocupat[y][x] && MASTI[masca](x, y) === 0) m[y][x] = !m[y][x];
  };
  const note = MASTI.map((_, k) => { mascheaza(k); format(k); const p = penalizare(m); mascheaza(k); return p; });
  const buna = note.indexOf(Math.min(...note));
  mascheaza(buna);
  format(buna);
  return m;
}

/** Ca SVG: marginea liberă de 4 pătrate e deja în `cadru` */
export function qrSvg(text: string): { cadru: string; desen: string } {
  const m = qr(text);
  return {
    cadru: `-4 -4 ${m.length + 8} ${m.length + 8}`,
    desen: m.flatMap((rand, y) => rand.map((plin, x) => (plin ? `M${x} ${y}h1v1h-1z` : ''))).join(''),
  };
}
