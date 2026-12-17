import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { api } from "../../api/client";
import { Alert, Confirm, Empty, SelectField, Switch, TextField, toast } from "../../components/ui";
import { useI18n } from "../../i18n";

interface MergeFolder { library_id: string; library: string; root: string; folder: string; key: string; main: boolean; attached: boolean; episodes: number; size: number }
interface MergedSeries {
  id: string; title: string; year: number | null; tmdb: string | null; library: string; category: "live" | "anime" | "cartoon" | null;
  suggested_library: string | null; cross_library: boolean; folders: MergeFolder[]; duplicates: string[]; merged_at: number | null;
}
interface IssueSeries { id: string; title: string; year: number | null; library: string; library_id: string; key: string | null; root: string | null; folder: string | null; episodes: number }
interface MergeData {
  enabled: boolean;
  libraries: { id: string; name: string; role: string }[];
  merged: MergedSeries[];
  issues: { tmdb: string; reason: string; series: IssueSeries[] }[];
}

const ROLES = ["", "live", "anime", "cartoon", "separate"] as const;
type Filter = "all" | "same" | "cross" | "dupes" | "move";

/** Amministrazione › Serie unite: serie divise in più cartelle unite come fa Plex, con le cartelle da sistemare a mano. */
export default function AdminSeriesMerge() {
  const { t, num, bytes, dateTime } = useI18n();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin", "series-merge"], queryFn: () => api<MergeData>("/api/v1/admin/series-merge") });
  const reload = () => qc.invalidateQueries({ queryKey: ["admin", "series-merge"] });
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [separating, setSeparating] = useState<{ s: MergedSeries; f: MergeFolder } | null>(null);

  const run = async () => {
    setBusy(true);
    try {
      const r = await api<{ merged: number; issues: number; waiting: number }>("/api/v1/admin/series-merge/run", { method: "POST" });
      toast(t("admin.seriesMerge.runDone", { merged: num(r.merged), issues: num(r.issues), waiting: num(r.waiting) }));
      reload();
    } finally {
      setBusy(false);
    }
  };
  const setRole = async (id: string, role: string) => {
    await api(`/api/v1/admin/series-merge/libraries/${id}`, { method: "PUT", body: { role } });
    reload();
  };
  const setEnabled = async (enabled: boolean) => {
    await api("/api/v1/admin/series-merge/enabled", { method: "PUT", body: { enabled } });
    reload();
  };
  const force = async (tmdb: string) => {
    await api("/api/v1/admin/series-merge/force", { method: "POST", body: { tmdb } });
    toast(t("admin.seriesMerge.forced"));
    reload();
  };

  const merged = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.merged ?? []).filter((s) => {
      if (needle && !s.title.toLowerCase().includes(needle) && !s.folders.some((f) => f.folder.toLowerCase().includes(needle))) return false;
      if (filter === "same") return !s.cross_library;
      if (filter === "cross") return s.cross_library;
      if (filter === "dupes") return s.duplicates.length > 0;
      if (filter === "move") return !!s.suggested_library;
      return true;
    });
  }, [data, filter, q]);

  const rolesSet = (data?.libraries ?? []).some((l) => l.role !== "");
  return (
    <div className="stack-lg">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><div className="adm-head"><span className="adm-eyebrow"><i aria-hidden />{t("nav.admin")}</span><h1 className="t-h1">{t("admin.seriesMerge.title")}</h1></div><div className="page-head__sub t-small subtle">{t("admin.seriesMerge.help")}</div></div>
        <button className="pl-btn pl-btn--secondary" disabled={busy || !data?.enabled} onClick={run}><RefreshCw />{t("admin.seriesMerge.run")}</button>
      </div>

      <section className="stack">
        <h2 className="t-h2">{t("admin.seriesMerge.libraries")}</h2>
        <div className="t-small subtle">{t("admin.seriesMerge.librariesHelp")}</div>
        <div className="pl-panel panel-pad stack">
          {data?.libraries.map((l) => (
            <SelectField key={l.id} label={l.name} value={l.role} onChange={(v) => setRole(l.id, v)} options={ROLES.map((r) => ({ value: r, label: t(`admin.seriesMerge.role.${r || "none"}`) }))} />
          ))}
          <Switch checked={!!data?.enabled} onChange={setEnabled} label={t("admin.seriesMerge.enabled")} hint={t("admin.seriesMerge.enabledHint")} disabled={!data?.enabled && !rolesSet} />
        </div>
      </section>

      {data && !data.enabled && <Alert tone="warning">{t("admin.seriesMerge.off")}</Alert>}

      <section className="stack">
        <h2 className="t-h2">{t("admin.seriesMerge.issues", { count: data?.issues.length ?? 0 })}</h2>
        <div className="t-small subtle">{t("admin.seriesMerge.issuesHelp")}</div>
        {data?.issues.length === 0 && <Empty>{t("admin.seriesMerge.noIssues")}</Empty>}
        {data?.issues.map((g) => (
          <div className="pl-panel panel-pad stack" key={g.tmdb} style={{ gap: 8 }}>
            <div className="row row--between" style={{ gap: 12, flexWrap: "wrap" }}>
              <div><div className="t-label">{g.series[0]?.title}</div><div className="t-small subtle">{g.reason} · TMDB {g.tmdb}</div></div>
              <button className="pl-btn pl-btn--secondary pl-btn--sm" onClick={() => force(g.tmdb)}>{t("admin.seriesMerge.force")}</button>
            </div>
            {g.series.map((s) => (
              <div className="list-row" key={s.id}>
                <span className="spacer">
                  <Link to={`/item/${s.id}`}>{s.folder || s.key}</Link>
                  <span className="t-small subtle"> · {s.library}{s.root ? ` · ${s.root}` : ""}</span>
                </span>
                <strong>{t("admin.seriesMerge.episodes", { count: s.episodes })}</strong>
              </div>
            ))}
          </div>
        ))}
      </section>

      <section className="stack">
        <h2 className="t-h2">{t("admin.seriesMerge.merged", { count: data?.merged.length ?? 0 })}</h2>
        <div className="t-small subtle">{t("admin.seriesMerge.mergedHelp")}</div>
        <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <SelectField label={t("admin.seriesMerge.filter")} value={filter} onChange={(v) => setFilter(v as Filter)} options={(["all", "same", "cross", "dupes", "move"] as const).map((f) => ({ value: f, label: t(`admin.seriesMerge.filters.${f}`) }))} />
          <TextField label={t("admin.seriesMerge.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {isLoading && <div className="t-small subtle">…</div>}
        {data && merged.length === 0 && <Empty>{t("admin.seriesMerge.noMerged")}</Empty>}
        {merged.map((s) => {
          const main = s.folders.find((f) => f.main) ?? s.folders[0];
          return (
            <div className="pl-panel panel-pad stack" key={s.id} style={{ gap: 8 }}>
              <div className="row row--between" style={{ gap: 12, flexWrap: "wrap" }}>
                <div>
                  <div className="t-label"><Link to={`/item/${s.id}`}>{s.title}{s.year ? ` (${s.year})` : ""}</Link></div>
                  <div className="t-small subtle">
                    {s.cross_library ? t("admin.seriesMerge.kindCross") : t("admin.seriesMerge.kindSame")} · {t("admin.seriesMerge.inLibrary", { library: s.library })}
                    {s.tmdb && <> · TMDB {s.tmdb}</>}
                    {s.merged_at && <> · {dateTime(s.merged_at)}</>}
                  </div>
                </div>
              </div>
              {s.folders.map((f) => (
                <div className="list-row" key={`${f.library_id}/${f.root}/${f.folder}`}>
                  <span className="spacer">
                    <span className="t-label">{f.folder || "—"}</span>
                    <span className="t-small subtle"> · {f.library} · {f.root}</span>
                    {f.main && <span className="pl-badge" style={{ marginLeft: 8 }}>{t("admin.seriesMerge.main")}</span>}
                  </span>
                  <span className="t-small">{t("admin.seriesMerge.episodes", { count: f.episodes })} · {bytes(f.size)}</span>
                  {f.attached && <button className="pl-btn pl-btn--ghost pl-btn--sm" onClick={() => setSeparating({ s, f })}>{t("admin.seriesMerge.separate")}</button>}
                </div>
              ))}
              {s.duplicates.length > 0 && <div className="t-small">{t("admin.seriesMerge.duplicates", { count: s.duplicates.length })}: {s.duplicates.slice(0, 30).join(", ")}{s.duplicates.length > 30 ? " …" : ""}</div>}
              <div className="t-small subtle">
                {s.suggested_library
                  ? t("admin.seriesMerge.suggestLibrary", { library: s.suggested_library })
                  : main && t("admin.seriesMerge.suggestFolder", { folder: main.folder, root: main.root })}
              </div>
            </div>
          );
        })}
      </section>

      {separating && (
        <Confirm
          title={t("admin.seriesMerge.separateTitle")}
          message={t("admin.seriesMerge.separateMessage", { folder: separating.f.folder, title: separating.s.title })}
          confirmLabel={t("admin.seriesMerge.separate")}
          onClose={() => setSeparating(null)}
          onConfirm={async () => {
            await api("/api/v1/admin/series-merge/separate", { method: "POST", body: { series_id: separating.s.id, library_id: separating.f.library_id, key: separating.f.key } });
            setSeparating(null);
            toast(t("admin.seriesMerge.separated"));
            reload();
          }}
        />
      )}
    </div>
  );
}
