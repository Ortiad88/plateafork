import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Search as SearchIcon, X, Clock, Play, Info } from "lucide-react";
import { api, imageUrl } from "../api/client";
import type { Item, ItemDetail, Page, Trending } from "../api/types";
import { PosterCard } from "../components/PosterCard";
import { Row } from "../components/Row";
import { Empty } from "../components/ui";
import { useI18n } from "../i18n";
import { useLibraries } from "../components/Layout";

const RECENT_KEY = "platea.search.recent";
type Kind = "all" | "movie" | "series" | "episode";

/** Ricerche recenti di questo browser (al massimo 6, la più recente prima). */
function useRecent(): [string[], (q: string) => void] {
  const [list, set] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[]; } catch { return []; }
  });
  const add = (q: string) => {
    const v = q.trim();
    if (v.length < 2) return;
    set((l) => {
      const next = [v, ...l.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 6);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* storage non disponibile */ }
      return next;
    });
  };
  return [list, add];
}

// Sul telefono ogni libreria mostra 6 titoli e «Vedi tutti»: 100 risultati di fila erano una pagina infinita.
const PHONE = typeof window !== "undefined" && window.matchMedia("(max-width: 700px)").matches;
const PHONE_LIMIT = PHONE ? 6 : Infinity;

export default function Search() {
  const { t, duration, num } = useI18n();
  const nav = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  // La ricerca vive nell'indirizzo: si può condividere, e "indietro" dal dettaglio ritrova i risultati.
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [debounced, setDebounced] = useState(() => (params.get("q") ?? "").trim());
  const [kind, setKind] = useState<Kind>("all");
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  useEffect(() => setOpenGroups([]), [debounced]);
  const [recent, addRecent] = useRecent();
  useEffect(() => {
    const h = setTimeout(() => {
      const v = q.trim();
      setDebounced(v);
      setParams(v ? { q: v } : {}, { replace: true });
    }, 200);
    return () => clearTimeout(h);
  }, [q, setParams]);
  useEffect(() => setKind("all"), [debounced]);
  // "/" porta il cursore nel campo, come nei grandi servizi.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if (e.key === "/" && !typing) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { data } = useQuery({ queryKey: ["search", debounced], queryFn: () => api<Page<Item>>(`/api/v1/search?q=${encodeURIComponent(debounced)}&limit=100`), enabled: debounced.length > 0 });
  const { data: trending } = useQuery({ queryKey: ["home", "trending"], queryFn: () => api<Trending>("/api/v1/home/trending"), staleTime: 3_600_000, retry: false });
  const { data: libs } = useLibraries();

  const all = debounced && data ? data.items : [];
  const counts = { all: all.length, movie: 0, series: 0, episode: 0 } as Record<Kind, number>;
  for (const i of all) if (i.kind in counts) counts[i.kind as Kind] += 1;
  const shown = kind === "all" ? all : all.filter((i) => i.kind === kind);
  const best = shown.find((i) => i.kind !== "episode" && i.images.backdrop) ?? shown[0];
  const rest = shown.filter((i) => i !== best);
  // Un gruppo per libreria, nell'ordine del menu: lo stesso film in "Film" e "Film 4K" si distingue.
  const order = new Map((libs ?? []).map((l, i) => [l.id, i]));
  const groups = [...rest.reduce((m, i) => m.set(i.library_id, [...(m.get(i.library_id) ?? []), i]), new Map<string, Item[]>())]
    .map(([id, items]) => ({ id, name: libs?.find((l) => l.id === id)?.name ?? "", items }))
    .sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));

  // Di tendenza: film e serie alternati nell'ordine della classifica TMDB, solo titoli in libreria.
  const mix: Item[] = [];
  const tm = trending?.movies ?? [];
  const ts = trending?.shows ?? [];
  for (let i = 0; mix.length < 10 && i < Math.max(tm.length, ts.length); i++) {
    if (tm[i]) mix.push(tm[i]);
    if (ts[i] && mix.length < 10) mix.push(ts[i]);
  }
  const aura = best?.images.backdrop ?? mix.find((i) => i.images.backdrop)?.images.backdrop;
  const searching = debounced.length > 0;
  const remember = () => addRecent(debounced);

  return (
    <div className={`search-page${searching ? " has-q" : ""}`}>
      <div className="catalogue__aura" aria-hidden>{aura && <img key={aura} src={imageUrl(aura, 800)} alt="" />}</div>
      <div className="search-page__hero">
        <h1>{t("search.hero")}</h1>
        <p>{t("search.subtitle")}</p>
        <form className="search-page__field" role="search" onSubmit={(e) => { e.preventDefault(); remember(); input.current?.blur(); }}>
          <SearchIcon aria-hidden />
          <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus autoComplete="off"
            aria-label={t("search.label")} placeholder={t("search.placeholderLong")} />
          {q ? (
            <button type="button" className="search-page__clear" aria-label={t("search.clear")} title={t("search.clear")} onClick={() => { setQ(""); input.current?.focus(); }}><X /></button>
          ) : <kbd aria-hidden>/</kbd>}
        </form>
        {recent.length > 0 && (
          <div className="search-page__recent">
            <span>{t("search.recent")}</span>
            {recent.map((r) => <button key={r} type="button" onClick={() => { setQ(r); input.current?.focus(); }}><Clock aria-hidden />{r}</button>)}
          </div>
        )}
      </div>

      {!searching && mix.length > 0 && (
        <section className="search-page__section">
          <h2>{t("search.trending")}</h2>
          <Row className="search-page__trend">
            {mix.map((i) => (
              <div key={i.id} className="search-page__trend-item">
                <span className={`search-page__kind search-page__kind--${i.kind}`}>{t(i.kind === "movie" ? "search.kindMovie" : "search.kindSeries")}</span>
                <PosterCard item={i} metaOverride="" />
              </div>
            ))}
          </Row>
        </section>
      )}

      {searching && data && (
        <div onClickCapture={(e) => { if ((e.target as HTMLElement).closest("a")) remember(); }}>
          {all.length === 0 ? <Empty>{t("search.none", { q: debounced })}</Empty> : <>
            <div className="search-page__types" role="group" aria-label={t("search.label")}>
              {(["all", "movie", "series", "episode"] as Kind[]).filter((k) => k === "all" || counts[k] > 0).map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? "is-on" : undefined} onClick={() => setKind(k)}>
                  {t(k === "all" ? "search.all" : k === "movie" ? "search.movies" : k === "series" ? "search.shows" : "search.episodes")}<em>{counts[k]}</em>
                </button>
              ))}
            </div>
            {best && <BestResult item={best} libraryName={libs?.find((l) => l.id === best.library_id)?.name ?? ""} onPlay={() => { remember(); nav(`/play/${best.id}`); }} duration={duration} num={num} />}
            {groups.map((g) => (
              <section key={g.id} className="search-page__section">
                <h2>{g.name}<small>{t("search.results", { count: g.items.length })}</small></h2>
                <div className="catalogue__grid">
                  {(openGroups.includes(g.id) ? g.items : g.items.slice(0, PHONE_LIMIT)).map((i) => <PosterCard key={i.id} item={i} overlay={i.kind !== "episode"} wide={i.kind === "episode" && !PHONE} metaOverride={i.kind === "episode" ? undefined : ""} />)}
                </div>
                {!openGroups.includes(g.id) && g.items.length > PHONE_LIMIT && (
                  <button type="button" className="search-page__all" onClick={() => setOpenGroups([...openGroups, g.id])}>{t("search.seeAll", { count: g.items.length })}</button>
                )}
              </section>
            ))}
          </>}
        </div>
      )}
    </div>
  );
}

/** Il primo risultato in grande: sfondo, locandina, logo, voto, trama e i pulsanti per guardarlo subito. */
function BestResult({ item, libraryName, onPlay, duration, num }: { item: Item; libraryName: string; onPlay: () => void; duration: (ms: number) => string; num: (n: number, d?: number) => string }) {
  const { t } = useI18n();
  const detailId = item.kind === "episode" && item.series_id ? item.series_id : item.id;
  const { data: d } = useQuery({ queryKey: ["item", detailId], queryFn: () => api<ItemDetail>(`/api/v1/items/${detailId}`) });
  const [logoOk, setLogoOk] = useState(true);
  const title = item.kind === "episode" ? item.series_title ?? item.title : item.title;
  const meta = [item.year, item.kind === "movie" && item.runtime_ms ? duration(item.runtime_ms) : null, t(item.kind === "movie" ? "search.kindMovie" : item.kind === "series" ? "search.kindSeries" : "search.episodes")].filter(Boolean);
  const playable = item.kind === "movie" || item.kind === "episode";
  return (
    <section className="search-best">
      <div className="search-best__bg" aria-hidden>{item.images.backdrop && <img src={imageUrl(item.images.backdrop, 1280)} alt="" />}</div>
      <Link to={`/item/${item.id}`} className="search-best__poster" style={{ background: item.images.poster_color ?? undefined }} aria-label={title}>
        {item.images.poster && <img src={imageUrl(item.images.poster, 400)} alt="" />}
      </Link>
      <div className="search-best__info">
        <span className="title__eyebrow"><i aria-hidden />{t("search.best")}{libraryName ? ` · ${libraryName}` : ""}</span>
        {d?.images.logo && logoOk
          ? <img className="search-best__logo" src={imageUrl(d.images.logo)} alt={title} onError={() => setLogoOk(false)} />
          : <h3>{title}</h3>}
        <div className="search-best__meta">
          {item.community_rating ? <b>★ {num(item.community_rating, 1)}</b> : null}
          {meta.map((m, i) => <span key={i}>{m}</span>)}
        </div>
        {(d?.overview ?? item.overview) && <p>{d?.overview ?? item.overview}</p>}
        <div className="search-best__actions">
          {playable && item.available && <button type="button" className="pl-btn pl-btn--primary title__play" onClick={onPlay}><Play fill="currentColor" />{t("player.playNow")}</button>}
          <Link to={`/item/${item.id}`} className="pl-btn stage__glass"><Info />{t("hero.details")}</Link>
        </div>
      </div>
    </section>
  );
}
