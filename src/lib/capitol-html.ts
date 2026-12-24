/** Un capitol, gata de citit. Același HTML la build și la capitolele încărcate din mers. */
export interface CapitolDate {
  bookSlug: string;
  chapterNum: number;
  pericopes: {
    title: string;
    versesStart: number;
    versesEnd: number;
    rangeLabel: string | null;
    versesHtml: string;
  }[];
}

/** Cărțile de poezie se citesc verset cu verset, nu în paragraf. */
const POEZIE = new Set(['psalmi', 'pilde', 'cantari', 'plangeri']);

export function numeCapitol(bookSlug: string, n: number): string {
  return bookSlug === 'psalmi' ? `Psalmul ${n}` : `Capitolul ${n}`;
}

export function capitolHtml({ bookSlug, chapterNum, pericopes }: CapitolDate): string {
  const nume = numeCapitol(bookSlug, chapterNum);
  const sectiuni = pericopes
    .map((p) => {
      const interval = p.rangeLabel || (p.versesStart === p.versesEnd ? p.versesStart : `${p.versesStart}–${p.versesEnd}`);
      return `<section class="pericopa" data-chapter="${chapterNum}">
        ${p.title === nume ? '' : `<h3>${p.title} <span>${interval}</span></h3>`}
        <div class="versete">${p.versesHtml}</div>
      </section>`;
    })
    .join('');

  return `<article class="capitol${POEZIE.has(bookSlug) ? ' poezie' : ''}">
    <h2 class="titlu" data-chapter-marker="${chapterNum}">${nume}</h2>
    ${sectiuni}
    <button type="button" class="am-citit" data-cheie="${bookSlug}/${chapterNum}" aria-pressed="false" disabled>
      <span class="stea" aria-hidden="true"></span>
      <span class="am-citit-text">Am citit</span>
      <span class="am-citit-nota">Apasă ca să aprinzi steaua</span>
    </button>
    <a class="spre-citirea" href="/biblia/citirea/">Citirea ta</a>
  </article>`;
}
