import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Item, Page } from "../api/types";
import { PosterCard, PosterSkeleton } from "../components/PosterCard";
import { Alert, Empty } from "../components/ui";
import { useT } from "../i18n";

export default function MyList() {
  const t = useT();
  const query = useInfiniteQuery({
    queryKey: ["items", "favorites"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ favorite: "true", limit: "60" });
      if (pageParam) params.set("cursor", pageParam);
      return api<Page<Item>>(`/api/v1/items?${params}`);
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <div className="page-head">
        <h1 className="t-h1">{t("nav.myList")}</h1>
        <Link to="/playlists">{t("nav.playlists")}</Link>
      </div>
      {query.isError && <Alert tone="danger">{t("home.loadError")}</Alert>}
      {query.isPending && <div className="poster-grid" aria-busy="true"><PosterSkeleton /></div>}
      {query.isSuccess && items.length === 0 && <Empty>{t("home.listEmpty")}</Empty>}
      {items.length > 0 && <div className="poster-grid">{items.map((item) => <PosterCard key={item.id} item={item} />)}</div>}
      {query.hasNextPage && (
        <div className="page-head page-head__sub">
          <button className="pl-btn pl-btn--secondary" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{t("home.more")}</button>
        </div>
      )}
    </>
  );
}
