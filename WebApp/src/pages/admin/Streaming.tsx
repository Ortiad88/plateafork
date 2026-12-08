import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pencil, RefreshCw, Upload } from "lucide-react";
import { api, getToken, serverUrl } from "../../api/client";
import type { StreamingAdmin, StreamingAdminService } from "../../api/types";
import { Alert, Confirm, Dialog, Empty, SelectField, Switch, TextField, toast } from "../../components/ui";
import { useI18n } from "../../i18n";

const CATEGORIES = ["flatrate", "free", "ads", "rent", "buy"] as const;
interface StreamingSettings { categories: string[]; refresh_weekday: number; refresh_hour: number; show_home: boolean; country: string }

/** Amministrazione › Streaming: servizi mostrati, provider trovati, impostazioni e stato dell'aggiornamento. */
export default function AdminStreaming() {
  const { t, num } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "streaming"], queryFn: () => api<StreamingAdmin>("/api/v1/admin/streaming") });
  const settings = useQuery({ queryKey: ["admin", "settings"], queryFn: () => api<{ values: Record<string, unknown> }>("/api/v1/admin/settings") });
  const cfg = settings.data?.values.streaming as StreamingSettings | undefined;
  const [editing, setEditing] = useState<number | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin", "streaming"] }); qc.invalidateQueries({ queryKey: ["streaming"] }); };
  const call = async (path: string, method: string, body?: unknown) => { await api(path, { method, body }); refresh(); };
  const save = async (patch: Partial<StreamingSettings>) => {
    await api("/api/v1/admin/settings/streaming", { method: "PUT", body: patch });
    qc.invalidateQueries({ queryKey: ["admin", "settings"] });
    refresh();
    toast(t("admin.streaming.saved"));
  };
  const move = async (i: number, d: -1 | 1) => {
    const ids = (data?.services ?? []).map((s) => s.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    await call("/api/v1/admin/streaming/order", "PUT", { ids });
  };
  const st = data?.status;
  const when = (ms: number) => new Date(ms).toLocaleString();
  const edited = data?.services.find((s) => s.id === editing);
  return (
    <div className="stack-lg">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><div className="adm-head"><span className="adm-eyebrow"><i aria-hidden />{t("nav.admin")}</span><h1 className="t-h1">{t("admin.streaming.title")}</h1></div><div className="page-head__sub t-small subtle">{t("admin.streaming.help")}</div></div>
        <button className="pl-btn pl-btn--secondary" onClick={async () => { await api("/api/v1/admin/streaming/refresh", { method: "POST" }); toast(t("admin.streaming.refreshQueued")); }}><RefreshCw />{t("admin.streaming.refresh")}</button>
      </div>
      {data && !data.tmdb_key && <Alert tone="warning">{t("admin.streaming.noKey")}</Alert>}
      {st && (
        <div className="t-small subtle">
          {t("admin.streaming.status")}: {st.started_at == null ? t("admin.streaming.never") : st.finished_at == null ? t("admin.streaming.running", { time: when(st.started_at) }) : when(st.finished_at)}
          {st.started_at != null && <> · {t("admin.streaming.statusLine", { checked: num(st.checked), errors: num(st.errors), without: num(st.without_tmdb) })}</>}
        </div>
      )}

      <section className="stack">
        <h2 className="t-h2">{t("admin.streaming.shown")}</h2>
        {data?.services.map((s, i) => (
          <div className="pl-panel panel-pad row row--between" key={s.id} style={{ gap: 12, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 12 }}>
              <ServiceLogo s={s} />
              <div>
                <div className="t-label">{s.name}</div>
                <div className="t-small subtle">{t("admin.streaming.counts", { movies: num(s.movies), shows: num(s.shows) })} · TMDB {s.providers.length > 4 ? `${s.providers.slice(0, 3).map((p) => p.id).join(", ")} +${s.providers.length - 3}` : s.providers.map((p) => p.id).join(", ") || "—"}</div>
              </div>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <Switch checked={s.enabled} onChange={(v) => call(`/api/v1/admin/streaming/services/${s.id}`, "PATCH", { enabled: v })} label={t("admin.streaming.enabled")} />
              <button className="icon-btn" disabled={i === 0} aria-label={t("admin.streaming.up")} title={t("admin.streaming.up")} onClick={() => move(i, -1)}><ArrowUp /></button>
              <button className="icon-btn" disabled={i === data.services.length - 1} aria-label={t("admin.streaming.down")} title={t("admin.streaming.down")} onClick={() => move(i, 1)}><ArrowDown /></button>
              <button className="icon-btn" aria-label={t("admin.streaming.edit")} title={t("admin.streaming.edit")} onClick={() => setEditing(s.id)}><Pencil /></button>
            </div>
          </div>
        ))}
      </section>

      <section className="stack">
        <h2 className="t-h2">{t("admin.streaming.found")}</h2>
        <div className="t-small subtle">{t("admin.streaming.foundHelp")}</div>
        {data?.found.length === 0 && <Empty>{t("admin.streaming.foundEmpty")}</Empty>}
        {data?.found.map((f) => (
          <div className="pl-panel panel-pad row row--between" key={f.provider_id} style={{ gap: 12, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 12 }}>
              {f.logo_url ? <img src={f.logo_url} alt="" className="svc-chip__logo" /> : <span className="svc-chip__logo svc-logo--text">{f.name.slice(0, 1)}</span>}
              <div><div className="t-label">{f.name}</div><div className="t-small subtle">TMDB {f.provider_id} · {t("admin.streaming.titles", { n: num(f.titles) })}</div></div>
            </div>
            <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
              <button className="pl-btn pl-btn--secondary pl-btn--sm" onClick={() => call("/api/v1/admin/streaming/services", "POST", { provider_id: f.provider_id })}>{t("admin.streaming.activate")}</button>
              <SelectField label={t("admin.streaming.mergeInto")} value="" onChange={(v) => v && call(`/api/v1/admin/streaming/providers/${f.provider_id}`, "PUT", { service_id: Number(v) })}
                options={[{ value: "", label: "—" }, ...(data?.services ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} />
            </div>
          </div>
        ))}
      </section>

      {cfg && (
        <section className="pl-panel panel-pad stack">
          <h2 className="t-h2">{t("admin.streaming.settings")}</h2>
          <div className="t-label">{t("admin.streaming.offers")}</div>
          <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
            {CATEGORIES.map((c) => (
              <Switch key={c} checked={cfg.categories.includes(c)} label={t(`admin.streaming.cat_${c}`)}
                onChange={(v) => save({ categories: v ? [...cfg.categories, c] : cfg.categories.filter((x) => x !== c) })} />
            ))}
          </div>
          <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
            <SelectField label={t("admin.streaming.day")} value={String(cfg.refresh_weekday)} onChange={(v) => save({ refresh_weekday: Number(v) })}
              options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: String(d), label: t(`admin.streaming.day${d}` as "admin.streaming.day0") }))} />
            <SelectField label={t("admin.streaming.hour")} value={String(cfg.refresh_hour)} onChange={(v) => save({ refresh_hour: Number(v) })}
              options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00` }))} />
          </div>
          <Switch checked={cfg.show_home} onChange={(v) => save({ show_home: v })} label={t("admin.streaming.showHome")} />
        </section>
      )}
      <div className="t-small subtle">{t("streaming.credit")}</div>
      {edited && <EditService s={edited} onClose={() => setEditing(null)} onChanged={refresh} />}
    </div>
  );
}

function ServiceLogo({ s }: { s: StreamingAdminService }) {
  return (
    <span className="svc-tile__logo" style={{ background: `linear-gradient(135deg, ${s.color}, ${s.color_dark})`, display: "grid", placeItems: "center", overflow: "hidden" }}>
      {s.logo_url ? <img src={s.logo_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <b>{s.name.slice(0, 1)}</b>}
    </span>
  );
}

function EditService({ s, onClose, onChanged }: { s: StreamingAdminService; onClose: () => void; onChanged: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(s.name);
  const [color, setColor] = useState(s.color);
  const [dark, setDark] = useState(s.color_dark);
  const [provider, setProvider] = useState("");
  const [confirm, setConfirm] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const act = async (fn: () => Promise<unknown>) => { await fn(); onChanged(); };
  return (
    <Dialog title={s.name} onClose={onClose} footer={<>
      <button className="pl-btn pl-btn--secondary" onClick={() => setConfirm(true)}>{t("admin.streaming.delete")}</button>
      <button className="pl-btn pl-btn--primary" onClick={() => act(async () => {
        await api(`/api/v1/admin/streaming/services/${s.id}`, { method: "PATCH", body: { name, color, color_dark: dark } });
        toast(t("admin.streaming.saved"));
        onClose();
      })}>{t("common.save")}</button>
    </>}>
      <div className="stack">
        <TextField label={t("admin.streaming.name")} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <div className="row" style={{ gap: 16 }}>
          <label className="stack" style={{ gap: 4 }}><span className="t-label">{t("admin.streaming.color")}</span><input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
          <label className="stack" style={{ gap: 4 }}><span className="t-label">{t("admin.streaming.colorDark")}</span><input type="color" value={dark} onChange={(e) => setDark(e.target.value)} /></label>
          <span className="svc-tile svc-tile--small" style={{ background: `linear-gradient(135deg, ${color}, ${dark} 75%)`, minHeight: 72, width: 140 }}>
            {s.logo_url && <img src={s.logo_url} alt="" className="svc-tile__logo" />}
          </span>
        </div>
        <div className="t-label">{t("admin.streaming.logo")}</div>
        <div className="row" style={{ gap: 8 }}>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            act(async () => {
              const res = await fetch(serverUrl() + `/api/v1/admin/streaming/services/${s.id}/logo`, { method: "POST", headers: { Authorization: `Bearer ${getToken() ?? ""}` }, body: f });
              if (!res.ok) toast(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? String(res.status));
            });
          }} />
          <button className="pl-btn pl-btn--secondary pl-btn--sm" onClick={() => file.current?.click()}><Upload />{t("admin.streaming.uploadLogo")}</button>
          {s.custom_logo && <button className="pl-btn pl-btn--secondary pl-btn--sm" onClick={() => act(() => api(`/api/v1/admin/streaming/services/${s.id}/logo`, { method: "DELETE" }))}>{t("admin.streaming.resetLogo")}</button>}
        </div>
        <div className="t-label">{t("admin.streaming.providers")}</div>
        {s.providers.map((p) => (
          <div className="row row--between" key={p.id}>
            <span className="row" style={{ gap: 8 }}>{p.logo_url && <img src={p.logo_url} alt="" className="svc-chip__logo" />}{p.name} <span className="subtle t-small">TMDB {p.id}</span></span>
            <button className="pl-btn pl-btn--secondary pl-btn--sm" onClick={() => act(() => api(`/api/v1/admin/streaming/providers/${p.id}`, { method: "DELETE" }))}>{t("admin.streaming.split")}</button>
          </div>
        ))}
        <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
          <TextField label={t("admin.streaming.addProvider")} inputMode="numeric" value={provider} onChange={(e) => setProvider(e.target.value.replace(/\D/g, ""))} />
          <button className="pl-btn pl-btn--secondary" disabled={!provider} onClick={() => act(async () => {
            await api(`/api/v1/admin/streaming/providers/${provider}`, { method: "PUT", body: { service_id: s.id } });
            setProvider("");
          })}>{t("admin.streaming.add")}</button>
        </div>
      </div>
      {confirm && (
        <Confirm danger title={t("admin.streaming.delete")} message={t("admin.streaming.confirmDelete", { name: s.name })} confirmLabel={t("admin.streaming.delete")}
          onClose={() => setConfirm(false)} onConfirm={() => act(async () => { await api(`/api/v1/admin/streaming/services/${s.id}`, { method: "DELETE" }); onClose(); })} />
      )}
    </Dialog>
  );
}
