import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  amprenta, arataCod, ascundeId, canonic, citesteCod, cripteaza, decripteaza, deriva, genereazaCod,
  rezolvaNotita, unesteJurnal, unesteNotite, unesteUltima,
} from '../src/lib/sincronizare';
import { dupaId, intrare, notita, ora, zaruri } from './ajutoare';

test('codul: 16 caractere fără litere confundabile, citit oricum ar fi scris', () => {
  for (let i = 0; i < 500; i++) {
    const cod = genereazaCod();
    assert.match(cod, /^[0-9A-HJKMNP-TV-Z]{16}$/);
    assert.equal(citesteCod(arataCod(cod)), cod);
  }
  const cod = 'K7QM4XTR9WBDHN2F';
  assert.equal(arataCod(cod), 'K7QM-4XTR-9WBD-HN2F');
  for (const scris of ['k7qm-4xtr-9wbd-hn2f', ' K7QM 4XTR 9WBD HN2F\n', 'K7QM–4XTR—9WBD‑HN2F', 'k7qm4xtr.9wbd/hn2f', 'Ｋ7QM4XTR9WBDHN2F']) assert.equal(citesteCod(scris), cod, scris);
  assert.equal(citesteCod('OIL0-1111-uuuu-VVVV'), '01101111VVVVVVVV');
  for (const gresit of ['', 'K7QM', cod + 'A', 'K7QM-4XTR-9WBD-HN2Ș', 'K7QM-4XTR-9WBD-HN2']) assert.equal(citesteCod(gresit), null, gresit);
});

test('criptarea: aceleași chei din același cod; alt cod, alt id sau un octet schimbat nu se citesc', async () => {
  const [a, b, alta] = await Promise.all([deriva('K7QM4XTR9WBDHN2F'), deriva('K7QM4XTR9WBDHN2F'), deriva('K7QM4XTR9WBDHN2G')]);
  assert.equal(a.autentificare, b.autentificare);
  assert.notEqual(a.autentificare, alta.autentificare);
  assert.match(a.autentificare, /^[\w-]{43}$/);
  const id = await ascundeId(a, 'j:m:ioan/1:2027-01-01');
  assert.match(id, /^[\w-]{22}$/);
  assert.equal(await ascundeId(b, 'j:m:ioan/1:2027-01-01'), id);

  const d = { t: 'n', d: notita('x', 'șțăîâ „text” 🙂', ora(1)) };
  const plic = await cripteaza(a, id, d);
  assert.deepEqual(await decripteaza(b, id, plic), d);
  assert.notEqual(await cripteaza(a, id, d), plic);
  assert.equal(await decripteaza(alta, id, plic), null);
  assert.equal(await decripteaza(a, id.slice(1) + 'x', plic), null);
  assert.equal(await decripteaza(a, id, plic.slice(0, 40) + (plic[40] === 'A' ? 'B' : 'A') + plic.slice(41)), null);
  assert.equal(await decripteaza(a, id, '%%%'), null);
  await assert.rejects(decripteaza(a, id, 'Ag' + plic.slice(2)), /aplicatie-veche/);
  // Lungimea nu trădează textul scurt
  assert.equal((await cripteaza(a, id, { a: 1 })).length, (await cripteaza(a, id, { a: 'x'.repeat(200) })).length);
});

test('unirea: comutativă, asociativă, idempotentă (3000 de cazuri la întâmplare)', () => {
  const z = zaruri(1);
  const ID = ['a', 'b', 'c', 'd'];
  const intrari = () => Array.from({ length: z.intreg(5) }, () => ({
    ...intrare(z.din(ID), z.intreg(3)), ...(z.r() < 0.3 ? { sters: true as const } : {}), ...(z.r() < 0.3 ? { nou: z.intreg(3) } : {}),
  }));
  const notite = () => Array.from({ length: z.intreg(5) }, () => notita(z.din(ID), z.din([undefined, 'x', 'y']), ora(z.intreg(3)), {
    ...(z.r() < 0.3 ? { sters: true } : {}), ...(z.r() < 0.3 ? { trimis: ora(z.intreg(3)) } : {}), ...(z.r() < 0.2 ? { culoare: z.intreg(2) } : {}),
  }) as any);
  const ultima = () => ({ cale: z.din(ID), nume: z.din(ID), ...(z.r() < 0.6 ? { la: ora(z.intreg(3)) } : {}) });
  const egal = (x: any, y: any) => assert.equal(canonic(Array.isArray(x) ? dupaId(x) : x), canonic(Array.isArray(y) ? dupaId(y) : y));
  const legi = <T>(u: (a: T, b: T) => T, fa: () => T, unu: (x: T) => T) => {
    for (let i = 0; i < 1000; i++) {
      const [a, b, c] = [unu(fa()), unu(fa()), unu(fa())];
      egal(u(a, b), u(b, a));
      egal(u(u(a, b), c), u(a, u(b, c)));
      egal(u(a, a), a);
      egal(u(u(a, b), b), u(a, b));
    }
  };
  legi(unesteJurnal, intrari, (l) => unesteJurnal(l, []));
  legi(unesteNotite, notite, (l) => unesteNotite(l, []));
  legi((a, b) => unesteUltima(a, b, Date.parse(ora(1))), ultima, (x) => x);
});

test('jurnalul: ștergerea câștigă, iar capitolul marcat din nou în aceeași zi rămâne', () => {
  const vechi = intrare('v'), nou = { ...vechi, id: 'n' };
  assert.deepEqual(unesteJurnal([vechi], [{ ...vechi, sters: true }, nou]), [{ ...vechi, sters: true }, nou]);
  assert.deepEqual(unesteJurnal([{ ...vechi, sters: true }, nou], [vechi]), [{ ...vechi, sters: true }, nou]);
});

test('notița scrisă în două locuri: rămân ambele texte, cu aceeași copie oriunde', () => {
  const baza = notita('a', 'vechi', ora(1)), scris = 'n';
  const b = amprenta(`${scris}vechi`);
  const aici = { ...baza, nota: 'telefon', modificat: ora(2) }, server = { ...baza, nota: 'laptop', modificat: ora(3), trimis: ora(1) };
  const [r, copie] = rezolvaNotita(aici, server, b);
  assert.deepEqual(r, server);
  assert.equal(copie!.nota, 'telefon');
  assert.match(copie!.id, /^a~/);
  const [r2, copie2] = rezolvaNotita(server, aici, b);
  assert.deepEqual([r2, copie2], [r, copie]);

  // Doar `trimis`: nu e conflict, iar scrisul de aici nu se pierde
  const trimisa = { ...baza, modificat: ora(5), trimis: ora(5) };
  const [r3, c3] = rezolvaNotita(aici, trimisa, b);
  assert.equal(c3, undefined);
  assert.equal(r3.nota, 'telefon');
  assert.ok(Date.parse(r3.modificat) > Date.parse(r3.trimis!), 'textul nou apare ca netrimis');
  assert.deepEqual(rezolvaNotita(baza, trimisa, b), [trimisa]);

  // Ștearsă acolo, rescrisă aici înainte: ștergerea câștigă, textul nevăzut de cel care a șters rămâne
  const stearsa = { ...baza, sters: true as const, modificat: ora(9) };
  const [r4, c4] = rezolvaNotita(aici, stearsa, b);
  assert.equal(r4.sters, true);
  assert.equal(c4!.nota, 'telefon');
  // Ștearsă acolo, neatinsă aici: doar ștearsă
  assert.deepEqual(rezolvaNotita(baza, stearsa, b), [stearsa]);
  // O urmare are mereu `modificat` mai mare, sau măcar egal; una mai veche e întoarsă din trecut și nu ia locul celei de aici
  const urmare = { ...baza, nota: 'altul', modificat: ora(1) }, trecut = { ...urmare, modificat: ora(0) };
  assert.deepEqual(rezolvaNotita(baza, urmare, b), [urmare]);
  const [r5, c5] = rezolvaNotita(baza, trecut, b, Date.parse(ora(1)));
  assert.deepEqual([r5, c5!.nota], [baza, 'altul']);
  assert.deepEqual(rezolvaNotita(baza, { ...stearsa, modificat: ora(0) }, b, Date.parse(ora(1))), [baza]);
  // Marcată aici ca trimisă, deci mai nouă decât urmarea: contează ora de la ultima sincronizare
  assert.deepEqual(rezolvaNotita(trimisa, { ...urmare, modificat: ora(3) }, b, Date.parse(ora(1)))[0].nota, 'altul');
});

test('„Continuă”: fără oră e cel mai vechi, iar un ceas luat înainte nu blochează locul', () => {
  const fara = { cale: 'z', nume: 'z' }, cu = { cale: 'a', nume: 'a', la: ora(1) }, viitor = { cale: 'v', nume: 'v', la: '2099-01-01T00:00:00.000Z' };
  assert.equal(unesteUltima(fara, cu), cu);
  assert.equal(unesteUltima(viitor, cu, Date.parse(ora(2))), cu);
});
