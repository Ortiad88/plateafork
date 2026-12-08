import { useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { api, imageUrl } from "../api/client";
import type { Item, Page, StreamingDetail, StreamingList, StreamingService, StreamingTile } from "../api/types";
import { HeroStage } from "../components/Hero";
import { PosterCard, PosterSkeleton } from "../components/PosterCard";
import { Row } from "../components/Row";
import { Empty } from "../components/ui";
import { useT } from "../i18n";
import { CatalogGrid } from "./Browse";

/** Vetrina e fila in Home condividono la stessa richiesta. */
export function useStreaming() {
  return useQuery({ queryKey: ["streaming"], queryFn: () => api<StreamingList>("/api/v1/streaming"), staleTime: 600_000, retry: false });
}

/** Colori del servizio: solo sul suo riquadro e sul chip. */
const tint = (s: StreamingService) => ({ "--svc": s.color, "--svc-dark": s.color_dark }) as CSSProperties;

function SvcLogo({ s, className }: { s: StreamingService; className?: string }) {
  return s.logo_url ? <img className={className} src={s.logo_url} alt="" loading="lazy" /> : <span className={`${className ?? ""} svc-logo--text`} aria-hidden>{s.name.slice(0, 1)}</span>;
}

function Tile({ s }: { s: StreamingTile }) {
  const t = useT();
  return (
    <Link to={`/streaming/${s.id}`} className="svc-tile" style={tint(s)}>
      <span className="svc-tile__top"><SvcLogo s={s} className="svc-tile__logo" /><span className="svc-tile__name">{s.name}</span></span>
      <span className="svc-tile__count">{t("streaming.count", { movies: s.movies, shows: s.shows })}</span>
      <span className="svc-tile__fan" aria-hidden>
        {s.posters.slice(0, 5).map((p) => p.images.poster && <span key={p.id} style={{ backgroundImage: `url(${imageUrl(p.images.poster, 120)})` }} />)}
      </span>
    </Link>
  );
}

/** Fila della Home: loghi dei servizi sul loro colore. */
export function ServicesRow() {
  const t = useT();
  const { data } = useStreaming();
  if (!data?.show_home || data.services.length === 0) return null;
  return (
    <section className="section">
      <div className="section__head">
        <h2 className="t-h2">{t("streaming.yourServices")}</h2>
        <Link to="/streaming" className="t-label">{t("common.all")}</Link>
      </div>
      <Row className="svc-strip">
        {data.services.map((s) => (
          <Link key={s.id} to={`/streaming/${s.id}`} className="svc-tile svc-tile--small" style={tint(s)} aria-label={s.name}>
            <SvcLogo s={s} className="svc-tile__logo" />
            <span className="svc-tile__name">{s.name}</span>
          </Link>
        ))}
      </Row>
    </section>
  );
}

function Credit() {
  const t = useT();
  return <p className="svc-credit">{t("streaming.credit")}</p>;
}

/** `/streaming`: i servizi con titoli nelle librerie dell'utente. */
export default function Streaming() {
  const t = useT();
  const { data, isPending } = useStreaming();
  return (
    <div className="streaming">
      <div className="page-head">
        <div>
          <h1 className="t-h1">{t("streaming.title")}</h1>
          <p className="subtle">{t("streaming.subtitle")}</p>
        </div>
      </div>
      {isPending && <div className="svc-grid"><div className="svc-tile skeleton" /><div className="svc-tile skeleton" /><div className="svc-tile skeleton" /></div>}
      {data && data.services.length === 0 && <Empty>{t("streaming.empty")}</Empty>}
      {data && data.services.length > 0 && <div className="svc-grid">{data.services.map((s) => <Tile key={s.id} s={s} />)}</div>}
      <Credit />
    </div>
  );
}

function ServiceRow({ id, title, kind, sort, see }: { id: string; title: string; kind?: string; sort: string; see: string }) {
  const t = useT();
  const params = new URLSearchParams({ service: id, sort, order: "desc", limit: "20" });
  if (kind) params.set("kind", kind);
  const { data, isPending } = useQuery({ queryKey: ["items", "service-row", params.toString()], queryFn: () => api<Page<Item>>(`/api/v1/items?${params}`) });
  if (!isPending && !data?.items.length) return null;
  return (
    <section className="section">
      <div className="section__head">
        <h2 className="t-h2">{title}</h2>
        <Link to={see} className="t-label">{t("streaming.seeAll")}</Link>
      </div>
      <Row>{isPending ? <PosterSkeleton count={6} /> : data!.items.map((i) => <PosterCard key={i.id} item={i} metaOverride="" />)}</Row>
    </section>
  );
}

/** `/streaming/:id`: titoli in evidenza, schede Tutto / Film / Serie TV. */
export function StreamingService() {
  const t = useT();
  const { id = "" } = useParams();
  const [tab, setTab] = useState<"" | "movie" | "series">("");
  const { data, isError } = useQuery({ queryKey: ["streaming", id], queryFn: () => api<StreamingDetail>(`/api/v1/streaming/${id}`) });
  if (isError) return <Empty>{t("streaming.empty")}</Empty>;
  const s = data?.service;
  const browse = (kind?: string) => `/browse?service=${id}${kind ? `&kind=${kind}` : ""}`;
  return (
    <div className="home streaming">
      <Link to="/streaming" className="svc-back"><ArrowLeft />{t("streaming.back")}</Link>
      {s && data.featured.length > 0 && (
        <div className="svc-hero" style={tint(s)}>
          <HeroStage items={data.featured.map((item) => ({ item, resume: false }))} />
          <span className="svc-chip"><SvcLogo s={s} className="svc-chip__logo" />{t("streaming.on", { name: s.name })}</span>
        </div>
      )}
      {s && data.featured.length === 0 && (
        <div className="page-head"><h1 className="t-h1 svc-title" style={tint(s)}><SvcLogo s={s} className="svc-chip__logo" />{s.name}</h1></div>
      )}
      <div className="svc-tabs" role="tablist">
        {([["", "streaming.all"], ["movie", "streaming.movies"], ["series", "streaming.shows"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t(label)}</button>
        ))}
      </div>
      {s && tab === "" && <>
        <ServiceRow id={id} title={t("streaming.moviesOn", { name: s.name })} kind="movie" sort="rating" see={browse("movie")} />
        <ServiceRow id={id} title={t("streaming.showsOn", { name: s.name })} kind="series" sort="rating" see={browse("series")} />
        <ServiceRow id={id} title={t("streaming.recent")} sort="added" see={browse()} />
      </>}
      {tab !== "" && <CatalogGrid key={tab} fixed={{ service: id, kind: tab }} withGenre />}
      <Credit />
    </div>
  );
}
