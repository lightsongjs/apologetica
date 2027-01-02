# Calendarul oficial și citirile zilei

`<an>.json` = ce a publicat Patriarhia pe https://calendar.patriarhia.ro/ în anul acela: numele zilei și referințele, fără texte.

## Verificarea

```bash
npm run verifica:citiri            # descarcă anul publicat, îl salvează aici, îl compară cu algoritmul
npm run verifica:citiri -- 2026    # compară din nou un an salvat, fără internet
```

Arată patru lucruri: citirile diferite (Patriarhia are întâietate), versetele diferite, sfinții cu cruce pentru care nu avem citiri, și **numele noi** față de anul salvat înainte.

**Când:** în ianuarie, până apare anul nou (în 2 ianuarie 2027 era publicat tot 2026), și după ce Sfântul Sinod anunță canonizări.

**Când apare un sfânt nou:** Patriarhia îi scrie doar numele; citirile lui se iau din aplicația Lumea Ortodoxiei a lui Ionuț (pe telefon) sau dintr-o carte de slujbă, niciodată din memorie. Se adaugă în `FIXE`, `src/lib/citirile-zilei-date.ts`, la ziua lui. `singur` se pune doar dacă Patriarhia dă în ziua aceea numai citirea sfântului.

**După ce anul nou se potrivește:** se mută `PANA_LA` din `src/lib/citirile-zilei.ts`. Până atunci site-ul nu arată nimic pentru anul acela.

## Algoritmul (`src/lib/randuiala.ts`) și cât e de sigur

| Regula | Dovada |
|---|---|
| Zilele de rând: săptămâna după Rusalii | 2026 oficial: 650 de citiri la fel; 4 diferite, în două zile (30 martie și 13 iulie, sărbători ale sfinților) |
| Duminicile de toamnă: Semănătorul 11–17 octombrie, Bogatul și Lazăr 30 octombrie – 5 noiembrie, Femeia gârbovă 4–10 decembrie, Strămoșii 11–17 decembrie; celelalte umplu golurile în ordine | 783 de duminici din calendarul românesc, 2012–2026: toate la fel, în afară de două (rândul următor) |
| Duminicile de iarnă, după câte încap până la Triod | aceleași 783 |
| Duminica din 27 noiembrie – 3 decembrie, când rămâne un loc în plus: Orbul din Ierihon | așa în 2017, 2018, 2023 și 2024; în 2013 a fost a 15-a, în 2019 a 16-a |
| Sfântul Gheorghe se mută a doua zi de Paști doar când 23 aprilie cade în Săptămâna Patimilor sau de Paști | mutat în 2019 și 2022, pe loc în 2016, 2021 (și în Ziarul Lumina) și 2024; neverificat când cade de Florii |
| Săptămânile în plus din ianuarie | **nesigur**: în ianuarie 2021 Ziarul Lumina a mers 31, 32, 33, apoi 30; pentru 11–23 ianuarie 2027 urmăm aplicația Lumea Ortodoxiei |
| O singură duminică între Botez și Triod (Paști foarte devreme) | **nesigur**: niciun an de felul acesta verificat |

Cele 783 de duminici sunt în `PredicApp-React/scripts/bor-reference.json`. Aplicația de predici are același algoritm, scris separat (`src/utils/orthodoxCalendar.ts`): cine schimbă o regulă într-o parte o verifică și în cealaltă.

noutati-ortodoxe.ro are calendarul duminicilor pe mulți ani, bun pentru comparație, dar pune Semănătorul altfel decât Patriarhia în 2026 și, calculat, din 2028 înainte.
