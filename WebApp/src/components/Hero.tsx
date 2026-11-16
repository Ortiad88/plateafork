import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Info, Bookmark } from "lucide-react";
import { api, imageUrl } from "../api/client";
import type { Item, ItemDetail } from "../api/types";
import { useI18n } from "../i18n";

/** Sceglie un titolo con sfondo, dando precedenza alle riproduzioni in corso. */
export function pickFeatured(resume: Item[], recent: Item[]): { item: Item; resume: boolean } | null {
  const r = resume.find((i) => i.available && (i.images.still || i.images.backdrop));
  if (r) return { item: r, resume: true };
  const titles = recent.filter((i) => i.available && (i.kind === "movie" || i.kind === "series"));
  const pool = titles.filter((i) => i.images.backdrop);
  const day = Math.floor(Date.now() / 86_400_000);
  if (pool.length > 0) return { item: pool[day % pool.length], resume: false };
  const playing = resume.find((item) => item.available);
  if (playing) return { item: playing, resume: true };
  return titles[0] ? { item: titles[0], resume: false } : null;
}

export function Hero({ item, resume }: { item: Item; resume: boolean }) {
  const { t, duration } = useI18n();
  const client = useQueryClient();
  const detailId = item.kind === "episode" && item.series_id ? item.series_id : item.id;
  const { data: d } = useQuery({ queryKey: ["item", detailId], queryFn: () => api<ItemDetail>(`/api/v1/items/${detailId}`) });
  const favorite = d?.user_data.favorite ?? (detailId === item.id && item.user_data.favorite);
  const save = useMutation({
    mutationFn: (on: boolean) => api(`/api/v1/items/${detailId}/favorite`, { method: on ? "POST" : "DELETE" }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["item", detailId] }),
        client.invalidateQueries({ queryKey: ["items"] }),
        client.invalidateQueries({ queryKey: ["home"] }),
      ]);
    },
  });
  const artwork = item.images.still ?? item.images.backdrop ?? d?.images.backdrop;
  const left = item.runtime_ms ? Math.max(0, item.runtime_ms - item.user_data.position_ms) : 0;
  const meta = [
    item.kind === "episode" ? `S${item.parent_index_number} · E${item.index_number}` : d?.year ?? item.year,
    ...(d?.genres ?? []).slice(0, 2),
    resume && left ? t("hero.left", { time: duration(left) }) : null,
  ].filter(Boolean);
  const title = item.kind === "episode" ? item.series_title ?? item.title : item.title;
  const progress = resume && item.runtime_ms ? Math.min(1, item.user_data.position_ms / item.runtime_ms) : 0;
  const playable = item.kind === "movie" || item.kind === "episode";
  return (
    <section className="hero" aria-label={title}>
      {artwork && <div className="hero__backdrop"><img key={artwork} src={imageUrl(artwork, 1440)} alt="" fetchPriority="high" onError={(event) => { event.currentTarget.hidden = true; }} /></div>}
      <div className="hero__body">
        <h2 className="hero__title">{title}</h2>
        {meta.length > 0 && <p className="hero__meta">{meta.join(" · ")}</p>}
        <div className="hero__actions">
          <Link className="pl-btn hero__play" to={playable ? `/play/${item.id}` : `/item/${detailId}`}>
            {playable ? <Play fill="currentColor" /> : <Info />}
            {playable ? t(resume ? "hero.resumeAction" : "player.play") : t("hero.details")}
          </Link>
          <button className="pl-btn hero__save" type="button" disabled={save.isPending || (detailId !== item.id && !d)} aria-pressed={favorite} onClick={() => save.mutate(!favorite)}>
            <Bookmark fill={favorite ? "currentColor" : "none"} />{t(favorite ? "home.saved" : "nav.myList")}
          </button>
          {playable && <Link className="icon-btn hero__details" to={`/item/${detailId}`} aria-label={t("hero.details")} title={t("hero.details")}><Info /></Link>}
        </div>
        {save.isError && <p className="hero__error" role="alert">{t("home.listError")}</p>}
        {progress > 0 && <div className="hero__progress" aria-hidden><span style={{ width: `${progress * 100}%` }} /></div>}
      </div>
    </section>
  );
}
