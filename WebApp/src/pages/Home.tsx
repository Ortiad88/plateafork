import { Fragment, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { api } from "../api/client";
import type { Home as HomeData } from "../api/types";
import { PosterCard, PosterSkeleton } from "../components/PosterCard";
import { HeroStage } from "../components/Hero";
import { pickFeaturedList, topRated } from "../lib/featured";
import { useLibraries } from "../components/Layout";
import { Alert, Empty } from "../components/ui";
import { useSession } from "../session";
import { useT } from "../i18n";
import { OnAir } from "./OnAir";
import { useLiveStatus } from "./LiveTV";

export default function Home() {
  const t = useT();
  const navigate = useNavigate();
  const { me } = useSession();
  const query = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/api/v1/home") });
  const { data } = query;
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    navigate(text ? `/search?${new URLSearchParams({ q: text })}` : "/search");
  }
  const order = me?.preferences?.home_sections ?? ["resume", "listening", "on_air", "next_up", "recent"];
  const resume = order.includes("resume") ? data?.resume ?? [] : [];
  const nextUp = data?.next_up ?? [];
  const recent = data?.recent.filter((r) => r.items.length > 0) ?? [];
  const featured = pickFeaturedList(resume, recent.flatMap((r) => r.items), Math.floor(Date.now() / 86_400_000));
  const resumeRow = resume.filter((i) => !featured.some((f) => f.resume && f.item.id === i.id));
  const { data: tv } = useLiveStatus();
  const { data: libs } = useLibraries();
  const best = topRated(recent.flatMap((r) => r.items));
  // "Novità più votate" segue "Continua a guardare" (o apre la pagina se l'utente ha tolto quella sezione).
  const shown = order.includes("resume") ? order.flatMap((s) => (s === "resume" ? ["resume", "top"] : [s])) : ["top", ...order];
  const sections: Record<string, ReactNode> = {
    listening: (data?.listening?.length ?? 0) > 0 && (
      <section className="section" key="listening">
        <div className="section__head"><h2 className="t-h2">{t("home.listening")}</h2></div>
        <div className="poster-row poster-row--square">{data?.listening!.map((i) => <PosterCard key={i.id} item={i} />)}</div>
      </section>
    ),
    on_air: <OnAir key="on_air" />,
    top: best.length >= 5 && (
      <section className="section" key="top">
        <div className="section__head"><h2 className="t-h2">{t("home.topRated")}</h2></div>
        <div className="poster-row home-top">
          {best.map((i, n) => (
            <div className="home-top__item" key={i.id}><span className="home-top__num" aria-hidden>{n + 1}</span><PosterCard item={i} /></div>
          ))}
        </div>
      </section>
    ),
    resume: resumeRow.length > 0 && (
      <section className="section" key="resume">
        <div className="section__head"><h2 className="t-h2">{t("home.resume")}</h2></div>
        <div className="poster-row poster-row--wide">{resumeRow.map((i) => <PosterCard key={i.id} item={i} wide />)}</div>
      </section>
    ),
    next_up: nextUp.length > 0 && (
      <section className="section" key="next_up">
        <div className="section__head"><h2 className="t-h2">{t("home.nextUp")}</h2></div>
        <div className="poster-row poster-row--wide">{nextUp.map((i) => <PosterCard key={i.id} item={i} wide />)}</div>
      </section>
    ),
    recent: recent.map((r) => (
      <section className="section" key={r.library_id}>
        <div className="section__head">
          <h2 className="t-h2">{t("home.recentIn", { name: r.library_name })}</h2>
          <Link to={`/library/${r.library_id}`} className="t-label">{t("common.all")}</Link>
        </div>
        <div className={`poster-row${r.kind === "shows" ? " poster-row--wide" : r.kind === "audiobooks" ? " poster-row--square" : ""}`}>
          {r.items.map((i) => <PosterCard key={i.id} item={i} wide={r.kind === "shows"} />)}
        </div>
      </section>
    )),
  };
  const empty = data && data.resume.length === 0 && !data.listening?.length && nextUp.length === 0 && recent.length === 0 && !tv?.enabled;
  return (
    <div className="home">
      <header className="home-bar">
        <h1 className="sr-only">{t("nav.home")}</h1>
        <nav className="home-bar__tabs" aria-label={t("nav.libraries")}>
          <NavLink to="/" end>{t("home.forYou")}</NavLink>
          {libs?.map((l) => <NavLink key={l.id} to={`/library/${l.id}`}>{l.name}</NavLink>)}
        </nav>
        <form className="home-bar__search" role="search" onSubmit={search}>
          <button type="submit" aria-label={t("nav.search")}><Search /></button>
          <input type="search" name="q" aria-label={t("home.search")} placeholder={t("home.search")} />
        </form>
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
