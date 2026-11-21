import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Info, Plus, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { api, imageUrl, type ApiError } from "../api/client";
import type { Item, ItemDetail } from "../api/types";
import { useI18n } from "../i18n";
import { slotOf, type Featured } from "../lib/featured";
import { toast } from "./ui";

const ROTATE_MS = 7000;
const SLOT_CLASS = { "-2": "l2", "-1": "l1", "0": "c", "1": "r1", "2": "r2" } as const;

/** Il dettaglio porta logo, generi, trama completa e i file: per un episodio si usa la serie. */
/** Immagine della scheda nel carosello: la locandina, o lo sfondo per un episodio che non ne ha. */
const artOf = (item: Item) => item.images.poster ?? item.images.backdrop;

const detailIdOf = (item: Item) => (item.kind === "episode" && item.series_id ? item.series_id : item.id);

/** Badge tecnici veri, ricavati dai file del titolo: nessuno se il dettaglio non li ha. */
export function techBadges(d: ItemDetail | undefined): string[] {
  const files = d?.files ?? [];
  const video = files.flatMap((f) => f.video);
  const audio = files.flatMap((f) => f.audio);
  const out: string[] = [];
  if (video.some((v) => (v.height ?? 0) >= 2000 || (v.width ?? 0) >= 3800)) out.push("4K");
  const hdr = video.map((v) => (v.hdr ?? "").toLowerCase()).filter(Boolean);
  if (hdr.some((h) => h.includes("dolby") || h.includes("dovi"))) out.push("Dolby Vision");
  else if (hdr.length) out.push("HDR");
  const ch = Math.max(0, ...audio.map((a) => a.channels ?? 0));
  if (ch >= 8) out.push("7.1");
  else if (ch >= 6) out.push("5.1");
  return out;
}

function usePrefersReducedMotion() {
  const [reduce, set] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => set(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduce;
}

/**
 * "In scena": sfondo del titolo a tutta pagina, testo a sinistra e carosello 3D delle locandine a destra.
 * Ruota da solo e si ferma quando l'utente ci sta lavorando sopra (mouse, focus, scheda nascosta, movimento ridotto).
 */
export function HeroStage({ items }: { items: Featured[] }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [announce, setAnnounce] = useState("");
  const reduce = usePrefersReducedMotion();
  const touchX = useRef<number | null>(null);
  const count = items.length;
  const withCarousel = count >= 3;
  const current = items[Math.min(active, count - 1)];

  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  const paused = hover || focusIn || hidden || reduce || count < 2;
  useEffect(() => {
    if (paused) return;
    const id = window.setTimeout(() => setActive((a) => (a + 1) % count), ROTATE_MS);
    return () => window.clearTimeout(id);
  }, [paused, active, count]);

  // Lo sfondo del titolo successivo si scarica prima del cambio, così la dissolvenza non mostra un vuoto.
  useEffect(() => {
    const next = items[(active + 1) % count]?.item;
    if (next?.images.backdrop) new Image().src = imageUrl(next.images.backdrop, 1600) ?? "";
  }, [active, items, count]);

  const go = (i: number, manual = true) => {
    const n = ((i % count) + count) % count;
    setActive(n);
    if (manual) setAnnounce(`${items[n].item.kind === "episode" ? items[n].item.series_title ?? items[n].item.title : items[n].item.title}, ${t("hero.slide", { index: n + 1, count })}`);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); go(active - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); go(active + 1); }
  };

  if (!current) return null;
  return (
    <section
      className={`stage${withCarousel ? " stage--carousel" : ""}`}
      aria-roledescription={t("hero.carousel")}
      aria-label={t("hero.carousel")}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusIn(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false); }}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - (touchX.current ?? e.changedTouches[0].clientX);
        touchX.current = null;
        if (Math.abs(dx) > 50 && count > 1) go(active + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="stage__backdrops" aria-hidden>
        {items.map(({ item }, i) => {
          const near = slotOf(i, active, count);
          if (near === null || Math.abs(near) > 1) return null;
          return <BackdropImage key={item.id} src={imageUrl(item.images.backdrop, 1600)} on={i === active} />;
        })}
      </div>
      <div className="stage__inner">
        <HeroBody key={current.item.id} item={current.item} resume={current.resume} />
        {withCarousel && (
          <div className="stage__carousel" role="group" aria-label={t("hero.carousel")} tabIndex={0} onKeyDown={onKey}>
            <div className="stage__glow" aria-hidden>
              {artOf(current.item) && <img key={current.item.id} src={imageUrl(artOf(current.item), 200)} alt="" />}
            </div>
            <div className="stage__cards">
              {items.map(({ item }, i) => {
                const slot = slotOf(i, active, count);
                const title = item.kind === "episode" ? item.series_title ?? item.title : item.title;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`stage__card${slot === null ? " is-out" : ` is-${SLOT_CLASS[slot]}`}`}
                    tabIndex={slot === null || slot === 0 ? -1 : 0}
                    aria-hidden={slot === null}
                    aria-current={slot === 0 ? "true" : undefined}
                    aria-label={t("hero.show", { title })}
                    onClick={() => go(i)}
                  >
                    {artOf(item) && <img src={imageUrl(artOf(item), 300)} alt="" loading={slot === null ? "lazy" : "eager"} decoding="async" />}
                  </button>
                );
              })}
            </div>
            <button type="button" className="stage__arrow stage__arrow--prev" aria-label={t("hero.previous")} onClick={() => go(active - 1)}><ChevronLeft /></button>
            <button type="button" className="stage__arrow stage__arrow--next" aria-label={t("hero.next")} onClick={() => go(active + 1)}><ChevronRight /></button>
          </div>
        )}
        {count > 1 && (
          <div className="stage__dots">
            {items.map(({ item }, i) => (
              <button key={item.id} type="button" className={i === active ? "is-on" : undefined} aria-label={t("hero.slide", { index: i + 1, count })} aria-current={i === active ? "true" : undefined} onClick={() => go(i)} />
            ))}
          </div>
        )}
      </div>
      <div className="sr-only" aria-live="polite">{announce}</div>
    </section>
  );
}

/** Uno sfondo: compare in dissolvenza solo quando è caricato e attivo. */
function BackdropImage({ src, on }: { src: string | undefined; on: boolean }) {
  const [loaded, setLoaded] = useState(false);
  if (!src) return null;
  return <img className={`stage__backdrop${on && loaded ? " is-on" : ""}`} src={src} alt="" decoding="async" onLoad={() => setLoaded(true)} />;
}

function HeroBody({ item, resume }: { item: Item; resume: boolean }) {
  const { t, duration, num, date } = useI18n();
  const nav = useNavigate();
  const qc = useQueryClient();
  const detailId = detailIdOf(item);
  const { data: d } = useQuery({ queryKey: ["item", detailId], queryFn: () => api<ItemDetail>(`/api/v1/items/${detailId}`) });
  const [logoOk, setLogoOk] = useState(true);
  const [saving, setSaving] = useState(false);
  const left = item.runtime_ms ? Math.max(0, item.runtime_ms - item.user_data.position_ms) : 0;
  const eyebrow = resume
    ? [t("hero.resume"), item.kind === "episode" ? `S${item.parent_index_number} · E${item.index_number}` : null, left ? t("hero.left", { time: duration(left) }) : null]
    : [t("hero.added", { date: date(item.added_at) })];
  const rating = d?.community_rating ?? item.community_rating;
  const meta = [
    d?.year ?? item.year,
    item.kind === "movie" && item.runtime_ms ? duration(item.runtime_ms) : null,
    d?.official_rating ?? item.official_rating,
    ...(d?.genres ?? []).slice(0, 3),
  ].filter(Boolean);
  const title = item.kind === "episode" ? item.series_title ?? item.title : item.title;
  const overview = item.kind === "episode" ? item.overview : d?.overview ?? item.overview;
  const progress = resume && item.runtime_ms ? Math.min(1, item.user_data.position_ms / item.runtime_ms) : 0;
  const saved = d?.user_data.favorite ?? false;
  const badges = techBadges(d);
  const toggleSaved = async () => {
    setSaving(true);
    try {
      await api(`/api/v1/items/${detailId}/favorite`, { method: saved ? "DELETE" : "POST" });
      await qc.invalidateQueries({ queryKey: ["item", detailId] });
    } catch (error) {
      toast((error as ApiError).message || t("errors.network"));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="stage__body">
      <div className="stage__eyebrow"><i aria-hidden />{eyebrow.filter(Boolean).join(" · ")}</div>
      {d?.images.logo && logoOk
        ? <img className="stage__logo" src={imageUrl(d.images.logo)} alt={title} onError={() => setLogoOk(false)} />
        : <h2 className="stage__title">{title}</h2>}
      <div className="stage__meta">
        {meta.map((m, i) => <span key={i}>{m}</span>)}
        {rating ? <span className="stage__rating">★ {num(rating, 1)}</span> : null}
        {badges.map((b) => <span key={b} className="stage__badge">{b}</span>)}
      </div>
      {overview && <p className="stage__overview">{overview}</p>}
      <div className="stage__actions">
        <button className="pl-btn pl-btn--primary stage__play" onClick={() => nav(`/play/${item.id}`)}>
          <Play fill="currentColor" />{resume ? t("hero.resumeAction") : t("player.playNow")}
        </button>
        <button className="pl-btn stage__glass" aria-pressed={saved} disabled={saving || !d} onClick={toggleSaved}>
          {saved ? <Check /> : <Plus />}{t(saved ? "home.saved" : "nav.myList")}
        </button>
        <Link className="pl-btn stage__glass stage__info" to={`/item/${detailId}`} aria-label={t("hero.details")} title={t("hero.details")}><Info /></Link>
      </div>
      {progress > 0 && <div className="stage__progress" aria-hidden><span style={{ width: `${progress * 100}%` }} /></div>}
    </div>
  );
}
