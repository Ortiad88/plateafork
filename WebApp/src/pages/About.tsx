import { Database, Puzzle } from "lucide-react";
import { useSession } from "../session";
import { useT } from "../i18n";
import { Mark } from "../components/Logo";

export default function About() {
  const t = useT();
  const { info } = useSession();
  return (
    <div className="glass-center glass-center--page">
      <div className="acct__aura" aria-hidden />
      <article className="glass-card glass-card--wide">
        <header className="glass-card__head">
          <Mark size={64} />
          <div>
            <h1 className="glass-card__title">{info?.white_label ? info.name : "Platea"}</h1>
            <div className="glass-card__sub">{t(info?.white_label ? "about.taglineWhite" : "about.tagline")}</div>
          </div>
        </header>
        <dl className="glass-kv">
          <div><dt>{t("about.server")}</dt><dd>{info?.name}</dd></div>
          <div><dt>{t("about.serverVersion")}</dt><dd className="t-mono">{info?.version}</dd></div>
          <div><dt>{t("about.webVersion")}</dt><dd className="t-mono">{__APP_VERSION__}</dd></div>
          <div><dt>{t("about.license")}</dt><dd>AGPL-3.0</dd></div>
          {info?.source_url && <div><dt>{t("about.sourceCode")}</dt><dd><a href={info.source_url} target="_blank" rel="noreferrer" className="t-mono">{info.source_url}</a></dd></div>}
          <div><dt>API</dt><dd><a href="/api/v1/openapi.json" className="t-mono">/api/v1/openapi.json</a></dd></div>
        </dl>
        <section className="glass-card__section">
          <h2 className="acct-card__title"><span className="acct-card__icon" aria-hidden><Database /></span>{t("about.dataSources")}</h2>
          <p>{t("about.tmdb")}</p>
          {/* Logo approvato da TMDB, non modificato, meno in evidenza del marchio del server (requisito dei termini dell'API). */}
          <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer" aria-label="The Movie Database (TMDB)" style={{ alignSelf: "flex-start" }}>
            <img src="/attribution/tmdb.svg" alt="The Movie Database (TMDB)" style={{ height: 14, width: "auto", display: "block" }} />
          </a>
          <p className="glass-card__small">{t("about.tmdbDisclaimer")}</p>
        </section>
        <section className="glass-card__section">
          <h2 className="acct-card__title"><span className="acct-card__icon" aria-hidden><Puzzle /></span>{t("about.components")}</h2>
          <p className="glass-card__small">{t("about.componentsText")}</p>
        </section>
      </article>
    </div>
  );
}
