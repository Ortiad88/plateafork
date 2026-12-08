import { Fragment, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Home as HomeData, Trending } from "../api/types";
import { PosterCard, PosterSkeleton } from "../components/PosterCard";
import { HeroStage } from "../components/Hero";
import { pickFeaturedList, seriesCards, topRated } from "../lib/featured";
import { QuickSearch } from "../components/QuickSearch";
import { Row } from "../components/Row";
import { Alert, Empty } from "../components/ui";
import { useSession } from "../session";
import { useT } from "../i18n";
import { OnAir } from "./OnAir";
import { useLiveStatus } from "./LiveTV";
import { ServicesRow } from "./Streaming";
import { homeOrder } from "../lib/homeOrder";

export default function Home() {
  const t = useT();
  const { me } = useSession();
  const query = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/api/v1/home") });
  const { data } = query;
  const order = me?.preferences?.home_sections ?? ["resume", "services", "listening", "on_air", "next_up", "recent"];
  const resume = order.includes("resume") ? data?.resume ?? [] : [];
  const nextUp = data?.next_up ?? [];
  const recent = data?.recent.filter((r) => r.items.length > 0) ?? [];
  const featured = pickFeaturedList(resume, recent.flatMap((r) => r.items), Math.floor(Date.now() / 86_400_000));
  const resumeRow = resume.filter((i) => !featured.some((f) => f.resume && f.item.id === i.id));
  const { data: tv } = useLiveStatus();
  const best = topRated(recent.flatMap((r) => r.items));
  const { data: trending } = useQuery({ queryKey: ["home", "trending"], queryFn: () => api<Trending>("/api/v1/home/trending"), staleTime: 3_600_000, retry: false });
  const trendMovies = trending?.movies.slice(0, 10) ?? [];
  const trendShows = trending?.shows.slice(0, 10) ?? [];
  // "Novità più votate" segue "Continua a guardare" (o apre la pagina se l'utente ha tolto quella sezione).
  // La fila dei servizi, se segue "Continua a guardare", resta prima di "Di tendenza".
  const shown = homeOrder(order);
  const sections: Record<string, ReactNode> = {
    listening: (data?.listening?.length ?? 0) > 0 && (
      <section className="section" key="listening">
        <div className="section__head"><h2 className="t-h2">{t("home.listening")}</h2></div>
        <Row className="poster-row--square">{data?.listening!.map((i) => <PosterCard key={i.id} item={i} />)}</Row>
      </section>
    ),
    on_air: <OnAir key="on_air" />,
    services: <ServicesRow key="services" />,
    // Classifiche numerate: di tendenza su TMDB (film e serie); senza TMDB, le novità con il voto più alto.
    top: (trendMovies.length + trendShows.length > 0
      ? [["home.trendingMovies", trendMovies], ["home.trendingShows", trendShows]] as const
      : [["home.topRated", best.length >= 5 ? best : []]] as const
    ).map(([title, items]) => items.length > 0 && (
      <section className="section" key={title}>
        <div className="section__head"><h2 className="t-h2">{t(title)}</h2></div>
        <Row className="home-top">
          {items.map((i, n) => (
            <div className="home-top__item" key={i.id}><span className="home-top__num" aria-hidden>{n + 1}</span><PosterCard item={i} metaOverride="" /></div>
          ))}
        </Row>
      </section>
    )),
    resume: resumeRow.length > 0 && (
      <section className="section" key="resume">
        <div className="section__head"><h2 className="t-h2">{t("home.resume")}</h2></div>
        <Row className="poster-row--wide">{resumeRow.map((i) => <PosterCard key={i.id} item={i} wide />)}</Row>
      </section>
    ),
    next_up: nextUp.length > 0 && (
      <section className="section" key="next_up">
        <div className="section__head"><h2 className="t-h2">{t("home.nextUp")}</h2></div>
        <Row className="poster-row--wide">{nextUp.map((i) => <PosterCard key={i.id} item={i} wide />)}</Row>
      </section>
    ),
    recent: recent.map((r) => (
      <section className="section" key={r.library_id}>
        <div className="section__head">
          <h2 className="t-h2">{t("home.recentIn", { name: r.library_name })}</h2>
          <Link to={`/library/${r.library_id}`} className="t-label">{t("common.all")}</Link>
        </div>
        {/* Serie: una locandina per serie invece dei singoli episodi. Film e serie: solo il titolo; audiolibri: autori. */}
        <Row className={r.kind === "audiobooks" ? "poster-row--square" : ""}>
          {(r.kind === "shows" ? seriesCards(r.items) : r.items).map((i) => <PosterCard key={i.id} item={i} metaOverride={r.kind === "audiobooks" ? undefined : ""} />)}
        </Row>
      </section>
    )),
  };
  const empty = data && data.resume.length === 0 && !data.listening?.length && nextUp.length === 0 && recent.length === 0 && !tv?.enabled;
  return (
    <div className="home">
      <header className="home-bar">
        <h1 className="sr-only">{t("nav.home")}</h1>
        <QuickSearch />
      </header>
      {query.isPending && (
        <div aria-busy="true" aria-label={t("common.loading")}>
          <div className="hero skeleton" />
          <div className="poster-row poster-row--wide"><PosterSkeleton count={4} wide /></div>
        </div>
      )}
      {query.isError && !data && (
        <Alert tone="danger">
          <div className="row">{t("home.loadError")}<button className="pl-btn pl-btn--secondary" onClick={() => query.refetch()}>{t("common.retry")}</button></div>
        </Alert>
      )}
      {empty && (
        <Empty action={me?.is_admin ? <Link className="pl-btn pl-btn--primary" to="/admin/libraries">{t("home.addLibrary")}</Link> : undefined}>
          {me?.is_admin ? t("home.emptyAdmin") : t("home.empty")}
        </Empty>
      )}
      {featured.length > 0 && <HeroStage items={featured} />}
      {data && shown.map((s) => <Fragment key={s}>{sections[s]}</Fragment>)}
    </div>
  );
}
