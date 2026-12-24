/**
 * Căutarea din paginile de listă: arată doar .item-card al căror data-cauta conține textul,
 * fără să țină cont de diacritice. Grupurile (.grup) rămase goale se ascund.
 */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

export function pornesteFiltrul() {
  const input = document.getElementById('search-input') as HTMLInputElement;
  const sterge = document.getElementById('search-clear')!;
  const fara = document.getElementById('no-results')!;
  const carduri = [...document.querySelectorAll<HTMLElement>('.item-card')].map((el) => ({ el, text: norm(el.dataset.cauta!) }));
  const grupuri = document.querySelectorAll<HTMLElement>('.grup');

  function filtreaza() {
    const q = norm(input.value.trim());
    let gasite = 0;
    for (const { el, text } of carduri) {
      el.hidden = !text.includes(q);
      if (!el.hidden) gasite++;
    }
    grupuri.forEach((g) => { g.hidden = !g.querySelector('.item-card:not([hidden])'); });
    sterge.classList.toggle('hidden', !input.value);
    fara.classList.toggle('hidden', gasite > 0);
  }

  input.addEventListener('input', filtreaza);
  sterge.addEventListener('click', () => { input.value = ''; filtreaza(); input.focus(); });
}
