-- Fork: unione delle serie divise in più cartelle (nomi diversi o librerie diverse) con lo stesso titolo TMDB.
-- Numerata 0100 per restare fuori dalla numerazione di upstream.

-- Dati TMDB per scegliere la libreria giusta (anime asiatici, cartoni occidentali, serie con attori veri).
ALTER TABLE items ADD COLUMN origin_country TEXT;
ALTER TABLE items ADD COLUMN original_language TEXT;
ALTER TABLE items ADD COLUMN animation INTEGER;

-- Ruolo della libreria nelle unioni: '' = si unisce con le altre senza un tipo; 'live' = serie con attori veri;
-- 'anime' = animazione asiatica; 'cartoon' = animazione occidentale; 'separate' = mai unita con altre librerie
-- (le serie al suo interno si uniscono comunque tra loro).
ALTER TABLE libraries ADD COLUMN merge_role TEXT NOT NULL DEFAULT '';

-- Cartelle agganciate a una serie di un'altra cartella: lo scanner mette lì i loro episodi.
-- match_key è la chiave della cartella (nome in minuscolo) nella libreria che la contiene.
CREATE TABLE series_aliases (
    library_id INTEGER NOT NULL REFERENCES libraries (id) ON DELETE CASCADE,
    match_key  TEXT NOT NULL,
    series_id  INTEGER NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    merged_at  INTEGER NOT NULL,
    PRIMARY KEY (library_id, match_key)
);
CREATE INDEX series_aliases_series ON series_aliases (series_id);

-- Scelte dell'amministratore: 'separate' = questa cartella non si unisce più a quel titolo TMDB;
-- 'force' = si unisce anche se gli anni nelle cartelle non coincidono.
CREATE TABLE series_merge_rules (
    tmdb       TEXT NOT NULL,
    library_id INTEGER NOT NULL REFERENCES libraries (id) ON DELETE CASCADE,
    match_key  TEXT NOT NULL,
    rule       TEXT NOT NULL CHECK (rule IN ('separate', 'force')),
    PRIMARY KEY (tmdb, library_id, match_key)
);

-- Gruppi non uniti perché probabilmente sono serie diverse abbinate allo stesso titolo (da verificare a mano).
CREATE TABLE series_merge_issues (
    tmdb       TEXT PRIMARY KEY,
    reason     TEXT NOT NULL,
    series     TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
