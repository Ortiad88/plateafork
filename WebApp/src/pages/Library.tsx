import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Search as SearchIcon, LayoutGrid, List } from "lucide-react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Item, Library as Lib, Page } from "../api/types";
import { PosterCard, PosterSkeleton } from "../components/PosterCard";
import { Alert, Empty } from "../components/ui";
import { FilterPill } from "../components/FilterPill";
import { imageUrl } from "../api/client";
import { useI18n } from "../i18n";

const LETTERS = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export default function Library() {
  const { id } = useParams();
  const { t } = useI18n();
  const [sort, setSort] = useState("title");
  const [filter, setFilter] = useState("all");
  const [genre, setGenre] = useState("");
  const [letter, setLetter] = useState("");
  const [decade, setDecade] = useState("");
  const [video, setVideo] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  // Ricerca nella libreria: nell'indirizzo, così "indietro" dal dettaglio ritrova i risultati.
  const [urlParams, setUrlParams] = useSearchParams();
  const [text, setText] = useState(() => urlParams.get("q") ?? "");
  const [query, setQuery] = useState(() => (urlParams.get("q") ?? "").trim());
  useEffect(() => {
    const h = setTimeout(() => {
      const v = text.trim();
      setQuery(v);
      setUrlParams(v ? { q: v } : {}, { replace: true });
    }, 200);
    return () => clearTimeout(h);
  }, [text, setUrlParams]);
  const { data: lib } = useQuery({ queryKey: ["libraries", id], queryFn: () => api<Lib>(`/api/v1/libraries/${id}`) });
  const { data: genres } = useQuery({ queryKey: ["genres", id], queryFn: () => api<{ items: { name: string; count: number }[] }>(`/api/v1/genres?library_id=${id}`).then((r) => r.items) });
  const order = sort === "title" ? "asc" : "desc";
  const params = new URLSearchParams({ library_id: id!, sort, order, limit: "60" });
  if (filter === "unplayed") params.set("played", "false");
  if (filter === "played") params.set("played", "true");
  if (filter === "favorite") params.set("favorite", "true");
  if (filter === "collections") params.set("kind", "collection");
  if (genre) params.set("genre", genre);
  if (decade) params.set("decade", decade);
  if (video) params.set("video", video);
  if (query) params.set("q", query);
  else if (letter && sort === "title") params.set("letter", letter);
  const q = useInfiniteQuery({
    queryKey: ["items", params.toString()],
    queryFn: ({ pageParam }) => api<Page<Item>>(`/api/v1/items?${params}${pageParam ? `&cursor=${pageParam}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (p) => p.next_cursor ?? undefined,
  });
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage(); }, { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [q]);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const books = lib?.kind === "audiobooks";
  // Luce in alto: lo sfondo del primo titolo che ne ha uno, molto sfocato.
  const aura = items.find((i) => i.images.backdrop)?.images.backdrop;
  const all = t("library.filterAll");
  const genreList = [...(genres ?? [])].sort((a, b) => b.count - a.count);
  return (
    <div className="catalogue catalogue--glass">
      <div className="catalogue__aura" aria-hidden>{aura && <img key={aura} src={imageUrl(aura, 800)} alt="" />}</div>
      <header className="catalogue__top">
        <div>
          <div className="title__eyebrow"><i aria-hidden />{t(books ? "library.eyebrowBooks" : lib?.kind === "movies" ? "library.eyebrowMovies" : "library.eyebrowShows")}</div>
          <h1 className="catalogue__name">{lib?.name}</h1>
          {lib && <div className="catalogue__count">{t(lib.kind === "movies" ? "library.countMovies" : books ? "library.countAudiobooks" : "library.countShows", { count: lib.item_count })}</div>}
        </div>
        <label className="catalogue__search">
          <SearchIcon aria-hidden />
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label={t("library.searchIn", { name: lib?.name ?? "" })}
            placeholder={`${t("library.searchIn", { name: lib?.name ?? "" })}…`} />
        </label>
      </header>

      <div className="catalogue__toolbar">
        {genreList.length > 0 && (
          <div className="catalogue__genres" role="group" aria-label={t("library.genre")}>
            {[{ name: "", label: all }, ...genreList.map((g) => ({ name: g.name, label: g.name }))].map((g) => (
              <button key={g.name || "all"} type="button" className={genre === g.name ? "is-on" : undefined} aria-pressed={genre === g.name} onClick={() => setGenre(g.name)}>{g.label}</button>
            ))}
          </div>
        )}
        <div className="catalogue__pills">
          <FilterPill label={t("library.decade")} value={decade} onChange={setDecade} options={[
            { value: "", label: all },
            ...[2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950].map((d) => ({ value: String(d), label: t("library.decadeLabel", { d: String(d).slice(2) }) })),
            { value: "1940", label: t("library.decadeOld") },
          ]} />
          <FilterPill label={t("library.filter")} value={filter} onChange={setFilter} options={[
            { value: "all", label: all },
            ...(books
              ? [{ value: "unplayed", label: t("library.filterUnfinished") }, { value: "played", label: t("library.filterFinished") }]
              : [{ value: "unplayed", label: t("library.filterUnplayed") }, { value: "played", label: t("library.filterPlayed") }]),
            { value: "favorite", label: t("library.filterFavorite") },
            ...(lib?.kind === "movies" ? [{ value: "collections", label: t("library.filterCollections") }] : []),
            ...(books ? [{ value: "collections", label: t("library.filterSeries") }] : []),
          ]} />
          {!books && <FilterPill label={t("library.video")} value={video} onChange={setVideo} options={[
            { value: "", label: all }, { value: "4k", label: "4K" }, { value: "1080", label: "1080p" }, { value: "720", label: "720p" }, { value: "sd", label: "SD" }, { value: "hdr", label: "HDR" },
          ]} />}
          <FilterPill label={t("library.sort")} value={sort} onChange={setSort} options={[
            { value: "title", label: t("library.sortTitle") }, { value: "added", label: t("library.sortAdded") }, { value: "year", label: t("library.sortYear") },
            { value: "rating", label: t("library.sortRating") }, { value: "played", label: books ? t("library.sortListened") : t("library.sortPlayed") },
          ]} />
          <div className="catalogue__views" role="group" aria-label={t("library.view")}>
            <button type="button" onClick={() => setView("grid")} aria-pressed={view === "grid"} aria-label={t("library.grid")} title={t("library.grid")}><LayoutGrid /></button>
            <button type="button" onClick={() => setView("list")} aria-pressed={view === "list"} aria-label={t("library.list")} title={t("library.list")}><List /></button>
          </div>
        </div>
      </div>

      {sort === "title" && !query && (
        <nav className="catalogue__az" aria-label={t("library.letters")}>
          {LETTERS.map((l) => <button key={l} type="button" className={letter === l ? "is-on" : undefined} aria-pressed={letter === l} onClick={() => setLetter(letter === l ? "" : l)}>{l}</button>)}
        </nav>
      )}
      {q.isSuccess && items.length === 0 ? (
        <Empty>{query ? t("search.none", { q: query }) : t("library.empty")}</Empty>
      ) : (
        <div className={view === "list" ? "catalogue__list" : `catalogue__grid${books ? " catalogue__grid--square" : ""}`}>
          {items.map((i) => view === "list"
            ? <PosterCard key={i.id} item={i} />
            : <PosterCard key={i.id} item={i} overlay={!books} metaOverride={books ? undefined : ""} />)}
          {(q.isLoading || q.isFetchingNextPage) && <PosterSkeleton count={q.isLoading ? 16 : 8} />}
        </div>
      )}
      {q.isError && <Alert tone="danger"><div className="row">{t("home.loadError")}<button className="pl-btn pl-btn--secondary" onClick={() => q.refetch()}>{t("common.retry")}</button></div></Alert>}
      <div ref={sentinel} style={{ height: 1 }} />
    </div>
  );
}
