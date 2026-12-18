import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Check, Plus, ArrowLeft, SearchCheck, RefreshCw, Pencil, ListPlus, Download, Upload, Clapperboard, X, Library, Trash2, Ellipsis, Layers, AudioLines, Captions, MonitorPlay, ChevronDown } from "lucide-react";
import { AddToPlaylist } from "./Playlists";
import { api, ApiError, getToken, imageUrl, mediaUrl, serverUrl } from "../api/client";
import type { Candidate, Item as ItemT, ItemDetail, MediaFile, MissingEpisode, Page } from "../api/types";
import { PosterCard } from "../components/PosterCard";
import { Row } from "../components/Row";
import { techBadges } from "../components/Hero";
import { useLibraries } from "../components/Layout";
import { Alert, Badge, Dialog, TextField, toast, SelectField, Confirm } from "../components/ui";
import { useSession } from "../session";
import { useI18n } from "../i18n";
import { AudiobookDetail } from "./Audiobook";

function channels(n: number | null) {
  if (!n) return "";
  return n > 2 ? `${n - 1}.1` : `${n}.0`;
}

const SUB_LANGS = ["it", "en", "fr", "de", "es", "pt", "nl", "ja"];

/** Sottotitoli aggiunti da Platea (in cache, mai nella cartella del film): caricati o scaricati da OpenSubtitles. */
function SubtitleTools({ item, file }: { item: ItemDetail; file: MediaFile }) {
  const { t, num } = useI18n();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState("it");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<OsResult[] | null>(null);
  const added = file.subtitles.filter((s) => s.index >= 2000);
  const done = (msg: string) => { toast(msg); qc.invalidateQueries({ queryKey: ["item", item.id] }); qc.invalidateQueries({ queryKey: ["files", item.id] }); qc.invalidateQueries(); };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <SelectField label={t("item.subLanguage")} value={lang} onChange={setLang} options={SUB_LANGS.map((l) => ({ value: l, label: l.toUpperCase() }))} />
        <button type="button" className="pl-btn pl-btn--secondary pl-btn--sm" disabled={busy} onClick={() => input.current?.click()}><Upload />{t("item.uploadSubtitle")}</button>
        <button type="button" className="pl-btn pl-btn--secondary pl-btn--sm" disabled={busy} onClick={async () => {
          setBusy(true);
          try { setResults((await api<{ items: OsResult[] }>(`/api/v1/items/${item.id}/subtitles/search?language=${lang}&file_id=${file.id}`)).items); }
          catch (e) { toast((e as ApiError).message); } finally { setBusy(false); }
        }}><SearchCheck />{t("item.searchSubtitles")}</button>
      </div>
      {added.length > 0 && (
        <div className="chips">{added.map((s) => (
          <span key={s.index} className="chip-removable"><Badge tone="codec">{[s.language?.toUpperCase() ?? "?", s.title ?? ""].filter(Boolean).join(" · ")}</Badge>
            <button type="button" className="icon-btn" aria-label={t("common.remove")} onClick={async () => { await api(`/api/v1/items/${item.id}/subtitles/${s.index}`, { method: "DELETE" }); done(t("item.subtitleRemoved")); }}><X size={14} /></button>
          </span>
        ))}</div>
      )}
      <input ref={input} type="file" accept=".srt,.vtt,.ass,.ssa,text/plain" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        setBusy(true);
        try {
          const res = await fetch(serverUrl() + `/api/v1/items/${item.id}/subtitles?language=${lang}&file_id=${file.id}&name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { Authorization: `Bearer ${getToken() ?? ""}` }, body: f });
          if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message ?? res.statusText);
          done(t("item.subtitleAdded"));
        } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
      }} />
      {results && (
        <Dialog wide title={t("item.searchSubtitles")} onClose={() => setResults(null)}>
          {results.length === 0 && <div className="t-small subtle">{t("item.noSubtitlesFound")}</div>}
          <div className="episodes">
            {results.map((r) => (
              <div key={r.file_id} className="os-result">
                <div style={{ minWidth: 0 }}>
                  <div className="t-label" style={{ overflowWrap: "anywhere" }}>{r.release || r.file_name}</div>
                  <div className="t-small subtle">{[r.language?.toUpperCase(), r.hash_match ? t("item.hashMatch") : null, r.forced ? t("item.forced") : null, r.hearing_impaired ? "SDH" : null, r.downloads != null ? t("item.downloads", { n: num(r.downloads) }) : null, r.uploader].filter(Boolean).join(" · ")}</div>
                </div>
                <button type="button" className="pl-btn pl-btn--primary pl-btn--sm" disabled={busy} onClick={async () => {
                  setBusy(true);
                  try {
                    await api(`/api/v1/items/${item.id}/subtitles/download`, { body: { subtitle_file_id: r.file_id, language: r.language ?? lang, forced: !!r.forced, name: r.release ?? r.file_name, file_id: file.id } });
                    setResults(null);
                    done(t("item.subtitleAdded"));
                  } catch (e) { toast((e as ApiError).message); } finally { setBusy(false); }
                }}><Download />{t("item.getSubtitle")}</button>
              </div>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  );
}

interface OsResult { file_id: number; file_name: string | null; release: string | null; language: string | null; downloads: number | null; hearing_impaired: boolean | null; forced: boolean | null; hash_match: boolean | null; uploader: string | null }

export function TechInfo({ file }: { file: MediaFile }) {
  const { t, bytes, bitrate, duration } = useI18n();
  const v = file.video[0];
  return (
    <dl className="kv t-small">
      <dt>{t("item.file")}</dt><dd className="t-mono">{file.name}</dd>
      <dt>{t("item.container")}</dt><dd className="t-mono">{file.container?.toUpperCase() ?? "—"} · {bytes(file.size)} · {bitrate(file.bitrate)} · {duration(file.duration_ms)}</dd>
      {v && (<><dt>{t("item.video")}</dt><dd className="t-mono">{[v.codec.toUpperCase(), v.profile, v.width && v.height ? `${v.width}×${v.height}` : null, v.bit_depth ? `${v.bit_depth} bit` : null, v.hdr?.toUpperCase(), v.frame_rate ? `${v.frame_rate.toFixed(3).replace(/\.?0+$/, "")} fps` : null].filter(Boolean).join(" · ")}</dd></>)}
      {file.audio.length > 0 && (<><dt>{t("item.audio")}</dt><dd><div className="chips">{file.audio.map((a) => <Badge tone="codec" key={a.index}>{[a.language?.toUpperCase(), a.codec.toUpperCase(), channels(a.channels)].filter(Boolean).join(" ")}</Badge>)}</div></dd></>)}
      {file.subtitles.length > 0 && (<><dt>{t("item.subtitles")}</dt><dd><div className="chips">{file.subtitles.map((s) => <Badge tone="codec" key={s.index}>{[s.language?.toUpperCase() ?? "?", s.codec.replace("hdmv_pgs_subtitle", "pgs").toUpperCase(), s.forced ? t("item.forced") : null, s.external ? t("item.external") : null].filter(Boolean).join(" ")}</Badge>)}</div></dd></>)}
      {file.probe_state !== "done" && (<><dt>{t("item.probe")}</dt><dd>{file.probe_state === "failed" ? <span className="danger-text">{file.probe_error}</span> : t("item.probePending")}</dd></>)}
    </dl>
  );
}

export function IdentifyDialog({ item, onClose }: { item: ItemDetail; onClose: () => void }) {
  const { t, num } = useI18n();
  const qc = useQueryClient();
  const [q, setQ] = useState(item.title);
  const [year, setYear] = useState(item.year ? String(item.year) : "");
  const [list, setList] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = async (custom: boolean) => {
    setError(null);
    try {
      const p = custom ? `?q=${encodeURIComponent(q)}${year ? `&year=${year}` : ""}` : "";
      setList((await api<{ items: Candidate[] }>(`/api/v1/items/${item.id}/candidates${p}`)).items);
    } catch (e) { setError((e as ApiError).message); }
  };
  useEffect(() => { search(false); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Dialog title={t("item.identify")} onClose={onClose}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); search(true); }} style={{ alignItems: "flex-end" }}>
        <div style={{ flex: 3 }}><TextField label={item.kind === "audiobook" ? t("audio.identifyQuery") : t("item.title")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {item.kind !== "audiobook" && <div style={{ flex: 1 }}><TextField label={t("item.year")} inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} /></div>}
        <button className="pl-btn pl-btn--secondary">{t("common.search")}</button>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="stack" style={{ gap: 4 }}>
        {list?.map((c) => (
          <div className="cand" key={c.provider_id}>
            {c.poster ? <img src={c.poster} alt="" /> : <div className="ph" />}
            <div>
              <div className="t-label">{c.title} {c.year && <span className="subtle">({c.year})</span>}</div>
              {c.overview && item.kind === "audiobook" && <div className="t-small muted">{c.overview}</div>}
              <div className="t-mono-sm subtle">{item.kind === "audiobook" ? "Audible" : "TMDB"} {c.provider_id} · {t("item.score")} {num(c.score, 2)}</div>
            </div>
            <button className="pl-btn pl-btn--secondary pl-btn--sm" onClick={async () => {
              try {
                await api(`/api/v1/items/${item.id}/identify`, { body: { provider_id: c.provider_id } });
                qc.invalidateQueries();
                toast(t("item.identified"));
                onClose();
              } catch (e) { setError((e as ApiError).message); }
            }}>{t("item.choose")}</button>
          </div>
        ))}
        {list && list.length === 0 && <p className="muted">{t("item.noCandidates")}</p>}
      </div>
    </Dialog>
  );
}

export function EditDialog({ item, onClose }: { item: ItemDetail; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [title, setTitle] = useState(item.title);
  const [year, setYear] = useState(item.year ? String(item.year) : "");
  const [overview, setOverview] = useState(item.overview ?? "");
  return (
    <Dialog title={t("item.edit")} onClose={onClose} footer={<>
      <button className="pl-btn pl-btn--ghost" onClick={onClose}>{t("common.cancel")}</button>
      <button className="pl-btn pl-btn--primary" onClick={async () => {
        await api(`/api/v1/items/${item.id}`, { method: "PATCH", body: { title, year: year ? Number(year) : undefined, overview } });
        qc.invalidateQueries();
        onClose();
      }}>{t("common.save")}</button>
    </>}>
      <p className="t-small subtle" style={{ margin: 0 }}>{t("item.lockHint")}</p>
      <TextField label={t("item.title")} value={title} onChange={(e) => setTitle(e.target.value)} />
      <TextField label={t("item.year")} inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} />
      <label className="pl-field"><span className="pl-field__label">{t("item.overview")}</span><span className="pl-field__control is-area"><textarea rows={5} value={overview} onChange={(e) => setOverview(e.target.value)} /></span></label>
      <span className="pl-eyebrow">{t("item.images")}</span>
      <div className="image-slots">
        {(item.kind === "audiobook" ? (["poster"] as const) : (["poster", "backdrop", "logo"] as const)).map((k) => <ImageSlot key={k} item={item} kind={k} />)}
      </div>
    </Dialog>
  );
}

/** "Aggiungi a collezione": le collezioni create a mano, oppure una nuova. */
function AddToCollection({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const { data } = useQuery({ queryKey: ["collections", "manual"], queryFn: () => api<{ items: { id: string; title: string; count: number }[] }>("/api/v1/collections/manual").then((r) => r.items) });
  const done = (title: string) => { qc.invalidateQueries(); toast(t("collection.added", { name: title })); onClose(); };
  return (
    <Dialog title={t("collection.addTo")} onClose={onClose} footer={<button className="pl-btn pl-btn--ghost" onClick={onClose}>{t("common.cancel")}</button>}>
      {data && data.length > 0 && (
        <div className="pl-panel">
          {data.map((c) => (
            <button key={c.id} className="list-row" style={{ width: "100%", textAlign: "left", background: "none", border: 0, color: "inherit", cursor: "pointer" }} onClick={async () => {
              await api(`/api/v1/collections/${c.id}/items`, { body: { item_ids: [itemId] } });
              done(c.title);
            }}>
              <Library size={20} />
              <div className="spacer"><div className="t-label">{c.title}</div><div className="t-small subtle">{t("item.collectionCount", { count: c.count })}</div></div>
            </button>
          ))}
        </div>
      )}
      <div className="row" style={{ alignItems: "flex-end", flexWrap: "nowrap" }}>
        <div className="spacer"><TextField label={t("collection.newName")} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <button className="pl-btn pl-btn--secondary" disabled={!name.trim()} onClick={async () => {
          await api("/api/v1/collections", { body: { name: name.trim(), item_ids: [itemId] } });
          done(name.trim());
        }}>{t("collection.create")}</button>
      </div>
      <div className="t-small subtle">{t("collection.hint")}</div>
    </Dialog>
  );
}

function CollectionName({ initial, onSave, onClose }: { initial: string; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(initial);
  return (
    <Dialog title={t("collection.rename")} onClose={onClose} footer={<>
      <button className="pl-btn pl-btn--ghost" onClick={onClose}>{t("common.cancel")}</button>
      <button className="pl-btn pl-btn--primary" disabled={!name.trim()} onClick={async () => { await onSave(name.trim()); onClose(); }}>{t("common.save")}</button>
    </>}>
      <TextField label={t("collection.name")} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
    </Dialog>
  );
}

/** Griglia delle alternative di TMDB: un clic sceglie l'immagine (e la blocca ai prossimi aggiornamenti). */
function RemoteImagePicker({ item, kind, onClose }: { item: ItemDetail; kind: "poster" | "backdrop" | "logo"; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["remote-images", item.id, kind],
    queryFn: () => api<{ items: { path: string; preview: string; width: number; height: number; lang: string | null }[] }>(`/api/v1/items/${item.id}/remote-images/${kind}`).then((r) => r.items),
  });
  return (
    <Dialog wide title={t("item.chooseImageTitle", { kind: t(`item.imageKind.${kind}` as "item.imageKind.poster").toLowerCase() })} onClose={onClose}>
      {!data && <div className="t-small subtle">…</div>}
      {data && data.length === 0 && <div className="t-small subtle">{t("item.noRemoteImages")}</div>}
      {data && data.length > 0 && (
        <div className={`remote-images remote-images--${kind}`}>
          {data.map((im) => (
            <button key={im.path} type="button" className="remote-images__item" onClick={async () => {
              await api(`/api/v1/items/${item.id}/remote-images/${kind}`, { body: { path: im.path } });
              toast(t("item.imageChosen"));
              onClose();
              window.setTimeout(() => qc.invalidateQueries(), 1500);
            }}>
              <img src={im.preview} alt="" loading="lazy" referrerPolicy="no-referrer" />
              <span className="t-small subtle">{[im.lang?.toUpperCase(), `${im.width}×${im.height}`].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}

/** Una delle immagini dell'elemento: si sostituisce caricando un file, si torna a quella dei metadati. */
function ImageSlot({ item, kind }: { item: ItemDetail; kind: "poster" | "backdrop" | "logo" }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const src = kind === "poster" ? item.images.poster : kind === "backdrop" ? item.images.backdrop : item.images.logo;
  const custom = item.locked_fields?.includes(kind);
  return (
    <div className={`image-slot image-slot--${kind}`}>
      <div className="image-slot__art">{src ? <img src={imageUrl(src, 300)} alt="" /> : <span className="t-small subtle">{t("item.noImage")}</span>}</div>
      <div className="t-label">{t(`item.imageKind.${kind}` as "item.imageKind.poster")}</div>
      <div className="row" style={{ gap: 4 }}>
        <button type="button" className="pl-btn pl-btn--secondary pl-btn--sm" disabled={busy} onClick={() => input.current?.click()}><Upload />{t("item.uploadImage")}</button>
        {(item.kind === "movie" || item.kind === "series") && <button type="button" className="pl-btn pl-btn--secondary pl-btn--sm" disabled={busy} onClick={() => setPicking(true)}>{t("item.chooseImage")}</button>}
        {custom && <button type="button" className="pl-btn pl-btn--ghost pl-btn--sm" disabled={busy} onClick={async () => {
          await api(`/api/v1/items/${item.id}/images/${kind}`, { method: "DELETE" });
          qc.invalidateQueries();
          toast(t("item.imageReset"));
        }}>{t("item.resetImage")}</button>}
      </div>
      {picking && <RemoteImagePicker item={item} kind={kind} onClose={() => setPicking(false)} />}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        setBusy(true);
        try {
          const res = await fetch(serverUrl() + `/api/v1/items/${item.id}/images/${kind}`, { method: "POST", headers: { Authorization: `Bearer ${getToken() ?? ""}` }, body: f });
          if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message ?? res.statusText);
          qc.invalidateQueries();
        } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
      }} />
    </div>
  );
}

export default function ItemPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { me } = useSession();
  const { t, tag, duration, date, num } = useI18n();
  const [season, setSeason] = useState<string | null>(null);
  const [trailer, setTrailer] = useState<{ key: string; name: string | null } | null>(null);
  const [fullOverview, setFullOverview] = useState(false);
  const [fileIdx, setFileIdx] = useState(0);
  const [dialog, setDialog] = useState<"identify" | "edit" | "playlist" | "collection" | "renameCollection" | "deleteCollection" | null>(null);
  const { data: item, error } = useQuery({ queryKey: ["item", id], queryFn: () => api<ItemDetail>(`/api/v1/items/${id}`) });
  const { data: libraries } = useLibraries();
  const seriesId = item?.kind === "series" ? item.id : item?.kind === "season" ? item.parent_id : null;
  const { data: seasons } = useQuery({ queryKey: ["items", "children", seriesId], queryFn: () => api<Page<ItemT>>(`/api/v1/items/${seriesId}/children`).then((r) => r.items), enabled: !!seriesId });
  const currentSeason = season ?? (item?.kind === "season" ? item.id : seasons?.find((s) => (s.unplayed_count ?? 0) > 0 && (s.index_number ?? 0) > 0)?.id ?? seasons?.[0]?.id ?? null);
  const { data: episodes } = useQuery({ queryKey: ["items", "children", currentSeason], queryFn: () => api<Page<ItemT>>(`/api/v1/items/${currentSeason}/children`).then((r) => r.items), enabled: !!currentSeason });
  // Episodi già usciti che non sono in libreria (da TMDB), mostrati al loro posto nella stagione.
  const { data: missing } = useQuery({
    queryKey: ["items", "missing", currentSeason],
    queryFn: () => api<{ items: MissingEpisode[] }>(`/api/v1/items/${currentSeason}/missing`).then((r) => r.items),
    enabled: !!currentSeason,
  });
  const episodeRows: ({ kind: "ep"; e: ItemT } | { kind: "missing"; m: MissingEpisode })[] = [
    ...(episodes ?? []).map((e) => ({ kind: "ep" as const, e })),
    ...(missing ?? []).map((m) => ({ kind: "missing" as const, m })),
  ].sort((a, b) => (a.kind === "ep" ? a.e.index_number ?? 0 : a.m.episode) - (b.kind === "ep" ? b.e.index_number ?? 0 : b.m.episode));
  const similarFor = item && (item.kind === "movie" || item.kind === "series") ? item.id : null;
  const { data: similar } = useQuery({ queryKey: ["items", "similar", similarFor], queryFn: () => api<Page<ItemT>>(`/api/v1/items/${similarFor}/similar`).then((r) => r.items), enabled: !!similarFor });
  const { data: members } = useQuery({ queryKey: ["items", "children", id, "members"], queryFn: () => api<Page<ItemT>>(`/api/v1/items/${id}/children`).then((r) => r.items), enabled: item?.kind === "collection" });
  useEffect(() => { setSeason(null); setFileIdx(0); }, [id]);

  if (error) return <Alert tone="danger">{(error as ApiError).message}</Alert>;
  if (!item) return null;
  if (item.kind === "audiobook") return <AudiobookDetail item={item} />;

  const isPlayable = item.kind === "movie" || item.kind === "episode";
  const nextEpisode = episodes?.find((e) => !e.user_data.played) ?? episodes?.[0];
  const resume = isPlayable && item.user_data.position_ms > 0 && !item.user_data.played;
  const library = libraries?.find((l) => l.id === item.library_id);
  const files = item.files ?? [];
  const file = files[fileIdx];
  const toggle = async (what: "played" | "favorite", on: boolean) => {
    try {
      await api(`/api/v1/items/${item.id}/${what}`, { method: on ? "POST" : "DELETE" });
      qc.invalidateQueries();
    } catch (error) {
      toast((error as ApiError).message || t("errors.network"));
    }
  };
  const play = () => {
    if (isPlayable) nav(`/play/${item.id}${file ? `?file=${file.id}` : ""}`);
    else if (nextEpisode) nav(`/play/${nextEpisode.id}`);
  };
  const meta = [
    item.kind === "episode" ? `S${item.parent_index_number} · E${item.index_number}` : null,
    item.year,
    item.runtime_ms ? duration(item.runtime_ms) : null,
    item.official_rating,
    item.kind === "series" && seasons ? t("item.seasons", { count: seasons.filter((s) => (s.index_number ?? 0) > 0).length }) : null,
    item.kind === "collection" && members ? t("item.collectionCount", { count: members.length }) : null,
  ].filter(Boolean);
  const playbackLabel = isPlayable
    ? (resume ? t("item.resumeFrom", { time: duration(item.user_data.position_ms) }) : t("player.play"))
    : `${t(resume ? "hero.resumeAction" : "player.play")} S${nextEpisode?.parent_index_number ?? 0} E${nextEpisode?.index_number ?? 0}`;
  const langNames = (() => { try { return new Intl.DisplayNames([tag], { type: "language" }); } catch { return null; } })();
  const langName = (code: string) => { if (code === "und") return "?"; try { return langNames?.of(code) ?? code.toUpperCase(); } catch { return code.toUpperCase(); } };
  const languages = (tracks: { language: string | null }[]) =>
    [...new Set(tracks.flatMap(({ language }) => (language ? [langName(language.toLowerCase())] : [])))].map((n) => n.charAt(0).toUpperCase() + n.slice(1)).join(" · ");
  const video = file?.video[0];
  const quality = video
    ? [video.height && video.height >= 2000 ? "4K" : video.height && video.height >= 1000 ? "Full HD" : video.height ? `${video.height}p` : null, video.codec.toUpperCase(), video.hdr ? "HDR" : null].filter(Boolean).join(" · ")
    : null;
  const badges = techBadges(item);
  const director = item.people.find((p) => p.role === "director");
  // Serie: episodi visti sul totale, dalle stagioni (gli speciali, stagione 0, non contano).
  const realSeasons = (seasons ?? []).filter((s) => (s.index_number ?? 0) > 0);
  const epTotal = realSeasons.reduce((n, s) => n + (s.child_count ?? 0), 0);
  const epWatched = realSeasons.reduce((n, s) => n + Math.max(0, (s.child_count ?? 0) - (s.unplayed_count ?? 0)), 0);
  const eyebrow = item.kind === "episode" && item.series_title
    ? null
    : resume
      ? `${t("hero.resume")} · ${t("hero.left", { time: duration(Math.max(0, (item.runtime_ms ?? 0) - item.user_data.position_ms)) })}`
      : item.added_at ? t("hero.added", { date: date(item.added_at) }) : null;
  const canPlay = (isPlayable || nextEpisode) && item.available && !me?.permissions.expired;
  const download = async () => {
    try {
      // Link firmato: il browser scarica il file originale direttamente dal server, con ripresa.
      const r = await api<{ url: string; name: string; size: number }>(`/api/v1/items/${item.id}/download`, { body: { file_id: file?.id } });
      const a = document.createElement("a");
      a.href = mediaUrl(r.url)!;
      a.download = r.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(t("item.downloadStarted", { name: r.name }));
    } catch (e) { toast((e as ApiError).message); }
  };
  const more: { icon: ReactNode; label: string; run: () => void }[] = [
    { icon: <ListPlus />, label: t("playlist.addTo"), run: () => setDialog("playlist") },
    ...(me?.is_admin && (item.kind === "movie" || item.kind === "series") ? [
      { icon: <Library />, label: t("collection.addTo"), run: () => setDialog("collection") },
      { icon: <SearchCheck />, label: t("item.identify"), run: () => setDialog("identify") },
      { icon: <RefreshCw />, label: t("item.refresh"), run: async () => { await api(`/api/v1/items/${item.id}/refresh`, { method: "POST" }); toast(t("item.refreshQueued")); } },
    ] : []),
    ...(me?.is_admin && item.manual_collection ? [
      { icon: <Pencil />, label: t("collection.rename"), run: () => setDialog("renameCollection") },
      { icon: <Trash2 />, label: t("collection.delete"), run: () => setDialog("deleteCollection") },
    ] : []),
    ...(me?.is_admin && !item.manual_collection ? [{ icon: <Pencil />, label: t("item.edit"), run: () => setDialog("edit") }] : []),
  ];

  return (
    <div className={`title title--${item.kind}`}>
      <div className="title__backdrop" aria-hidden>
        {(item.images.backdrop || item.images.still) && <img src={imageUrl(item.images.backdrop ?? item.images.still, 1600)} alt="" fetchPriority="high" />}
      </div>
      {library && <Link to={`/library/${library.id}`} className="title__back"><ArrowLeft />{library.name}</Link>}

      <header className="title__head">
        <div className="title__poster">
          {item.images.poster && <img className="title__glow" src={imageUrl(item.images.poster, 200)} alt="" aria-hidden />}
          <div className="title__art" style={{ background: item.images.poster_color ?? undefined }}>
            {item.images.poster && <img src={imageUrl(item.images.poster, 500)} alt="" />}
          </div>
        </div>
        <div className="title__info">
          {item.series_title && item.series_id && <Link to={`/item/${item.series_id}`} className="title__eyebrow"><i aria-hidden />{item.series_title}</Link>}
          {eyebrow && <div className="title__eyebrow"><i aria-hidden />{eyebrow}</div>}
          <h1 className="title__name">{item.images.logo && item.kind !== "episode" ? <img className="title__logo" src={imageUrl(item.images.logo)} alt={item.title} /> : item.title}</h1>
          {item.tagline && <p className="title__tagline">{item.tagline}</p>}
          <div className="title__meta">
            {meta.map((m, i) => <span key={i}>{m}</span>)}
            {item.community_rating ? <span className="stage__rating">★ {num(item.community_rating, 1)}</span> : null}
            {badges.map((b) => <span key={b} className="stage__badge">{b}</span>)}
          </div>
          {item.genres.length > 0 && (
            <div className="title__genres">{item.genres.map((g) => <Link key={g} to={`/browse?genre=${encodeURIComponent(g)}`}>{g}</Link>)}</div>
          )}
          {me?.permissions.expired && <Alert tone="warning">{t("item.expired")}</Alert>}
          {item.overview && <p className={`title__overview${fullOverview ? " is-open" : ""}`}>{item.overview}</p>}
          {item.overview && <button type="button" className="title__readmore" aria-expanded={fullOverview} onClick={() => setFullOverview(!fullOverview)}>{t(fullOverview ? "item.less" : "item.more")}</button>}
          <div className="title__actions">
            {canPlay && <button className="pl-btn pl-btn--primary title__play" onClick={play}><Play fill="currentColor" />{playbackLabel}</button>}
            {item.kind !== "collection" && (
              <button className="pl-btn stage__glass" aria-pressed={item.user_data.favorite} onClick={() => toggle("favorite", !item.user_data.favorite)}>
                {item.user_data.favorite ? <Check /> : <Plus />}{t(item.user_data.favorite ? "home.saved" : "nav.myList")}
              </button>
            )}
            {item.trailers && item.trailers.length > 0 && (
              <button className="pl-btn stage__glass title__trailer" onClick={() => setTrailer(item.trailers![0])} aria-label={t("item.trailer")} title={t("item.trailer")}><Clapperboard /><span>{t("item.trailer")}</span></button>
            )}
            <div className="title__tools">
              {item.kind !== "collection" && (
                <button className={item.user_data.played ? "is-on" : undefined} onClick={() => toggle("played", !item.user_data.played)} aria-pressed={item.user_data.played}
                  aria-label={item.user_data.played ? t("item.markUnplayed") : t("item.markPlayed")} title={item.user_data.played ? t("item.markUnplayed") : t("item.markPlayed")}><Check /></button>
              )}
              {isPlayable && me?.permissions.allow_download && !me.permissions.expired && (
                <button onClick={download} aria-label={t("item.download")} title={t("item.download")}><Download /></button>
              )}
              <MoreMenu label={t("item.moreActions")} items={more} />
            </div>
          </div>
          {item.kind === "series" && epTotal > 0 && (
            <div className="title__progress"><div aria-hidden><span style={{ width: `${(epWatched / epTotal) * 100}%` }} /></div>{t("item.watchedCount", { watched: epWatched, total: epTotal })}</div>
          )}
          {(director || (item.studios.length > 0 && item.kind !== "episode") || (item.collections?.length ?? 0) > 0) && (
            <p className="title__credits">
              {director && <>{t("item.directedBy", { name: "" })}<Link to={`/person/${director.id}`}>{director.name}</Link></>}
              {item.studios.length > 0 && item.kind !== "episode" && <span>{item.studios.slice(0, 3).map((s, i) => <Fragment key={s}>{i > 0 && ", "}<Link to={`/browse?studio=${encodeURIComponent(s)}`}>{s}</Link></Fragment>)}</span>}
              {item.collections && item.collections.length > 0 && <span>{t("item.partOf")} {item.collections.map((c, i) => <Fragment key={c.id}>{i > 0 && ", "}<Link to={`/item/${c.id}`}>{c.title}</Link></Fragment>)}</span>}
            </p>
          )}
          {item.match_state === "review" && me?.is_admin && <Alert tone="warning">{t("item.needsReview")}</Alert>}
        </div>
      </header>

      {trailer && (
        <Dialog wide title={trailer.name ?? t("item.trailer")} onClose={() => setTrailer(null)}
          footer={item.trailers!.length > 1 ? <>{item.trailers!.map((tr, i) => <button key={tr.key} className={`pl-btn pl-btn--sm ${tr.key === trailer.key ? "pl-btn--primary" : "pl-btn--ghost"}`} onClick={() => setTrailer(tr)}>{tr.name ?? `${t("item.trailer")} ${i + 1}`}</button>)}</> : undefined}>
          <div className="trailer-frame">
            <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.key)}?autoplay=1&rel=0`} title={trailer.name ?? t("item.trailer")} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          </div>
        </Dialog>
      )}

      <div className="title__content">
        {file && (
          <div className="title__facts">
            <div className="title__fact">
              <Layers aria-hidden />
              {files.length > 1 ? (
                <SelectField label={t("item.version")} value={String(fileIdx)} onChange={(value) => setFileIdx(Number(value))} options={files.map((f, i) => ({ value: String(i), label: f.version_label ?? f.name }))} />
              ) : (
                <div><small>{t("item.version")}</small><b>{file.version_label ?? file.container?.toUpperCase() ?? file.name}</b></div>
              )}
            </div>
            <div className="title__fact"><AudioLines aria-hidden /><div><small>{t("item.audio")}</small><b>{languages(file.audio) || file.audio.map((track) => track.codec.toUpperCase()).join(" · ") || "—"}</b></div></div>
            <div className="title__fact"><Captions aria-hidden /><div><small>{t("item.subtitles")}</small><b>{languages(file.subtitles) || (file.subtitles.length ? String(file.subtitles.length) : "—")}</b></div></div>
            <div className="title__fact"><MonitorPlay aria-hidden /><div><small>{t("item.quality")}</small><b>{quality ?? "—"}</b></div></div>
          </div>
        )}

        {members && members.length > 0 && (
          <section className="title__section">
            <h2>{t("item.collectionMovies")}</h2>
            <div className="poster-grid">{members.map((m) => (
              <div key={m.id} className="removable">
                <PosterCard item={m} metaOverride="" />
                {me?.is_admin && item.manual_collection && (
                  <button type="button" className="removable__x icon-btn" aria-label={t("collection.removeItem", { title: m.title })} title={t("collection.removeItem", { title: m.title })} onClick={async () => {
                    await api(`/api/v1/collections/${item.id}/items/${m.id}`, { method: "DELETE" });
                    qc.invalidateQueries({ queryKey: ["items", "children", id, "members"] });
                  }}><X size={16} /></button>
                )}
              </div>
            ))}</div>
          </section>
        )}

        {seasons && seasons.length > 0 && (
          <section className="title__section">
            <div className="title__section-head">
              <h2>{t("item.episodeList")}{episodes && <small>{t("item.episodes", { count: episodes.length })}</small>}</h2>
              <Row base="title__seasons" wrap="row-scroll--seasons" role="tablist" aria-label={t("item.seasonsLabel")}>
                {seasons.map((s) => (
                  <button key={s.id} role="tab" aria-selected={s.id === currentSeason} className={s.id === currentSeason ? "is-on" : undefined} onClick={() => setSeason(s.id)}>{s.title}</button>
                ))}
              </Row>
            </div>
            <div className="title__episodes">
              {episodeRows.map((row) => {
                if (row.kind === "missing") return (
                  <div key={`m${row.m.episode}`} className="title__ep title__ep--missing">
                    <div className="title__still"><span className="title__ep-num">E{row.m.episode}</span></div>
                    <div className="title__ep-text">
                      <div className="title__ep-head"><b>{row.m.title ?? t("item.episodeN", { n: row.m.episode })}</b><Badge>{t("item.missing")}</Badge></div>
                      {row.m.air_date && <small>{date(row.m.air_date)}</small>}
                      {row.m.overview && <p>{row.m.overview}</p>}
                    </div>
                  </div>
                );
                const { e } = row;
                const prog = e.runtime_ms && e.user_data.position_ms > 0 && !e.user_data.played ? Math.min(1, e.user_data.position_ms / e.runtime_ms) : 0;
                return (
                  <article key={e.id} className={`title__ep${e.available ? "" : " is-unavailable"}`}>
                    <Link to={`/item/${e.id}`} className="title__ep-link">
                      <div className="title__still">
                        {e.images.still && <img src={imageUrl(e.images.still, 400)} alt="" loading="lazy" />}
                        <span className="title__ep-num">E{e.index_number}</span>
                        {e.user_data.played && <span className="title__ep-seen" title={t("item.watched")}><Check /></span>}
                        {prog > 0 && <div className="title__ep-bar" aria-label={t("player.position")}><span style={{ width: `${prog * 100}%` }} /></div>}
                      </div>
                      <div className="title__ep-text">
                        <div className="title__ep-head"><b>{e.title}</b><span>{e.runtime_ms ? duration(e.runtime_ms) : ""}</span></div>
                        {e.overview && <p>{e.overview}</p>}
                      </div>
                    </Link>
                    {e.available
                      ? <Link className="title__ep-play" to={`/play/${e.id}`} aria-label={`${t("player.play")} · ${e.title}`}><Play fill="currentColor" /></Link>
                      : <span className="title__ep-off">{t("item.unavailable")}</span>}
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {item.extras && item.extras.length > 0 && (
          <section className="title__section">
            <h2>{t("item.extras")}</h2>
            <div className="extras">
              {item.extras.map((x) => (
                <button key={x.file_id} type="button" className="extra-card" onClick={() => nav(`/play/${item.id}?file=${x.file_id}`)}>
                  <span className="extra-card__icon"><Play size={18} fill="currentColor" /></span>
                  <span style={{ minWidth: 0 }}>
                    <span className="t-label" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.title}</span>
                    <span className="t-small subtle">{[x.kind ? t(`item.extraKind.${x.kind}` as "item.extraKind.extra") : null, x.duration_ms ? duration(x.duration_ms) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {item.people.length > 0 && (
          <section className="title__section">
            <h2>{t("item.cast")}</h2>
            <Row className="title__people">
              {item.people.map((p, i) => (
                <Link className="title__person" key={`${p.name}-${p.role}-${i}`} to={`/person/${p.id}`}>
                  <div className="title__person-img">{p.image && <img src={imageUrl(p.image, 185)} alt="" loading="lazy" />}</div>
                  <b>{p.name}</b>
                  <small>{p.role === "actor" ? p.character : t(`item.role.${p.role}` as "item.role.director")}</small>
                </Link>
              ))}
            </Row>
          </section>
        )}

        {similar && similar.length > 0 && (
          <section className="title__section">
            <h2>{t("item.similar")}</h2>
            <Row className="title__similar">{similar.map((s) => <PosterCard key={s.id} item={s} metaOverride="" />)}</Row>
          </section>
        )}

        {file && (
          <details className="title__technical">
            <summary>{t("item.technical")}<ChevronDown aria-hidden /></summary>
            <div className="stack">
              <TechInfo file={file} />
              {me?.is_admin && isPlayable && <SubtitleTools item={item} file={file} />}
            </div>
          </details>
        )}

        {item.kind === "season" && episodes === undefined && <PosterCard item={item} />}
      </div>
      {dialog === "identify" && <IdentifyDialog item={item} onClose={() => setDialog(null)} />}
      {dialog === "edit" && <EditDialog item={item} onClose={() => setDialog(null)} />}
      {dialog === "playlist" && <AddToPlaylist itemId={item.id} onClose={() => setDialog(null)} />}
      {dialog === "collection" && <AddToCollection itemId={item.id} onClose={() => setDialog(null)} />}
      {dialog === "renameCollection" && <CollectionName initial={item.title} onClose={() => setDialog(null)} onSave={async (name) => {
        await api(`/api/v1/collections/${item.id}`, { method: "PATCH", body: { name } });
        qc.invalidateQueries();
      }} />}
      {dialog === "deleteCollection" && <Confirm danger title={t("collection.deleteTitle", { name: item.title })} message={t("collection.deleteMessage")} confirmLabel={t("common.delete")} onClose={() => setDialog(null)} onConfirm={async () => {
        await api(`/api/v1/collections/${item.id}`, { method: "DELETE" });
        qc.invalidateQueries();
        nav(-1);
      }} />}
    </div>
  );
}

/** Menu "Altre azioni" (⋯): voci meno frequenti e strumenti da amministratore. Esc o clic fuori lo chiudono. */
function MoreMenu({ label, items }: { label: string; items: { icon: ReactNode; label: string; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    box.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("keydown", key); };
  }, [open]);
  if (items.length === 0) return null;
  return (
    <div className="title__more" ref={box}>
      <button ref={btn} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)}><Ellipsis /></button>
      {open && (
        <div className="title__menu" role="menu">
          {items.map((it) => (
            <button key={it.label} role="menuitem" onClick={() => { setOpen(false); it.run(); }}>{it.icon}{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
