/**
 * Citirea de fiecare zi: cele patru Evanghelii pe rând, un capitol pe zi, de la
 * 1 ianuarie. Pentru fiecare capitol e ales versetul care se arată pe prima pagină;
 * aici stă doar numărul lui, textul se ia din src/content/biblia la build.
 */
export const VERSETE_EVANGHELII: Record<string, number[]> = {
  matei: [21, 10, 17, 4, 14, 21, 7, 8, 13, 31, 28, 50, 44, 27, 28, 16, 2, 20, 14, 28, 22, 39, 12, 35, 40, 41, 54, 20],
  marcu: [17, 17, 35, 39, 36, 50, 37, 34, 24, 27, 24, 31, 31, 38, 39, 6],
  luca: [38, 11, 6, 4, 32, 36, 47, 50, 23, 27, 9, 32, 24, 11, 7, 10, 19, 13, 10, 38, 19, 42, 43, 32],
  ioan: [5, 5, 16, 14, 24, 35, 37, 12, 25, 11, 25, 46, 34, 27, 5, 33, 21, 37, 30, 29, 17],
};

export const CITIRI = Object.entries(VERSETE_EVANGHELII).flatMap(([carte, versete]) =>
  versete.map((verset, i) => ({ carte, capitol: i + 1, verset })),
);
