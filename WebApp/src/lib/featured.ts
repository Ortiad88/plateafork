import type { Item } from "../api/types";

/** Lo stesso titolo in due librerie (es. Film e Film 4K) ha id diversi: si riconosce da tipo, titolo e anno. */
const sameTitle = (i: Item) => `${i.kind}|${i.title.trim().toLowerCase()}|${i.year ?? ""}`;

export interface Featured { item: Item; resume: boolean }

/**
 * Titoli in evidenza nella Home: prima l'ultimo titolo in corso (se ha uno sfondo; gli altri restano nella riga
 * "Continua a guardare"), poi film e serie aggiunti di
 * recente con sfondo e locandina. L'ordine dei recenti ruota con il giorno, così resta stabile per tutta la giornata.
 */
export function pickFeaturedList(resume: Item[], recent: Item[], day: number, max = 7): Featured[] {
  const out: Featured[] = [];
  const seen = new Set<string>();
  const take = (item: Item, isResume: boolean) => {
    const key = item.series_id ?? item.id;
    if (out.length >= max || seen.has(item.id) || seen.has(key) || seen.has(sameTitle(item))) return;
    seen.add(item.id).add(key).add(sameTitle(item));
    out.push({ item, resume: isResume });
  };
  const watching = resume.find((i) => i.images.backdrop);
  if (watching) take(watching, true);
  const pool = recent.filter((i) => (i.kind === "movie" || i.kind === "series") && i.images.backdrop && i.images.poster);
  const start = pool.length ? day % pool.length : 0;
  for (let k = 0; k < pool.length; k++) take(pool[(start + k) % pool.length], false);
  return out;
}

/** Posizione di una scheda nel carosello rispetto a quella attiva: distanza circolare, null oltre ±2. */
export function slotOf(index: number, active: number, count: number): -2 | -1 | 0 | 1 | 2 | null {
  let d = (((index - active) % count) + count) % count;
  if (d > count / 2) d -= count;
  return d >= -2 && d <= 2 ? (d as -2 | -1 | 0 | 1 | 2) : null;
}

/** I titoli (film e serie) con il voto della comunità più alto, senza doppioni. */
export function topRated(items: Item[], limit = 10): Item[] {
  const seen = new Set<string>();
  return items
    .filter((i) => (i.kind === "movie" || i.kind === "series") && i.community_rating != null && !seen.has(sameTitle(i)) && seen.add(sameTitle(i)))
    .sort((a, b) => b.community_rating! - a.community_rating!)
    .slice(0, limit);
}

/**
 * Episodi aggiunti di recente → una scheda per serie (la locandina è già quella della serie), nell'ordine in cui
 * compare il primo episodio. I dati di visione dell'episodio non passano alla serie.
 */
export function seriesCards(episodes: Item[]): Item[] {
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const e of episodes) {
    if (!e.series_id || seen.has(e.series_id)) continue;
    seen.add(e.series_id);
    out.push({
      ...e, id: e.series_id, kind: "series", title: e.series_title ?? e.title, parent_id: null, series_id: null, series_title: null,
      index_number: null, parent_index_number: null, overview: null, runtime_ms: null, child_count: null,
      images: { ...e.images, still: null },
      user_data: { position_ms: 0, played: false, play_count: 0, favorite: false, last_played_at: null },
    });
  }
  return out;
}
