import { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Trash2, ArrowUp, ArrowDown, Languages, CirclePlay, House, KeyRound, MonitorSmartphone, LogOut, type LucideIcon } from "lucide-react";
import { api, ApiError, getToken, serverUrl } from "../api/client";
import type { Device, UserPrefs } from "../api/types";
import { Alert, Badge, SelectField, Switch, TextField, toast } from "../components/ui";
import { Avatar, useLibraries } from "../components/Layout";
import { LinkDevice } from "../components/QuickConnect";
import { useSession } from "../session";
import { useI18n } from "../i18n";
import { useClientLabel } from "../components/Logo";
import { LOCALES, type LocaleCode } from "../i18n/locales";
import { DEFAULT_PREFS, LANGUAGES, languageName, savePrefs } from "../lib/prefs";

type Tab = "general" | "playback" | "home" | "password" | "devices";
const TABS: { id: Tab; icon: LucideIcon; label: "account.language" | "account.playback" | "account.home" | "account.password" | "account.devices" }[] = [
  { id: "general", icon: Languages, label: "account.language" },
  { id: "playback", icon: CirclePlay, label: "account.playback" },
  { id: "home", icon: House, label: "account.home" },
  { id: "password", icon: KeyRound, label: "account.password" },
  { id: "devices", icon: MonitorSmartphone, label: "account.devices" },
];

/** Card di vetro con titolo (icona + testo). */
function Card({ icon: Icon, title, extra, children }: { icon: LucideIcon; title: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="acct-card">
      <header className="acct-card__head">
        <h2 className="acct-card__title"><span className="acct-card__icon" aria-hidden><Icon /></span>{title}</h2>
        {extra}
      </header>
      {children}
    </section>
  );
}

export default function Account() {
  const { t, locale, setLocale, relative, date, tag, bitrate } = useI18n();
  const clientLabel = useClientLabel();
  const { me, logout, reload, info } = useSession();
  const qc = useQueryClient();
  const { data: libs } = useLibraries();
  const [prefs, setPrefs] = useState<UserPrefs>({ ...DEFAULT_PREFS, ...me?.preferences });
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [allDevices, setAllDevices] = useState(false);
  const [msg, setMsg] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  // /account#link apre direttamente la scheda con "Collega un dispositivo".
  const [tab, setTab] = useState<Tab>(() => (window.location.hash === "#link" ? "devices" : "general"));
  const file = useRef<HTMLInputElement>(null);
  const { data: devices } = useQuery({ queryKey: ["me", "devices"], queryFn: () => api<{ items: Device[] }>("/api/v1/me/devices").then((r) => r.items) });

  // Ogni modifica si salva subito: niente pulsante "Salva" da dimenticare.
  const update = async (patch: Partial<UserPrefs>) => {
    const nextPrefs = { ...prefs, ...patch };
    setPrefs(nextPrefs);
    try {
      setPrefs(await savePrefs(nextPrefs));
      qc.invalidateQueries({ queryKey: ["home"] });
      await reload();
    } catch (e) { toast((e as ApiError).message); }
  };
  const langOptions = (empty: string) => [{ value: "", label: empty }, ...LANGUAGES.map((l) => ({ value: l, label: languageName(l, tag) }))];
  const moveSection = (s: string, d: -1 | 1) => {
    const list = [...prefs.home_sections];
    const i = list.indexOf(s);
    if (i < 0 || i + d < 0 || i + d >= list.length) return;
    [list[i], list[i + d]] = [list[i + d], list[i]];
    update({ home_sections: list });
  };
  const allSections = ["resume", "services", "listening", "on_air", "next_up", "recent"];
  const seconds = (list: number[], zero?: string) => list.map((s) => ({ value: String(s), label: s === 0 && zero ? zero : t("account.seconds", { s }) }));

  return (
    <div className="acct">
      <div className="acct__aura" aria-hidden />

      <header className="acct__head">
        <button className="acct__avatar" onClick={() => file.current?.click()} aria-label={t("account.changeAvatar")} title={t("account.changeAvatar")}>
          <Avatar name={me?.username ?? ""} url={me?.avatar ?? null} size={112} />
          <span className="acct__camera"><Camera size={18} /></span>
        </button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const res = await fetch(serverUrl() + "/api/v1/me/avatar", { method: "POST", headers: { Authorization: `Bearer ${getToken() ?? ""}` }, body: f });
          if (!res.ok) { toast(((await res.json().catch(() => ({}))) as { message?: string }).message ?? res.statusText); return; }
          await reload();
          toast(t("account.avatarSaved"));
        }} />
        <div className="acct__who">
          <div className="title__eyebrow"><i aria-hidden />{me?.is_admin ? t("account.roleAdmin") : t("account.roleUser")}</div>
          <h1 className="acct__name">{me?.username}</h1>
          <div className="acct__actions">
            {me?.avatar && (
              <button className="pl-btn stage__glass" onClick={async () => { await api("/api/v1/me/avatar", { method: "DELETE" }); await reload(); }}><Trash2 />{t("account.removeAvatar")}</button>
            )}
            <button className="pl-btn stage__glass" onClick={logout}><LogOut />{t("nav.logout")}</button>
          </div>
        </div>
      </header>

      {(me?.permissions.expired || me?.permissions.expires_at || (me && !me.permissions.within_schedule)) && (
        <div className="acct__alerts">
          {me?.permissions.expired ? <Alert tone="warning">{t("item.expired")}</Alert> : me?.permissions.expires_at ? <Alert>{t("account.expiresOn", { date: date(me.permissions.expires_at) })}</Alert> : null}
          {me && !me.permissions.within_schedule && <Alert tone="warning">{t("account.outsideSchedule")}</Alert>}
        </div>
      )}

      <nav className="acct__tabs" aria-label={t("nav.account")}>
        {TABS.map(({ id, icon: Icon, label }) => (
          <button key={id} type="button" className="acct__tab" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
            <Icon aria-hidden />{t(label)}
          </button>
        ))}
      </nav>

      <div className="acct__body">
        {tab === "general" && (
          <Card icon={Languages} title={t("account.appearance")}>
            <div className="acct-list">
              <SelectField label={t("account.language")} value={locale} onChange={(v) => setLocale(v as LocaleCode)} options={Object.entries(LOCALES).map(([k, v]) => ({ value: k, label: v.name }))} />
            </div>
          </Card>
        )}

        {tab === "playback" && (
          <Card icon={CirclePlay} title={t("account.playback")}>
            <div className="acct-list">
              <SelectField label={t("account.audioLanguage")} value={prefs.audio_language} onChange={(v) => update({ audio_language: v })} options={langOptions(t("account.fileDefault"))} />
              <SelectField label={t("account.subtitleLanguage")} value={prefs.subtitle_language} onChange={(v) => update({ subtitle_language: v })} options={langOptions(t("account.uiLanguage"))} />
              <SelectField label={t("account.subtitleMode")} value={prefs.subtitle_mode} onChange={(v) => update({ subtitle_mode: v as UserPrefs["subtitle_mode"] })} hint={t(`account.subtitleModeHint.${prefs.subtitle_mode}` as "account.subtitleModeHint.default")} options={(["default", "smart", "always", "only_forced", "none"] as const).map((m) => ({ value: m, label: t(`account.subtitleModes.${m}` as "account.subtitleModes.default") }))} />
              <SelectField label={t("account.subtitleSize")} value={prefs.subtitle_size} onChange={(v) => update({ subtitle_size: v as UserPrefs["subtitle_size"] })} options={(["s", "m", "l", "xl"] as const).map((s) => ({ value: s, label: t(`account.sizes.${s}` as "account.sizes.m") }))} />
              <Switch checked={prefs.subtitle_background} onChange={(v) => update({ subtitle_background: v })} label={t("account.subtitleBackground")} />
              {(["max_bitrate_local", "max_bitrate_remote"] as const).map((k) => (
                <SelectField key={k} label={t(k === "max_bitrate_local" ? "account.qualityLocal" : "account.qualityRemote")} value={String(prefs[k])} onChange={(v) => update({ [k]: Number(v) })}
                  hint={k === "max_bitrate_remote" ? t("account.qualityHint") : undefined}
                  options={[0, 40_000_000, 20_000_000, 8_000_000, 4_000_000, 2_000_000, 1_000_000].map((b) => ({ value: String(b), label: b === 0 ? t("player.original") : bitrate(b) }))} />
              ))}
              <Switch checked={prefs.remember_tracks} onChange={(v) => update({ remember_tracks: v })} label={t("account.rememberTracks")} hint={t("account.rememberTracksHint")} />
              <Switch checked={prefs.autoplay_next} onChange={(v) => update({ autoplay_next: v })} label={t("account.autoplay")} hint={t("account.autoplayHint")} />
              <SelectField label={t("account.countdown")} value={String(prefs.autoplay_countdown_seconds)} onChange={(v) => update({ autoplay_countdown_seconds: Number(v) })} options={seconds([0, 5, 10, 15, 20, 30], t("account.immediately"))} />
              <SelectField label={t("account.skipBack")} value={String(prefs.skip_back_seconds)} onChange={(v) => update({ skip_back_seconds: Number(v) })} options={seconds([5, 10, 15, 30])} />
              <SelectField label={t("account.skipForward")} value={String(prefs.skip_forward_seconds)} onChange={(v) => update({ skip_forward_seconds: Number(v) })} options={seconds([10, 15, 30, 60, 90])} />
            </div>
          </Card>
        )}

        {tab === "home" && (
          <Card icon={House} title={t("account.home")}>
            <div className="acct-list">
              {[...prefs.home_sections, ...allSections.filter((s) => !prefs.home_sections.includes(s))].map((s) => {
                const on = prefs.home_sections.includes(s);
                return (
                  <div className="acct-row" key={s}>
                    <Switch checked={on} onChange={(v) => update({ home_sections: v ? [...prefs.home_sections, s] : prefs.home_sections.filter((x) => x !== s) })} label={t(`account.sections.${s}` as "account.sections.resume")} />
                    <span className="acct-row__move">
                      {on && <>
                        <button className="acct-icon-btn" disabled={prefs.home_sections.indexOf(s) === 0} onClick={() => moveSection(s, -1)} aria-label={t("playlist.up")}><ArrowUp /></button>
                        <button className="acct-icon-btn" disabled={prefs.home_sections.indexOf(s) === prefs.home_sections.length - 1} onClick={() => moveSection(s, 1)} aria-label={t("playlist.down")}><ArrowDown /></button>
                      </>}
                    </span>
                  </div>
                );
              })}
              <Switch checked={prefs.hide_played_in_recent} onChange={(v) => update({ hide_played_in_recent: v })} label={t("account.hidePlayed")} />
            </div>
            {libs && libs.length > 1 && (
              <fieldset className="acct-libs">
                <legend className="acct-sub">{t("account.homeLibraries")}</legend>
                {libs.map((l) => (
                  <label className="acct-chip" key={l.id}>
                    <input type="checkbox" checked={!prefs.home_hidden_libraries.includes(l.id)} onChange={(e) => update({ home_hidden_libraries: e.target.checked ? prefs.home_hidden_libraries.filter((x) => x !== l.id) : [...prefs.home_hidden_libraries, l.id] })} />
                    {l.name}
                  </label>
                ))}
              </fieldset>
            )}
          </Card>
        )}

        {tab === "password" && (
          <Card icon={KeyRound} title={t("account.password")}>
            <form className="acct-form" onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api("/api/v1/me/password", { body: { current, new: next } });
                setMsg({ tone: "success", text: t("account.passwordChanged") });
                setCurrent(""); setNext("");
                qc.invalidateQueries({ queryKey: ["me", "devices"] });
              } catch (err) { setMsg({ tone: "danger", text: (err as ApiError).message }); }
            }}>
              {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
              <div className="acct-form__grid">
                <TextField label={t("account.currentPassword")} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
                <TextField label={t("account.newPassword")} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} hint={t("account.passwordHint")} />
              </div>
              <div><button className="pl-btn pl-btn--primary title__play" disabled={!current || !next}>{t("account.changePassword")}</button></div>
            </form>
          </Card>
        )}

        {tab === "devices" && <>
          {info?.quick_connect && <section className="acct-card acct-card--link" id="link"><LinkDevice /></section>}
          <Card icon={MonitorSmartphone} title={<>{t("account.devices")}{devices ? <span className="acct-card__count">{devices.length}</span> : null}</>}
            extra={devices && devices.length > 1 && (
              <button className="pl-btn pl-btn--sm stage__glass" onClick={async () => {
                const r = await api<{ revoked: number }>("/api/v1/me/devices/revoke-others", { method: "POST" });
                qc.invalidateQueries({ queryKey: ["me", "devices"] });
                toast(t("account.revokedOthers", { count: r.revoked }));
              }}>{t("account.revokeOthers")}</button>
            )}>
            <ul className="acct-devices">
              {/* Il dispositivo in uso e i più recenti; gli altri a richiesta. */}
              {devices?.filter((d, i) => allDevices || d.current || i < 10).map((d) => (
                <li className={`acct-device${d.current ? " is-current" : ""}`} key={d.id}>
                  <span className="acct-device__icon" aria-hidden><MonitorSmartphone /></span>
                  <div className="acct-device__text">
                    <div className="acct-device__name">{d.device_name} {d.current && <Badge tone="direct">{t("account.thisDevice")}</Badge>}</div>
                    <div className="acct-device__meta">{clientLabel(d.client)} {d.client_version} · {t("account.lastUsed", { when: relative(d.last_used_at) })}{d.last_ip ? ` · ${d.last_ip}` : ""}</div>
                  </div>
                  {!d.current && (
                    <button className="pl-btn pl-btn--sm acct-revoke" onClick={async () => {
                      await api(`/api/v1/me/devices/${d.id}`, { method: "DELETE" });
                      qc.invalidateQueries({ queryKey: ["me", "devices"] });
                      toast(t("account.revoked"));
                    }}>{t("account.revoke")}</button>
                  )}
                </li>
              ))}
            </ul>
            {devices && devices.length > 10 && !allDevices && (
              <button className="pl-btn pl-btn--sm stage__glass acct-more" onClick={() => setAllDevices(true)}>{t("account.showAllDevices", { count: devices.length })}</button>
            )}
          </Card>
        </>}
      </div>
    </div>
  );
}
