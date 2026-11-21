// Controllo della logica dei titoli in evidenza: `node WebApp/src/lib/featured.check.ts`.
import assert from "node:assert/strict";
import type { Item } from "../api/types.ts";
import { pickFeaturedList, seriesCards, slotOf, topRated } from "./featured.ts";

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id, library_id: "l", kind: "movie", title: id, original_title: null, year: 2024, index_number: null, index_end: null,
  parent_index_number: null, parent_id: null, series_id: null, series_title: null, overview: null, runtime_ms: 1000,
  community_rating: null, official_rating: null, premiere_date: null, end_date: null, status: null, available: true,
  match_state: "matched", added_at: 0, child_count: null, unplayed_count: null,
  images: { poster: "p", poster_color: null, backdrop: "b", still: null },
  user_data: { position_ms: 0, played: false, play_count: 0, favorite: false, last_played_at: null },
  ...over,
});

// Niente dati, niente titoli.
assert.deepEqual(pickFeaturedList([], [], 0), []);

// Ciò che si sta guardando viene prima; il resto sono recenti con sfondo e locandina, senza doppioni.
const recent = ["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((id) => item(id));
const ep = item("ep", { kind: "episode", series_id: "a", images: { poster: null, poster_color: null, backdrop: "b", still: null } });
const list = pickFeaturedList([ep], [...recent, item("noposter", { images: { poster: null, poster_color: null, backdrop: "b", still: null } }), item("ep2", { kind: "episode" })], 3);
assert.equal(list[0].item.id, "ep");
assert.equal(list[0].resume, true);
assert.equal(list.length, 7);
assert.ok(list.slice(1).every((f) => !f.resume));
assert.ok(!list.some((f) => f.item.id === "noposter" || f.item.id === "ep2"), "senza locandina o episodio esclusi");
assert.ok(!list.some((f) => f.item.id === "a"), "la serie dell'episodio in corso non si ripete");
assert.equal(new Set(list.map((f) => f.item.id)).size, list.length, "nessun doppione");
// Stabile nel giorno, diverso tra giorni.
assert.deepEqual(pickFeaturedList([], recent, 5).map((f) => f.item.id), pickFeaturedList([], recent, 5).map((f) => f.item.id));
assert.notDeepEqual(pickFeaturedList([], recent, 5).map((f) => f.item.id), pickFeaturedList([], recent, 6).map((f) => f.item.id));
assert.equal(pickFeaturedList([], recent, 0, 3).length, 3);
// Solo il primo titolo in corso entra nell'hero: gli altri restano nella riga "Continua a guardare".
assert.equal(pickFeaturedList([item("r1"), item("r2")], recent, 0).filter((f) => f.resume).length, 1);
// Resume senza sfondo ignorato.
assert.equal(pickFeaturedList([item("x", { images: { poster: "p", poster_color: null, backdrop: null, still: null } })], [], 0).length, 0);

// Posizione nel carosello: distanza circolare, oltre ±2 nascosta.
assert.equal(slotOf(0, 0, 7), 0);
assert.equal(slotOf(6, 0, 7), -1);
assert.equal(slotOf(2, 0, 7), 2);
assert.equal(slotOf(3, 0, 7), null);
assert.equal(slotOf(5, 0, 7), -2);
assert.equal(slotOf(1, 0, 2), 1);
assert.equal(slotOf(0, 4, 5), 1);

// Più votati: senza voto esclusi, ordine decrescente, niente doppioni o episodi.
const rated = topRated([item("m", { community_rating: 7.2 }), item("n", { community_rating: 9 }), item("o"), item("n", { community_rating: 9 }), item("q", { community_rating: 8.1, kind: "series" }), item("r", { kind: "episode", community_rating: 9.9 })]);
assert.deepEqual(rated.map((i) => i.id), ["n", "q", "m"]);
assert.equal(topRated(Array.from({ length: 20 }, (_, i) => item(`t${i}`, { community_rating: i }))).length, 10);

// Lo stesso film in due librerie (es. Film e Film 4K) compare una volta sola.
assert.equal(topRated([item("f1", { title: "Madden", year: 2026, community_rating: 8 }), item("f2", { title: "Madden", year: 2026, community_rating: 8 })]).length, 1);

assert.equal(pickFeaturedList([], [item("g1", { title: "Madden", year: 2026 }), item("g2", { title: "Madden", year: 2026 })], 0).length, 1);

// Aggiunti di recente nelle librerie di serie: una scheda per serie, con titolo e id della serie, nell'ordine del primo episodio.
const eps = [
  item("e1", { kind: "episode", series_id: "s1", series_title: "Sette cavalieri", title: "Ep 3", user_data: { position_ms: 500, played: true, play_count: 1, favorite: false, last_played_at: 1 } }),
  item("e2", { kind: "episode", series_id: "s2", series_title: "Frieren", title: "Ep 1" }),
  item("e3", { kind: "episode", series_id: "s1", series_title: "Sette cavalieri", title: "Ep 2" }),
  item("e4", { kind: "episode", series_id: null, series_title: null, title: "Orfano" }),
];
const cards = seriesCards(eps);
assert.deepEqual(cards.map((c) => c.id), ["s1", "s2"]);
assert.equal(cards[0].title, "Sette cavalieri");
assert.equal(cards[0].kind, "series");
assert.equal(cards[0].user_data.played, false, "nessun segno di 'visto' ereditato dall'episodio");
assert.equal(cards[0].user_data.position_ms, 0, "nessuna barra di avanzamento dell'episodio");

console.log("featured ok");
