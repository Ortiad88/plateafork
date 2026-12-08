import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Item, Page, StreamingDetail } from "../api/types";
import { PosterCard, PosterSkeleton } from "../components/PosterCard";
import { Empty, SelectField } from "../components/ui";
import { useI18n } from "../i18n";

/**
 * Griglia del catalogo con ordinamento, tipo e (a scelta) genere, a pagine infinite. `fixed` = filtri fissi
 * (`genre`, `studio`, `service`, `kind`); se `kind` è fisso il selettore del tipo non compare.
 */
export function CatalogGrid({ fixed, head, withGenre = false }: { fixed: Record<string, string>; head?: ReactNode; withGenre?: boolean }) {
  const { t } = useI18n();
  const [sort, setSort] = useState("added");
  const [kind, setKind] = useState("");
  const [genre, setGenre] = useState("");
  const params = new URLSearchParams({ sort, order: sort === "title" ? "asc" : "desc", limit: "60", ...fixed });
  if (kind && !fixed.kind) params.set("kind", kind);
  if (genre) params.set("genre", genre);
  const genres = useQuery({
    queryKey: ["genres", "all"],
    queryFn: () => api<{ items: { name: string; count: number }[] }>("/api/v1/genres"),
    enabled: withGenre,
    staleTime: 600_000,
  });
  const q = useInfiniteQuery({
    queryKey: ["items", "browse", params.toString()],
    queryFn: ({ pageParam }) => api<Page<Item>>(`/api/v1/items?${params}${pageParam ? `&cursor=${pageParam}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (p) => p.next_cursor ?? undefined,
    enabled: Object.keys(fixed).length > 0,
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
  return (
    <div>
      <div className="page-head">
        <div>{head}</div>
        <div className="row">
          <SelectField label={t("library.sort")} value={sort} onChange={setSort} options={[
            { value: "rating", label: t("library.sortRating") }, { value: "year", label: t("library.sortYear") },
            { value: "added", label: t("library.sortAdded") }, { value: "title", label: t("library.sortTitle") },
          ]} />
          {!fixed.kind && (
            <SelectField label={t("browse.kind")} value={kind} onChange={setKind} options={[
              { value: "", label: t("library.filterAll") }, { value: "movie", label: t("library.movies") }, { value: "series", label: t("library.shows") },
            ]} />
          )}
          {withGenre && (
            <SelectField label={t("streaming.genre")} value={genre} onChange={setGenre} options={[
              { value: "", label: t("streaming.genreAll") }, ...(genres.data?.items ?? []).map((g) => ({ value: g.name, label: g.name })),
            ]} />
          )}
        </div>
      </div>
      {q.isSuccess && items.length === 0 ? (
        <Empty>{t("library.empty")}</Empty>
      ) : (
        <div className="poster-grid">
          {items.map((i) => <PosterCard key={i.id} item={i} />)}
          {(q.isLoading || q.isFetchingNextPage) && <PosterSkeleton count={q.isLoading ? 18 : 6} />}
        </div>
      )}
      <div ref={sentinel} style={{ height: 1 }} />
    </div>
  );
}

/** Film e serie di tutte le librerie con un genere, uno studio o un servizio: `/browse?genre=Commedia`, `/browse?service=1&kind=movie`. */
export default function Browse() {
  const { t } = useI18n();
  const [urlParams] = useSearchParams();
  const fixed: Record<string, string> = {};
  for (const k of ["genre", "studio", "service", "kind"]) {
    const v = urlParams.get(k);
    if (v) fixed[k] = v;
  }
  const service = useQuery({
    queryKey: ["streaming", fixed.service],
    queryFn: () => api<StreamingDetail>(`/api/v1/streaming/${fixed.service}`),
    enabled: !!fixed.service,
  });
  const label = fixed.genre ? t("browse.genre") : fixed.studio ? t("browse.studio") : t("browse.service");
  const title = fixed.genre || fixed.studio || service.data?.service.name || "";
  return (
    <CatalogGrid key={urlParams.toString()} fixed={fixed} withGenre={!!fixed.service}
      head={<><div className="t-label subtle">{label}</div><h1 className="t-h1">{title}</h1></>} />
  );
}
