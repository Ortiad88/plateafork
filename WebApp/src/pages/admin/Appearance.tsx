import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Check, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "../../api/client";
import { Alert, Dialog, TextField, toast } from "../../components/ui";
import { useI18n } from "../../i18n";
import { COLOR_KEYS, DEFAULT, PRESETS, derive, findPalette, previewPalette, readPalette, writePalette, type Palette, type PaletteState } from "../../lib/palette";

const vars = (p: Palette) => derive(p) as unknown as CSSProperties;

function PaletteCard({ p, on, onPick, onEdit, onDelete }: { p: Palette; on: boolean; onPick: () => void; onEdit?: () => void; onDelete?: () => void }) {
  const { t } = useI18n();
  return (
    <div className={`pal-card${on ? " is-on" : ""}`} style={vars(p)}>
      <button type="button" className="pal-card__pick" aria-pressed={on} onClick={onPick}>
        <span className="pal-card__art"><b><Play aria-hidden />{t("player.play")}</b><i /></span>
        {on && <span className="pal-card__check"><Check aria-hidden /></span>}
        <span className="pal-card__row">
          <span className="pal-card__name">{p.name}</span>
          <span className="pal-card__dots" aria-hidden>{COLOR_KEYS.map((k) => <span key={k} style={{ background: p[k] }} />)}</span>
        </span>
      </button>
      {onEdit && onDelete && (
        <span className="pal-card__tools">
          <button type="button" onClick={onEdit}><Pencil aria-hidden />{t("appearance.edit")}</button>
          <button type="button" onClick={onDelete}><Trash2 aria-hidden />{t("appearance.delete")}</button>
        </span>
      )}
    </div>
  );
}

function Editor({ start, taken, onClose, onSave }: { start: Palette; taken: string[]; onClose: () => void; onSave: (p: Palette) => void }) {
  const { t } = useI18n();
  const [d, setD] = useState(start);
  const name = d.name.trim();
  const dup = name !== start.name && taken.includes(name);
  return (
    <Dialog wide title={start.name ? t("appearance.editTitle") : t("appearance.newTitle")} onClose={onClose}
      footer={<>
        <button className="pl-btn pl-btn--ghost" onClick={onClose}>{t("common.cancel")}</button>
        <button className="pl-btn pl-btn--primary" disabled={!name || dup} onClick={() => onSave({ ...d, name })}>{t("appearance.savePalette")}</button>
      </>}>
      <div className="pal-editor">
        <div>
          <TextField label={t("appearance.name")} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} hint={dup ? t("appearance.nameTaken") : undefined} autoFocus />
          {COLOR_KEYS.map((k) => (
            <label key={k} className="pal-editor__field">
              <span><b>{t(`appearance.keys.${k}`)}</b><small>{t(`appearance.keys.${k}Hint`)}</small></span>
              <span><code>{d[k]}</code><input type="color" value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} /></span>
            </label>
          ))}
        </div>
        <div className="pal-mini" style={vars(d)}>
          <b>{t("appearance.preview")}</b>
          <span className="pal-mini__btn"><Play aria-hidden />{t("player.play")}</span>
          <span className="pal-mini__chips"><span className="is-on">Film</span><span>{t("appearance.series")}</span></span>
          <span className="pal-mini__bar"><i /></span>
          <small>{t("appearance.bgHint")}</small>
        </div>
      </div>
    </Dialog>
  );
}

export default function Appearance({ css, onSaved }: { css: string; onSaved: () => void }) {
  const { t } = useI18n();
  const saved = useMemo(() => readPalette(css), [css]);
  const [state, setState] = useState<PaletteState>(saved.state);
  const [sel, setSel] = useState(saved.state.active);
  const [edit, setEdit] = useState<{ p: Palette; i: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setState(saved.state); setSel(saved.state.active); }, [saved]);

  const current = findPalette(state, sel) ?? DEFAULT;
  const applied = findPalette(saved.state, saved.state.active) ?? DEFAULT;
  // Anteprima dal vivo su tutta la pagina finché non si applica; via all'uscita.
  useEffect(() => { previewPalette(current); }, [current]);
  useEffect(() => () => previewPalette(null), []);

  const persist = async (next: PaletteState, msg: string) => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/v1/admin/settings/general", { method: "PUT", body: { custom_css: writePalette(saved.rest, next) } });
      toast(msg);
      onSaved();
    } catch (e) { setError((e as ApiError).message); } finally { setBusy(false); }
  };
  const changed = sel !== saved.state.active || JSON.stringify(state.custom) !== JSON.stringify(saved.state.custom);
  const names = [...PRESETS, ...state.custom].map((p) => p.name);

  return (
    <div className="pal-page">
      <section>
        <h2 className="pal-page__h">{t("appearance.presets")}</h2>
        <p className="pal-page__sub">{t("appearance.presetsHint")}</p>
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="pal-grid">
          {PRESETS.map((p) => <PaletteCard key={p.name} p={p} on={p.name === sel} onPick={() => setSel(p.name)} />)}
        </div>
        <h2 className="pal-page__h">{t("appearance.custom")}</h2>
        <p className="pal-page__sub">{t("appearance.customHint")}</p>
        <div className="pal-grid">
          {state.custom.map((p, i) => (
            <PaletteCard key={p.name} p={p} on={p.name === sel} onPick={() => setSel(p.name)} onEdit={() => setEdit({ p, i })}
              onDelete={() => {
                if (!confirm(t("appearance.confirmDelete", { name: p.name }))) return;
                const next = { ...state, custom: state.custom.filter((_, j) => j !== i) };
                if (sel === p.name) setSel(saved.state.active === p.name ? DEFAULT.name : saved.state.active);
                setState(next);
              }} />
          ))}
          <button type="button" className="pal-new" onClick={() => setEdit({ p: { ...current, name: "" }, i: -1 })}><em><Plus aria-hidden /></em>{t("appearance.create")}</button>
        </div>
        <p className="pal-page__note">{t("appearance.note")}</p>
      </section>

      <aside className="pal-preview" aria-label={t("appearance.preview")}>
        <div className="pal-preview__head"><b>{t("appearance.preview")}</b><span>{current.name} · {current === applied && !changed ? t("appearance.inUse") : t("appearance.notApplied")}</span></div>
        <div className="pal-preview__hero"><span className="pal-mini__btn"><Play aria-hidden />{t("player.play")}</span></div>
        <div className="pal-preview__prog"><small>{t("appearance.resume")}</small><span className="pal-mini__bar"><i /></span></div>
        <span className="pal-mini__chips"><span className="is-on">Film</span><span>{t("appearance.series")}</span><span>4K</span></span>
        <div className="pal-preview__actions">
          <button className="pl-btn pl-btn--ghost" disabled={!changed || busy} onClick={() => { setState(saved.state); setSel(saved.state.active); }}>{t("common.cancel")}</button>
          <button className="pl-btn pl-btn--primary" disabled={!changed || busy} onClick={() => persist({ ...state, active: sel }, t("appearance.applied"))}>{t("appearance.apply")}</button>
        </div>
      </aside>

      {edit && <Editor start={edit.p} taken={names} onClose={() => setEdit(null)} onSave={(p) => {
        const custom = edit.i >= 0 ? state.custom.map((x, j) => (j === edit.i ? p : x)) : [...state.custom, p];
        setState({ ...state, custom });
        setSel(p.name);
        setEdit(null);
      }} />}
    </div>
  );
}
