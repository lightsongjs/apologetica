# Apologetica — Project Guide

Orthodox apologetics static site built with Astro 5, Tailwind CSS 4, and Marked.

## Theological Standpoint

All content on this site is written exclusively from an **Eastern Orthodox** perspective. This applies to conversations, themes, personality pages, scripture interpretations, and any other content. Never use Protestant, Catholic, or secular theological frameworks when generating or editing content. Sources should prioritize the Church Fathers, the Philokalia, Orthodox liturgical tradition, and the Septuagint/Orthodox biblical canon (including deuterocanonical books). When referencing scripture, prefer the Orthodox Study Bible or Synodal translations where relevant.

## Git Workflow

**Never push to remote** unless the user explicitly tells you to. You may commit changes locally (after making changes or after receiving approval), but do not run `git push` under any circumstances until instructed.

---

## Validation Rules

After creating or editing any personality file in `src/content/personalitati/`, always run the cross-reference validation test:

```bash
npx playwright test tests/personality-cross-references.spec.ts
```

This test checks that:
- Every `[[personalitati/slug]]` wiki-link points to an existing `.md` file
- Every link in Contemporani is reciprocal (if A links to B, B must link back to A)
- Every link in Surse is reciprocal
- Any personality name mentioned in plain text that has a matching `.md` file is flagged (must use a wiki-link instead)
- Required sections (`## Bio`, `## Timeline`) and frontmatter fields (`name`, `title`, `image`, `order`) are present
- Image files referenced in frontmatter exist on disk

All 7 tests must pass before committing personality changes.

### Image rule

When creating new personality files, **skip image creation**. Use a placeholder path (`/images/personalitati/{slug}.jpg`) in frontmatter but do not generate or add actual image files.

---

## Content Architecture

Two collections defined in `src/content.config.ts`:

- **conversations** — `src/content/conversations/ro/[denomination]/*.md`
- **teme** — `src/content/teme/*.md`

### Denominations (slugs → labels)

| Slug | Label | Folder |
|------|-------|--------|
| `atheist` | Ateu | `ro/atheist/` |
| `baptist` | Baptist | `ro/baptist/` |
| `martorii-lui-iehova` | Martor al lui Iehova | `ro/martorii-lui-iehova/` |

When adding a new denomination, also update the `denominationLabels` map in `src/pages/conversatii/[denomination]/[topic].astro`.

---

## Conversation File Template

Path: `src/content/conversations/ro/{denomination}/{slug}.md`

Section headings must be **exactly** as shown — the page extracts them by regex.

```markdown
---
title: "Titlul conversației"
denomination: "atheist"
order: 1
---

## Ce spun ei

„Citatul exact al interlocutorului, între ghilimele românești."

## Răspunsul ortodox

Textul principal al răspunsului. Poate conține:
- Subtitluri `### Subtitlu`
- **Bold**, *italic*, liste
- Wiki-links: `[[teme/slug|Text afișat]]`, `[[personalitati/slug]]`, `[[locuri/slug]]`

## Versete cheie

- **Carte Capitol:Verset** — „Textul versetului aici."
- **Romani 1:20** — „Cele nevăzute ale Lui se văd de la facerea lumii."

## Argumente suplimentare

- **Titlu argument** — explicație.
- Citate, contra-argumente, surse suplimentare.
```

### Critical formatting rules

1. **Frontmatter**: `title` (string), `denomination` (string matching a slug above), `order` (number for sort within denomination)
2. **Claim quote**: Wrap in Romanian quotes `„..."` — the first quoted string in "Ce spun ei" becomes the displayed claim
3. **Scripture refs**: Must follow `- **Reference** — text` format (bold ref, em-dash `—`, then text). Quote marks around the text are stripped automatically
4. **Section headings**: Use exactly `## Ce spun ei`, `## Răspunsul ortodox`, `## Versete cheie`, `## Argumente suplimentare` — any typo = section won't render

---

## Theme (Temă) File Template

Path: `src/content/teme/{slug}.md`

```markdown
---
title: "Titlul temei"
summary: "O descriere scurtă (1-2 propoziții) afișată sub titlu pe pagina temei."
---

Conținut liber în Markdown. Subtitluri, liste, tabele, blockquotes — toate funcționează.
Wiki-links către alte teme sunt și ele acceptate în corpul fișierelor temă.
```

### Frontmatter: `title` (string), `summary` (string)

---

## Wiki-links

Obsidian-compatible folder-based syntax, resolved at build-time before Markdown rendering:

**Teme (theological themes):**
- `[[teme/slug|display text]]` → `[display text](/teme/slug)`
- `[[teme/slug]]` → `[slug](/teme/slug)`

**Personalități (personalities):**
- `[[personalitati/slug|display text]]` → `[display text](/personalitati/slug)`
- `[[personalitati/slug]]` → `[slug](/personalitati/slug)`

**Locuri (biblical places):**
- `[[locuri/slug|display text]]` → `[display text](/locuri/slug)`
- `[[locuri/slug]]` → `[slug](/locuri/slug)`

The slug must match a filename (without `.md`) in the respective collection folder (`src/content/teme/`, `src/content/personalitati/`, `src/content/locuri/`).

**Editor compatibility**: Using folder-based paths (`collection/slug`) instead of colon separators enables direct file navigation in Obsidian and LazyVim (via `gf` or Telescope). The `/` syntax is compatible with Windows filesystems and standard markdown editors.

Implementation: `src/lib/wiki-links.ts` — applied to conversation responses, personality pages, theme pages, and place pages.

---

## Routing

| URL | Source |
|-----|--------|
| `/` | `src/pages/index.astro` |
| `/conversatii` | `src/pages/conversatii/index.astro` |
| `/conversatii/{denomination}` | `src/pages/conversatii/[denomination].astro` |
| `/conversatii/{denomination}/{topic}` | `src/pages/conversatii/[denomination]/[topic].astro` |
| `/teme/{slug}` | `src/pages/teme/[tema].astro` |

## Tech Stack

- **Astro 5** (static output, PWA-enabled)
- **Tailwind CSS 4** + Typography plugin
- **Marked** for markdown → HTML (not Astro's `<Content />`)
- **Caudex** (titles, class `titlu`) and **Literata** (reading), self-hosted through Fontsource; Material Symbols Outlined icons — loaded as a subset via `icon_names=` in `src/layouts/Base.astro`; **a new icon must be added to that list** (alphabetical) or it renders as plain text
- Primary color: depends on the section (`<html data-ton>`), see Design System

---

## PWA (Progressive Web App)

The site is a fully offline-capable PWA. Users can install it to their home screen.

### Key files

| File | Purpose |
|------|---------|
| `public/manifest.webmanifest` | App name, icons, theme color, display mode |
| `public/sw.js` | Service worker — caching strategies |
| `public/_headers` | Cloudflare Pages cache headers (`/_astro/*` immutable) |
| `public/pwa-192x192.png` | App icon (192×192) |
| `public/pwa-512x512.png` | App icon (512×512) |
| `scripts/generate-sw-precache.js` | Post-build script — generates the `dist/_offline/` bundles and their list, `dist/sw-precache.json` |

### How caching works

1. **Install**: precaches core shell (homepage, icons, search data)
2. **Offline download** (installed app only, 3 s after each page load): `/_offline/*.json` bundles, one per Bible book or section, unpacked into the cache one at a time. It pauses while the reader is loading anything, resumes where it stopped, and skips bundles whose content hash did not change. In a normal browser tab only visited pages are cached. Never go back to one request per page: ~3200 requests made a click wait 10 s
3. **Fetch**:
   - **Pages**: network-first with a 1 s timeout — good signal gets the latest deploy, weak signal falls back to the cached copy (the network request still refreshes the cache)
   - **`/_astro/*`**: cache-first (content-hashed filenames; also served with `immutable` via `public/_headers`)
   - **Everything else** (JSON, images): stale-while-revalidate — cached copy instantly, refreshed in background

### Cache versioning

The cache name in `public/sw.js` controls cache invalidation:

```js
const CACHE_NAME = 'apologetica-v6';
```

**Bump the version** (e.g., `v1` → `v2`) after major deploys (redesigns, structural changes). This wipes the old cache and re-downloads everything. For normal content updates (new pages, edited text), no version bump is needed — stale-while-revalidate handles it automatically.

### Build

`npm run build` runs `astro build` then `generate-sw-precache.js` to produce the URL manifest.

---

## Design System — Bolta și zidul pictat

Inspired by the painted churches of Bucovina: a blue vault with gold stars, painted walls framed by fillets. Everything lives in `src/styles/global.css`; use its variables, never hard-coded hex values in pages.

### Section colors

`Base.astro` sets `<html data-ton>` from `activeTab`; `--color-primary` and `--banda` follow it, in light and dark.

| Section | Color |
|---------|-------|
| Biblia | Voroneț blue `#1b3f78` |
| Discuții | Humor red `#8e2f1e` |
| Teme | Sucevița green `#2c5a45` |
| Persoane | Moldovița ochre `#85590f` |
| Locuri | Arbore blue-green `#1d5f68` |

Gold (`--color-aur`) is for stars, haloes, fillets and the main button. `--rubrica` is for verse numbers and pericope titles (red in light mode, gold in dark). Dark mode is deep blue, not black. If a `--banda` value changes, change `BENZI` in `Base.astro` too (status bar color).

### Building blocks

| Piece | Where |
|-------|-------|
| Colored page head with title + search | `components/Banda.astro` (slot `banda` of `Base`) |
| List filter (diacritics-insensitive) | `lib/filtru.ts`, on `.item-card[data-cauta]`, groups `.grup` |
| Portrait niche (`.nisa`) | `lib/chipuri.ts`: short name, initial, color by `tip`; **halo only for persons named saints in their file** |
| Text sections | `Intrari`, `Cronologie`, `Citate`, `Subteme` components — no boxes, no cards |
| Chapter HTML | `lib/capitol-html.ts`, shared by the build and the infinite scroll |

### Home page (`/biblia`): search first, then today

Order: search (the reason people open it), one compact row for the reading challenge (on great feasts, their Gospel above it), the books, the saint of the day, the vault. Search and the first books must fit on a phone screen without scrolling (tested in `tests/bolta.spec.ts`). `lib/referinta.ts` turns „ps 50” or „ioan 3 16” into a direct link in every search mode.

- **Bolta** (`components/Bolta.astro`): one star per chapter (1346), gold once read. Reading is marked by the reader with „Am citit” at the end of a chapter; every reading is an entry in `localStorage.jurnal` (`{id, capitol, data, sters?}`; deletions are tombstones, so devices can be merged). `localStorage.citite` (`{"ioan/1": "2026-12-24"}`, last date per chapter) is derived from it. Always go through `window.__citite` (`Base.astro`). With a personal code it is the same on every device (see Sync).
- **Rereading** updates the date of the star; a second tap on the same day undoes it. `localStorage.ultima-citire` (`{cale, nume, la}`, `la` = ISO time) is the last chapter reached („Continuă”); a page reloaded, or reopened by the app itself, does not move it. No accounts. Without a personal code, clearing browser data clears the stars.
- **Autoscroll** (`lib/derulare.ts`, ported from the Canon project): „Derulează” in the chapter's bottom bar; stops at the chapter's star unless „skip_next” is on. Keys `derulare-viteza`, `derulare-continua`.
- **Great feasts** show their Gospel (`lib/calendar.ts`, includes the Pascha computation). It is *not* the full lectionary, so never label it as such.
- **Bottom menu** (`components/BottomNav.astro`): „Citirea” comes first, with the gold star, because daily reading is the main use; its page opens with „Continuă …”. Chapters have their own bar instead.
- **Citirea ta** (`/biblia/citirea`, history at `/biblia/citirea/istoric`): the whole Bible without Psalms, four targets at once, no daily goal. It starts on 1 January 2027 (`START`) unless the reader picks another day (`localStorage.inceput-citire`, `{data, la}`, through `lib/inceput.ts`); the targets are 3, 4, 6 and 12 months from the start. Pass `inceput()` to `calculeaza`, `socoteste` and `deUndeContinui`, read again on every redraw: without it they silently use the default. All arithmetic is in `lib/plan-citire.ts`; dates, plurals, rounding and „Continuă” in `lib/citirea-ui.ts`. Word counts are embedded by `DateCitire.astro`; chapter pages fetch `/biblia/api/cuvinte.json` only when needed.
- **Citirile zilei** (`lib/randuiala.ts` the weeks and Sundays of any year, `lib/citirile-zilei-date.ts` the readings, `lib/citirile-zilei.ts` puts them together; first section of `/biblia/citirea`): everything the Church appoints for the day, including the Old Testament readings at Vespers and in Lent. The reader reads the *whole chapter*: a row opens the chapter from its start, and its star is the chapter's star (`__citite.toate()`), with no per-verse tracking. Filled until `PANA_LA` (31 December 2027); later days show nothing; never guess one. See „Citirile zilei: the rule, and a new year”.
- **Chipul zilei**: `PRAZNUIRI` in `lib/chipuri.ts` (feast days, new calendar). Days without an entry rotate through the other saints. When adding a personality with a known feast day, add it there.
- The first opening of the installed app each day lands here; later openings resume the last page.

### Citirile zilei: the rule, and a new year

The rule was deduced from the Patriarchate's 2026 calendar: all 200 ordinary weekdays checked (January – 15 February, June – December) follow it.

1. **Weekdays**: row = week after Pentecost (`RAND`), up to 31. From there count back from the Sunday of the Publican (Pascha − 70 days), which ends row 33; the extra weeks repeat the last rows up to 31 (2026: 31 twice; 2027: 32 in its own place on 4–9 January, then back to 28–31). In January 2021 Ziarul Lumina, the Patriarchate's newspaper, printed 31, 32, 33 and only then went back to 30, so 11–23 January 2027 is less certain: its archive, https://ziarullumina.ro/teologie-si-spiritualitate/evanghelia-zilei/, has dated Gospels to check against. Gospel and Apostle always come from the same row: there is **no „Lukan jump”** on weekdays, though some other calendars have one
2. **Sundays** from the Exaltation of the Cross to the Triodion, and the Saturdays around the Exaltation and Theophany, follow their own order, by date and by how many fit before the Triodion: `lib/randuiala.ts`, for any year. The evidence for each rule, and what is uncertain, is in `calendar-oficial/README.md`
3. **Fixed feasts** (`FIXE`): `singur` = the Patriarchate gives only the feast's readings; otherwise the ordinary ones stay beside the saint's. On Sundays both stay
4. **Vespers**: `a` is the eve of the feast, `v` the evening of the day itself (Lent). For saints they are the common readings of their kind

**Less certain**: which lesser saints have readings of their own (the list is not complete), and the composite readings of hierarchs. 2027 was written before the Patriarchate published it.

**For a new year**, or to check 2027 when it is published:

1. `npm run verifica:citiri` downloads the official calendar (https://calendar.patriarhia.ro/), saves it in `calendar-oficial/` and lists the differences, the feasts we have no readings for, and the saints that are new since the last saved year. Steps in `calendar-oficial/README.md`
2. Where they differ, the Patriarchate wins. Then move `PANA_LA`: the algorithm works for any year, but readers see only checked ones
3. What it lacks (Lent weekdays, Matins of feasts, Vespers) comes from the table of the Synodal Bible, https://ortodox.it/indrumar-de-citire-a-sfintei-scripturi-timp-de-un-an/ (it has typos), and the sources named at the top of `citirile-zilei-date.ts`
4. References only, never their texts, in the verse numbering of this site's Bible (a test checks every verse). Do not use orthocal.info (Slavic practice by default, differs from ours), and do not get around doxologia.ro or basilica.ro, which refuse scripts

### Sync: one reader, several devices

Readings, notes, „Continuă” and the chosen start date can follow a 16-character personal code (`/biblia/citirea/cod`, „Dispozitivele tale”). localStorage stays the source; sync only merges. Without a code nothing is sent.

| Piece | Role |
|-------|------|
| `functions/api/sync.ts`, `migrations/` | Pages Function + D1; stores encrypted records only, never the code |
| `lib/sincronizare.ts` | code, encryption, merge. It also rewrites `citite` with `jurnal`, or a reading deleted elsewhere would come back |
| `lib/sincronizare-auto.ts` | when: 3 s after a change, on open, on return, back online; backs off after failures (up to 1 h) |
| `lib/sincronizare-ecran.ts` | the Romanian texts, and wiping a device |
| `lib/qr.ts` | QR made on the device, never by an outside service |

- After a sync that brought something, `date-aduse` and `notite-schimbate` fire on `window`. **Any screen showing readings must redraw on `date-aduse`** (`laSchimbare` already does). Code that writes readings, notes or the last place fires `jurnal-schimbat`, `notite-schimbate` or `ultima-schimbata`.
- The start date is `localStorage.inceput-citire` (`{data, la}`, `la` = ISO time of the change); the latest change wins. No key means nobody chose, and never overrides a choice: to go back to the default, write that date, do not remove the key. The screen fires `inceput-schimbat`.
- A new kind of record goes in `FELURI`, and `VERSIUNE_STARE` goes up, so devices reread what an older version could not understand (`x:` entries).
- The code never goes in a path, query, log or other storage key. The QR link carries it after `#cod=`; the first script in `Base.astro` takes it out of the address at once, and the reader confirms before linking. The browser has already written the full link in its own history, which a page cannot clean. Accepted: the QR is for the reader's own phone, where the code is stored anyway; on someone else's computer the page asks to type it. Only a one-time token kept on the server would fix it, and that is not worth another endpoint.
- An iPhone app on the home screen has its own storage, apart from Safari, where the camera opens links: the page says to type the code in the app.
- Every write to a note must move `modificat` forward (`notite.ts` does): a server version with an older one is taken as a replay, and both texts are kept.
- Daily limits are in `LIMITE` (`functions/api/sync.ts`): per code, per network, per site. A sync with nothing new writes nothing. Not preventable on the free plan: many networks together using up the site limit, or anyone using up the 100,000 function requests a day (refused requests count too).
- The server does not know device names or how many there are: do not show them.
- A 503, a missing API or no signal is normal: say it only on the code page.
- Tests: `npm run test:sync` (library, server) and, after `npm run build`, `npm run test:ecrane` (screens, two browser profiles). Both use a local emulator on port 8791, so run them one after the other. `PORT=4333 npx playwright test …` uses another port for the rest.

**Going live** (needs the site's Cloudflare account; only when the user asks):

1. Node 22.19 or newer, for wrangler. The Pages build does not run wrangler
2. `npx wrangler whoami`: the account must be the one that has this Pages project (with several, set `CLOUDFLARE_ACCOUNT_ID`). The free daily quotas (D1 100,000 rows written and 5 million read, 100,000 function requests) are shared with everything else in that account; if other projects there use much, lower the limits through `LIMITE_SYNC`
3. `npx wrangler d1 create apologetica-sync`, then put the id in `wrangler.d1.toml`
4. `npx wrangler d1 migrations apply apologetica-sync --remote -c wrangler.d1.toml`
5. Dashboard → the Pages project → Settings → Bindings → D1 database, name `DB`, for Production. A preview needs its own database, or none (it then answers 503)
6. Settings → Runtime → Fail open / closed → **Fail open**: with the daily requests used up, the site itself must keep working
7. Deploy after the binding exists. Bindings, and the `LIMITE_SYNC` variable, apply only to later deploys: redeploy after every change
8. `curl -i -X POST https://<site>/api/sync` must answer 403 with `{"v":1,"eroare":"origine"}`; HTML means the function was not deployed. This does not test the database: create a code on the phone, link the laptop, mark a chapter, see it on the other one

**Restoring the database** (Time Travel keeps 7 days on the free plan, 30 on the paid one; the page about deleting says 7):

1. `npx wrangler d1 time-travel restore apologetica-sync --timestamp=<time> -c wrangler.d1.toml`. It prints a bookmark that undoes it: keep it
2. At once, or devices may stay different for good: `npx wrangler d1 execute apologetica-sync --remote -c wrangler.d1.toml --command "UPDATE conturi SET epoca = lower(hex(randomblob(8)))"`. Every device then starts over and sends back what the server lost. A note changed since the backup may appear twice, once with the old text; codes created since are gone, and their devices need a new one; histories deleted since are back on the server

### Rules

- Left-aligned text. Only exception: Bible prose is justified on wide screens (≥ 48rem), never on phones or in poetry. Sentence case, no all-caps labels.
- Separate with space, or one `--linie` rule between list rows; no cards or shadows.
- Motion only where it answers something: today's star, a star being lit, bars hiding while reading.
