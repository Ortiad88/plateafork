import { Link, useSearchParams } from "react-router-dom";
import { Film, Tv, ChevronRight, ListVideo } from "lucide-react";
import { useLibraries } from "../components/Layout";
import { Empty } from "../components/ui";
import { useI18n } from "../i18n";

/** Elenco delle librerie: su telefono è la scheda "Librerie". */
export default function Libraries() {
  const { t } = useI18n();
  const { data } = useLibraries();
  const [params] = useSearchParams();
  const kind = params.get("kind");
  const filtered = kind === "movies" || kind === "shows";
  const libraries = filtered ? data?.filter((library) => library.kind === kind) : data;
  if (!data) return null;
  return (
    <div>
      <div className="page-head">
        <h1 className="t-h1">{filtered ? t(`library.${kind}`) : t("nav.libraries")}</h1>
        {filtered && <Link to="/libraries">{t("nav.libraries")}</Link>}
      </div>
      {libraries?.length === 0 && <Empty>{filtered ? t("library.empty") : t("home.empty")}</Empty>}
      <div className="pl-panel">
        {libraries?.map((l) => (
          <Link key={l.id} to={`/library/${l.id}`} className="list-row" style={{ color: "inherit", textDecoration: "none" }}>
            {l.kind === "movies" ? <Film size={20} /> : <Tv size={20} />}
            <div className="spacer"><div className="t-label">{l.name}</div><div className="t-small subtle">{t(l.kind === "movies" ? "library.countMovies" : "library.countShows", { count: l.item_count })}</div></div>
            <ChevronRight size={18} className="subtle" />
          </Link>
        ))}
        <Link to="/playlists" className="list-row" style={{ color: "inherit", textDecoration: "none" }}>
          <ListVideo size={20} />
          <div className="spacer"><div className="t-label">{t("nav.playlists")}</div></div>
          <ChevronRight size={18} className="subtle" />
        </Link>
      </div>
    </div>
  );
}
