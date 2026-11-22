import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ListVideo, Play, Plus, Pencil, Trash2, ArrowUp, ArrowDown, X, ArrowLeft } from "lucide-react";
import { api, imageUrl } from "../api/client";
import type { PlaylistDetail, PlaylistSummary } from "../api/types";
import { Confirm, Dialog, TextField, toast, Switch } from "../components/ui";
import { useI18n } from "../i18n";

export function usePlaylists() {
  return useQuery({ queryKey: ["playlists"], queryFn: () => api<{ items: PlaylistSummary[] }>("/api/v1/playlists").then((r) => r.items) });
}

/** Indirizzo del player dentro una playlist: alla fine di ogni voce si passa alla successiva. */
export function playlistPlayUrl(playlistId: string, index: number, itemId: string) {
  return `/play/${itemId}?pl=${playlistId}&i=${index}`;
}

function usePlaylist(id: string | undefined) {
  return useQuery({ queryKey: ["playlist", id], queryFn: () => api<PlaylistDetail>(`/api/v1/playlists/${id}`), enabled: !!id });
}

/** Prime locandine distinte di una playlist (per il mosaico). */
function postersOf(p?: PlaylistDetail) {
  const out: string[] = [];
  for (const e of p?.items ?? []) {
    const src = e.images.poster ?? e.images.still ?? e.images.backdrop;
    if (src && !out.includes(src)) out.push(src);
    if (out.length === 4) break;
  }
  return out;
}

/** Copertina: mosaico 2×2 con almeno 4 locandine, altrimenti la prima (o un'icona). */
function Mosaic({ posters, big = false }: { posters: string[]; big?: boolean }) {
  const w = big ? 400 : 240;
  return (
    <div className={`plg-mosaic${big ? " plg-mosaic--big" : ""}${posters.length >= 4 ? " is-grid" : ""}`} aria-hidden>
      {posters.length === 0 ? <ListVideo className="plg-mosaic__icon" />
        : posters.length >= 4 ? posters.map((s) => <img key={s} src={imageUrl(s, w / 2)} alt="" loading="lazy" decoding="async" />)
        : <img src={imageUrl(posters[0], w)} alt="" loading="lazy" decoding="async" />}
    </div>
  );
}

function NameDialog({ title, initial, onSave, onClose }: { title: string; initial?: string; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(initial ?? "");
  return (
    <Dialog title={title} onClose={onClose} footer={<>
      <button className="pl-btn pl-btn--ghost" onClick={onClose}>{t("common.cancel")}</button>
      <button className="pl-btn pl-btn--primary" disabled={!name.trim()} onClick={async () => { await onSave(name.trim()); onClose(); }}>{t("common.save")}</button>
    </>}>
      <div className="plg-pick">
        <TextField label={t("playlist.name")} value={name} onChange={(e) => setName(e.target.value)} autoFocus onKeyDown={async (e) => { if (e.key === "Enter" && name.trim()) { await onSave(name.trim()); onClose(); } }} />
      </div>
    </Dialog>
  );
}

/** Card di una playlist nell'elenco. */
function PlaylistCard({ p }: { p: PlaylistSummary }) {
  const { t, duration } = useI18n();
  // ponytail: una richiesta di dettaglio per card (cache condivisa con la pagina della playlist); se le playlist diventano tante, far mandare al server le prime 4 locandine nel riepilogo.
  const { data } = usePlaylist(p.id);
  const posters = data ? postersOf(data) : p.poster ? [p.poster] : [];
  const meta = [t("playlist.count", { count: p.count }), p.runtime_ms ? duration(p.runtime_ms) : null].filter(Boolean).join(" · ");
  const badge = p.mine === false ? t("playlist.by", { owner: p.owner ?? "" }) : p.shared ? t("playlist.sharedShort") : null;
  return (
    <Link to={`/playlist/${p.id}`} className="plg-card">
      <Mosaic posters={posters} />
      {badge && <span className="plg-card__badge">{badge}</span>}
      <div className="plg-card__name">{p.name}</div>
      <div className="plg-card__meta">{meta}</div>
    </Link>
  );
}

/** Elenco delle playlist dell'utente. */
export default function Playlists() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data } = usePlaylists();
  const [creating, setCreating] = useState(false);
  const aura = data?.find((p) => p.poster)?.poster;
  const newBtn = <button className="pl-btn pl-btn--primary title__play plg-cta" onClick={() => setCreating(true)}><Plus />{t("playlist.new")}</button>;
  return (
    <div className="plg">
      <div className="catalogue__aura" aria-hidden>{aura && <img key={aura} src={imageUrl(aura, 800)} alt="" />}</div>
      <header className="catalogue__top">
        <div>
          <div className="title__eyebrow"><i aria-hidden />{t("playlistGlass.eyebrow")}</div>
          <h1 className="catalogue__name">{t("nav.playlists")}</h1>
          <div className="catalogue__count">{data ? t("playlistGlass.countLists", { count: data.length }) : t("playlistGlass.subtitle")}</div>
        </div>
        {data?.length !== 0 && newBtn}
      </header>
      {data && data.length === 0 && (
        <div className="plg-empty">
          <span className="plg-empty__icon" aria-hidden><ListVideo /></span>
          <p>{t("playlist.none")}</p>
          {newBtn}
        </div>
      )}
      {data && data.length > 0 && (
        <div className="plg-grid">
          {data.map((p) => <PlaylistCard key={p.id} p={p} />)}
        </div>
      )}
      {creating && <NameDialog title={t("playlist.new")} onClose={() => setCreating(false)} onSave={async (name) => {
        const r = await api<{ id: string }>("/api/v1/playlists", { body: { name } });
        qc.invalidateQueries({ queryKey: ["playlists"] });
        nav(`/playlist/${r.id}`);
      }} />}
    </div>
  );
}

/** Una playlist: voci in ordine, riproduzione in sequenza, riordino. */
export function PlaylistPage() {
  const { id } = useParams();
  const { t, duration } = useI18n();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data } = usePlaylist(id);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  if (!data) return null;
  const mine = data.mine !== false;
  const refresh = () => { qc.invalidateQueries({ queryKey: ["playlist", id] }); qc.invalidateQueries({ queryKey: ["playlists"] }); };
  const move = async (entry: string, index: number) => { await api(`/api/v1/playlists/${id}/move`, { body: { entry_id: entry, index } }); refresh(); };
  const aura = data.items.find((e) => e.images.backdrop)?.images.backdrop ?? data.items[0]?.images.poster;
  const eyebrow = !mine ? t("playlist.by", { owner: data.owner ?? "" }) : data.shared ? t("playlist.sharedShort") : t("playlistGlass.eyebrowOne");
  return (
    <div className="plg plg--detail">
      <div className="catalogue__aura" aria-hidden>{aura && <img key={aura} src={imageUrl(aura, 800)} alt="" />}</div>
      <Link to="/playlists" className="title__back"><ArrowLeft />{t("nav.playlists")}</Link>
      <header className="plg-hero">
        <Mosaic posters={postersOf(data)} big />
        <div className="plg-hero__info">
          <div className="title__eyebrow"><i aria-hidden />{eyebrow}</div>
          <h1 className="catalogue__name plg-hero__name">{data.name}</h1>
          <div className="catalogue__count">{[t("playlist.count", { count: data.items.length }), data.runtime_ms ? duration(data.runtime_ms) : null].filter(Boolean).join(" · ")}</div>
          <div className="title__actions plg-hero__actions">
            {data.items.length > 0 && <button className="pl-btn pl-btn--primary title__play" onClick={() => nav(playlistPlayUrl(data.id, 0, data.items[0].id))}><Play fill="currentColor" />{t("playlist.playAll")}</button>}
            {mine && (
              <div className="title__tools">
                <button type="button" onClick={() => setDialog("rename")} aria-label={t("playlist.rename")} title={t("playlist.rename")}><Pencil /></button>
                <button type="button" onClick={() => setDialog("delete")} aria-label={t("common.delete")} title={t("common.delete")}><Trash2 /></button>
              </div>
            )}
          </div>
          {mine && (
            <div className="plg-share">
              <Switch checked={!!data.shared} onChange={async (v) => { await api(`/api/v1/playlists/${id}`, { method: "PATCH", body: { shared: v } }); refresh(); }} label={t("playlist.share")} hint={t("playlist.shareHint")} />
            </div>
          )}
        </div>
      </header>
      {data.items.length === 0 ? (
        <div className="plg-empty">
          <span className="plg-empty__icon" aria-hidden><ListVideo /></span>
          <p>{t("playlist.empty")}</p>
        </div>
      ) : (
        <ol className="plg-items" aria-label={data.name}>
          {data.items.map((e, i) => {
            const title = e.kind === "episode" ? `${e.series_title ?? ""} · S${e.parent_index_number} E${e.index_number}` : e.title;
            const sub = e.kind === "episode" ? e.title : [e.year, e.runtime_ms ? duration(e.runtime_ms) : null].filter(Boolean).join(" · ");
            const art = e.images.still ?? e.images.backdrop ?? e.images.poster;
            return (
              <li key={e.entry_id} className="plg-item">
                <span className="plg-item__num" aria-hidden>{i + 1}</span>
                <Link to={`/item/${e.id}`} className="plg-item__main">
                  <span className="plg-item__thumb">{art && <img src={imageUrl(art, 300)} alt="" loading="lazy" decoding="async" />}</span>
                  <span className="plg-item__text">
                    <span className="plg-item__title">{title}</span>
                    {sub && <span className="plg-item__sub">{sub}</span>}
                  </span>
                </Link>
                <div className="title__tools plg-item__tools">
                  <button type="button" onClick={() => nav(playlistPlayUrl(data.id, i, e.id))} aria-label={`${t("player.play")}: ${title}`} title={t("player.play")}><Play /></button>
                  {mine && <>
                    <button type="button" disabled={i === 0} onClick={() => move(e.entry_id, i - 1)} aria-label={t("playlist.up")} title={t("playlist.up")}><ArrowUp /></button>
                    <button type="button" disabled={i === data.items.length - 1} onClick={() => move(e.entry_id, i + 1)} aria-label={t("playlist.down")} title={t("playlist.down")}><ArrowDown /></button>
                    <button type="button" onClick={async () => { await api(`/api/v1/playlists/${id}/items/${e.entry_id}`, { method: "DELETE" }); refresh(); }} aria-label={t("playlist.remove")} title={t("playlist.remove")}><X /></button>
                  </>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {dialog === "rename" && <NameDialog title={t("playlist.rename")} initial={data.name} onClose={() => setDialog(null)} onSave={async (name) => { await api(`/api/v1/playlists/${id}`, { method: "PATCH", body: { name } }); refresh(); }} />}
      {dialog === "delete" && <Confirm danger title={t("playlist.deleteTitle", { name: data.name })} message={t("playlist.deleteMessage")} confirmLabel={t("common.delete")} onClose={() => setDialog(null)} onConfirm={async () => {
        await api(`/api/v1/playlists/${id}`, { method: "DELETE" });
        qc.invalidateQueries({ queryKey: ["playlists"] });
        nav("/playlists");
      }} />}
    </div>
  );
}

/** Dialogo "Aggiungi a playlist" dal dettaglio di un film, episodio, stagione, serie o collezione. */
export function AddToPlaylist({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data } = usePlaylists();
  const [name, setName] = useState("");
  const done = (added: number, playlist: string) => {
    qc.invalidateQueries({ queryKey: ["playlists"] });
    qc.invalidateQueries({ queryKey: ["playlist"] });
    toast(t("playlist.added", { count: added, name: playlist }));
    onClose();
  };
  const create = async () => {
    if (!name.trim()) return;
    const r = await api<{ added: number }>("/api/v1/playlists", { body: { name: name.trim(), item_ids: [itemId] } });
    done(r.added, name.trim());
  };
  const own = data?.filter((p) => p.mine !== false) ?? [];
  return (
    <Dialog title={t("playlist.addTo")} onClose={onClose} footer={<button className="pl-btn pl-btn--ghost" onClick={onClose}>{t("common.cancel")}</button>}>
      <div className="plg-pick">
        {own.length > 0 && (
          <div className="plg-pick__list">
            {own.map((p) => (
              <button key={p.id} type="button" className="plg-pick__row" onClick={async () => {
                const r = await api<{ added: number }>(`/api/v1/playlists/${p.id}/items`, { body: { item_ids: [itemId] } });
                done(r.added, p.name);
              }}>
                <Mosaic posters={p.poster ? [p.poster] : []} />
                <span className="plg-pick__text"><span className="plg-pick__name">{p.name}</span><span className="plg-pick__meta">{t("playlist.count", { count: p.count })}</span></span>
                <Plus className="plg-pick__add" aria-hidden />
              </button>
            ))}
          </div>
        )}
        <div className="plg-pick__new">
          <TextField label={t("playlist.newName")} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") create(); }} />
          <button className="pl-btn pl-btn--primary" disabled={!name.trim()} onClick={create}><Plus />{t("playlist.create")}</button>
        </div>
      </div>
    </Dialog>
  );
}
