-- Un cont = un cod personal. Serverul ține doar SHA-256 din cheia de autentificare, niciodată codul.
CREATE TABLE conturi (
  nr       INTEGER PRIMARY KEY,
  cheie    TEXT    NOT NULL UNIQUE,
  rev      INTEGER NOT NULL DEFAULT 0,  -- ultima revizie dată unei înregistrări
  sters    INTEGER NOT NULL DEFAULT 0,  -- rândul rămâne după ștergere: celelalte dispozitive primesc 410
  creat    TEXT    NOT NULL,            -- YYYY-MM-DD
  folosit  TEXT    NOT NULL,            -- YYYY-MM-DD, ultima zi de folosire
  bucati   INTEGER NOT NULL DEFAULT 0,  -- câte înregistrări are
  octeti   INTEGER NOT NULL DEFAULT 0,  -- cât ocupă
  zi       TEXT    NOT NULL DEFAULT '', -- ziua la care se referă `scrise`
  scrise   INTEGER NOT NULL DEFAULT 0,
  lot      TEXT    NOT NULL DEFAULT '', -- ultima cerere care a scris și câte înregistrări a scris
  lot_nr   INTEGER NOT NULL DEFAULT 0,
  epoca    TEXT    NOT NULL DEFAULT ''  -- schimbată după o restaurare: dispozitivele o iau de la capăt
);

-- Id-ul și conținutul vin gata criptate de pe dispozitiv.
CREATE TABLE inregistrari (
  cont INTEGER NOT NULL,
  id   TEXT    NOT NULL,
  rev  INTEGER NOT NULL,
  date TEXT    NOT NULL,
  PRIMARY KEY (cont, id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX inregistrari_rev ON inregistrari (cont, rev);

-- Limitele zilnice. grup = '' numără tot site-ul; altfel, o rețea (hash care se schimbă zilnic).
-- Rândurile zilelor trecute se șterg la prima creare de cod.
CREATE TABLE zile (
  zi     TEXT    NOT NULL,
  grup   TEXT    NOT NULL,
  creari INTEGER NOT NULL DEFAULT 0,
  scrise INTEGER NOT NULL DEFAULT 0,
  cereri INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (zi, grup)
) WITHOUT ROWID;
