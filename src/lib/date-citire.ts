/** Doar la build: cărțile și cuvintele pe capitole, strânse pentru pagină (vezi citirea-ui.ts). */
import { BOOKS_METADATA } from './bible-books';
import { cuvinteCapitole } from './cuvinte-capitole';
import type { RandCarte } from './citirea-ui';

export function dateCitire(): RandCarte[] {
  const cuvinte = cuvinteCapitole();
  return (['VT', 'NT'] as const).flatMap((t) =>
    BOOKS_METADATA[t].map((b): RandCarte => [
      b.slug,
      b.name_ro,
      t,
      b.slug === 'psalmi' ? b.chapters : Array.from({ length: b.chapters }, (_, i) => cuvinte[`${b.slug}/${i + 1}`]),
    ]));
}
