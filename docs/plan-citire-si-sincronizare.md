# Citirea Bibliei: istoric, sincronizare, plan

Notițe din discuția cu Ionuț, 24 decembrie 2026. Nimic de aici nu e construit încă.

## Ce vrea Ionuț

- Să fie ajutat să citească toată Biblia, câte puțin în fiecare zi (a pornit de la „1-2 capitole pe zi, până la final de an”).
- Să citească în paralel din Vechiul și din Noul Testament, dar și liber: „azi vreau cartea lui Daniel”.
- Un istoric adevărat al citirilor.
- **Același lucru pe telefon și în browserul de pe laptop.** Istoricul să nu se piardă la schimbarea telefonului sau la resetarea browserului.
- Altcineva care intră pe aplicație să nu vadă istoricul lui.
- Citirile zilei alese de Claude i s-au părut ciudate: vrea să știe de unde vin.

## Cifre

1346 de capitole: 1086 VT (cu deuterocanonice) + 260 NT.
Toată Biblia într-un an = aprox. 4 pe zi (3 VT + 1 NT); 2 pe zi = aprox. 1 an și 10 luni; 1 pe zi = aprox. 3 ani și 8 luni.
NT cu 1 pe zi = aprox. 8 luni și jumătate.

## Recomandarea lui Claude (de confirmat)

1. **Jurnalul de citiri.** Azi `localStorage.citite` ține doar ultima dată a fiecărui capitol, iar recitirea o suprascrie.
   De trecut la o listă de citiri: `{ id, capitol, data }`, plus ștergeri marcate, nu scoase. Așa recitirile rămân,
   iar două dispozitive se unesc simplu, prin reuniune. Stelele aprinse deja se migrează. Pagină „Istoric”, pe zile.
2. **Sincronizarea.** Aplicația salvează întâi local (merge offline), apoi trimite la Cloudflare D1 prin Pages Functions;
   Astro rămâne static. Pe server: doar jurnalul și planul, legate de un cod, cu codul păstrat ca hash.
   Se sincronizează și „Continuă”. Ștergerea datelor trebuie să fie posibilă din aplicație.
3. **Planul.** Două fire în paralel, VT și NT, fiecare cu locul lui; ritm ales de el.
   Orice capitol citit liber (Daniel) se scade din plan, iar planul sare peste el.
   O zi sărită nu face restanțe: restul se împarte la zilele rămase. Porții după lungime, nu după număr de capitole.
   Planul ia locul „Evangheliilor pe rând” în rândul de azi; praznicele rămân.

## De hotărât cu Ionuț

- **Cum îl recunoaște serverul:** cod personal/QR (recomandat: fără e-mail, date puține; dar pierdut odată cu toate
  dispozitivele) sau cont Google (se recuperează oricând; aduce obligații GDPR, fiindcă citirile pot arăta credința).
- **Ritmul:** 3 VT + 1 NT pe zi (un an) sau 1 VT + 1 NT (NT în 8 luni și jumătate, VT în aprox. 3 ani).
- **Unirea `redesign-bolta` în `master` și push:** întrebat, fără răspuns clar. Nu face push până nu spune.

## Unde am rămas cu redesignul

Branch `redesign-bolta`, doar commituri locale. Gata: bolta cu stele, căutarea prima („ps 50”), cele cinci culori,
derularea automată din Canon, descărcarea offline în pachete. Sistemul e descris în `CLAUDE.md`.

- Paleta îi place foarte mult: nu o schimba. Căutarea rămâne prima pe pagină.
- `PRAZNUIRI` din `src/lib/chipuri.ts` și praznicele din `src/lib/calendar.ts` sunt scrise în parte din memoria lui Claude: de verificat cu un calendar BOR.
- Imaginea lui Iezechiel e fresca lui Michelangelo; i s-a sugerat o icoană ortodoxă.
- Teste: pică dinainte „every personality image file exists on disk” (imagini lipsă) și câteva fișiere vechi care caută elemente dispărute.
- La proba offline oprește serverul de tot: `setOffline` din Playwright nu oprește rețeaua service worker-ului.
