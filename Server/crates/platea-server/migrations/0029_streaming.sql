-- Servizi streaming: film e serie della libreria raggruppati per servizio (disponibilità TMDB/JustWatch).
CREATE TABLE streaming_services (
    id           INTEGER PRIMARY KEY,
    name         TEXT NOT NULL,
    position     INTEGER NOT NULL,
    enabled      INTEGER NOT NULL DEFAULT 1,
    color        TEXT NOT NULL,
    color_dark   TEXT NOT NULL,
    logo_path    TEXT,
    custom_logo  INTEGER NOT NULL DEFAULT 0,
    -- Nome del provider TMDB da collegare alla prima lettura del catalogo (poi NULL).
    link_by_name TEXT
);

-- Un provider TMDB appartiene al massimo a un servizio.
CREATE TABLE streaming_service_providers (
    provider_id INTEGER PRIMARY KEY,
    service_id  INTEGER NOT NULL REFERENCES streaming_services (id) ON DELETE CASCADE
);
CREATE INDEX streaming_service_providers_service ON streaming_service_providers (service_id);

-- Catalogo dei provider del paese, da TMDB.
CREATE TABLE streaming_providers (
    provider_id INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    logo_path   TEXT,
    priority    INTEGER NOT NULL DEFAULT 999
);

-- Titoli verificati: uhd = la copia ha una traccia video 4K (per preferire l'altra copia).
CREATE TABLE streaming_titles (
    item_id    INTEGER PRIMARY KEY REFERENCES items (id) ON DELETE CASCADE,
    tmdb_id    INTEGER NOT NULL,
    kind       TEXT NOT NULL,
    uhd        INTEGER NOT NULL DEFAULT 0,
    checked_at INTEGER NOT NULL
);
CREATE INDEX streaming_titles_tmdb ON streaming_titles (tmdb_id, kind);

-- Tutte le offerte (anche noleggio e acquisto): le regole si applicano in lettura.
CREATE TABLE streaming_offers (
    item_id     INTEGER NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    provider_id INTEGER NOT NULL,
    category    TEXT NOT NULL CHECK (category IN ('flatrate', 'free', 'ads', 'rent', 'buy')),
    PRIMARY KEY (item_id, provider_id, category)
);
CREATE INDEX streaming_offers_provider ON streaming_offers (provider_id, category);

CREATE TABLE streaming_status (
    id           INTEGER PRIMARY KEY CHECK (id = 1),
    started_at   INTEGER,
    finished_at  INTEGER,
    checked      INTEGER NOT NULL DEFAULT 0,
    errors       INTEGER NOT NULL DEFAULT 0,
    without_tmdb INTEGER NOT NULL DEFAULT 0
);
INSERT INTO streaming_status (id) VALUES (1);

INSERT INTO streaming_services (id, name, position, color, color_dark, link_by_name) VALUES
    (1, 'Netflix', 0, '#e50914', '#2a0204', NULL),
    (2, 'Prime Video', 1, '#00a8e1', '#04263a', NULL),
    (3, 'Disney+', 2, '#1f3fd1', '#06123d', NULL),
    (4, 'Discovery+', 3, '#2175d9', '#061a33', NULL),
    (5, 'RaiPlay', 4, '#0a6ebd', '#04213d', NULL),
    (6, 'Mediaset Infinity', 5, '#2b3bd6', '#0b0e3a', NULL),
    (7, 'Infinity+', 6, '#d8173b', '#33040e', NULL),
    (8, 'HBO Max', 7, '#5b2ee0', '#150734', NULL),
    (9, 'NOW', 8, '#00b2a9', '#012b2a', NULL),
    (10, 'Sky Go', 9, '#0a72d6', '#031b36', NULL),
    (11, 'Paramount+', 10, '#0064ff', '#001a44', NULL),
    (12, 'Apple TV', 11, '#5a5a62', '#111114', NULL),
    (13, 'TIMVISION', 12, '#0033a0', '#02102e', NULL),
    (14, 'Crunchyroll', 13, '#f47521', '#3a1604', NULL),
    (15, 'MUBI', 14, '#1b2a9e', '#060a2e', NULL),
    (16, 'Pluto TV', 15, '#fff200', '#2b2a00', 'Pluto TV'),
    (17, 'JustWatch TV', 16, '#fbc500', '#2d2400', 'JustWatch TV');

INSERT INTO streaming_service_providers (provider_id, service_id) VALUES
    (8, 1),
    (119, 2), (2100, 2), (10, 2), (1895, 2), (2680, 2), (1727, 2), (2149, 2), (2610, 2), (1730, 2), (2717, 2),
    (1894, 2), (2494, 2), (2389, 2), (2388, 2), (2108, 2), (1729, 2), (296, 2), (1710, 2), (1890, 2), (1728, 2),
    (2358, 2), (2141, 2), (1897, 2), (2606, 2), (599, 2), (1896, 2), (2275, 2), (708, 2), (2747, 2), (2746, 2),
    (2739, 2),
    (337, 3),
    (524, 4), (584, 4),
    (222, 5),
    (359, 6),
    (110, 7), (1726, 7),
    (1899, 8), (1825, 8),
    (39, 9),
    (29, 10),
    (531, 11), (1853, 11), (582, 11),
    (350, 12), (2243, 12),
    (109, 13),
    (283, 14), (1968, 14),
    (11, 15), (201, 15);
