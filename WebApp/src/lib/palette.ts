// Palette dei colori (Amministrazione › Impostazioni › Aspetto).
// ponytail: niente impostazione nuova nel server: la palette scelta e quelle create vivono in un blocco gestito
// dentro il CSS personalizzato (Impostazioni › Generali), che il server serve già a tutti, pagina di accesso inclusa.

export interface Palette { name: string; luce: string; p1: string; p2: string; p3: string; bg: string }
export interface PaletteState { active: string; custom: Palette[] }

export const PRESETS: Palette[] = [
  ["Platea", "#0ed4ee", "#005bb7", "#3b43b7", "#7029b4", "#071325"],
  ["Oceano", "#5eead4", "#0369a1", "#0e7490", "#0f766e", "#04161c"],
  ["Tramonto", "#ffd166", "#e85d04", "#d00060", "#7b2cbf", "#170a12"],
  ["Smeraldo", "#a3e635", "#047857", "#059669", "#0d9488", "#04140e"],
  ["Rubino", "#ff8fa3", "#8c0a1e", "#c81d38", "#6d0a3a", "#12060a"],
  ["Aurora", "#7cffcb", "#0ea5e9", "#8b5cf6", "#ec4899", "#0a0f24"],
  ["Oro", "#ffe08a", "#9a6b00", "#c8950f", "#7a5a14", "#0d0b07"],
  ["Ghiaccio", "#e0f2fe", "#0284c7", "#3b82f6", "#6366f1", "#0a1220"],
  ["Neon", "#39ff14", "#c026d3", "#7c3aed", "#2563eb", "#07040e"],
  ["Grafite", "#e5e7eb", "#374151", "#4b5563", "#6b7280", "#0b0c0f"],
].map(([name, luce, p1, p2, p3, bg]) => ({ name, luce, p1, p2, p3, bg }));

export const DEFAULT = PRESETS[0];
export const COLOR_KEYS = ["luce", "p1", "p2", "p3", "bg"] as const;

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => "#" + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
/** a mescolato con b: t = quota di b. */
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const W = "#ffffff", K = "#000000";

/** Tutte le variabili CSS ricavate dai 5 colori. "Platea" restituisce i valori originali esatti di cinema.css. */
export function derive(p: Palette): Record<string, string> {
  const accent = mix(p.p2, W, 0.45);
  const tint = (t: number) => mix(p.bg, accent, t);
  const mid = mix(mix(p.p1, p.p2, 0.5), W, 0.25);
  const v: Record<string, string> = {
    "--pal-luce": p.luce, "--pal-p1": p.p1, "--pal-p2": p.p2, "--pal-p3": p.p3, "--pal-p3l": mix(p.p3, W, 0.3), "--pal-mid": mid,
    "--pal-accent": accent, "--pal-focus": mix(accent, p.luce, 0.4), "--pal-sel1": mix(p.p1, K, 0.45), "--pal-sel2": mix(p.p3, K, 0.45),
    "--pal-bg": p.bg, "--pal-s1": tint(0.04), "--pal-s2": tint(0.12), "--pal-s3": tint(0.2), "--pal-line": tint(0.23), "--pal-line2": tint(0.38),
    "--pal-ph": tint(0.11), "--pal-side1": mix(p.bg, p.p1, 0.04), "--pal-side2": mix(p.bg, p.p2, 0.1), "--pal-glow": tint(0.15), "--pal-glass": tint(0.07),
  };
  return { ...v, "--blue": mid, "--blue-hover": mix(mid, K, 0.12), "--blue-text": accent, "--blue-soft": v["--pal-sel1"], "--focus": v["--pal-focus"] };
}

const START = "/* platea:palette ";
const END = "/* platea:palette:end */";
const BLOCK = /\/\* platea:palette (\{.*?\}) \*\/[\s\S]*?\/\* platea:palette:end \*\/\n?/;

/** Legge il blocco della palette dal CSS personalizzato; `rest` è il CSS scritto a mano dall'amministratore. */
export function readPalette(css: string): { state: PaletteState; rest: string } {
  const m = css.match(BLOCK);
  let state: PaletteState = { active: DEFAULT.name, custom: [] };
  if (m) try { state = { ...state, ...JSON.parse(m[1]) }; } catch { /* blocco rovinato a mano: si riparte da Platea */ }
  return { state, rest: m ? css.replace(BLOCK, "") : css };
}

export function findPalette(s: PaletteState, name: string): Palette | undefined {
  return s.custom.find((p) => p.name === name) ?? PRESETS.find((p) => p.name === name);
}

/** CSS personalizzato con il blocco aggiornato in testa. Con "Platea" e nessuna palette creata il blocco sparisce. */
export function writePalette(rest: string, s: PaletteState): string {
  const p = findPalette(s, s.active) ?? DEFAULT;
  if (p === DEFAULT && !s.custom.length) return rest.trimStart();
  const vars = p === DEFAULT ? "" : Object.entries(derive(p)).map(([k, v]) => `${k}: ${v};`).join(" ");
  const json = JSON.stringify(s).replace(/\*\//g, "* /");
  return `${START}${json} */\n${vars ? `:root:root { ${vars} }\n` : ""}${END}\n${rest.trimStart()}`;
}

/** Anteprima dal vivo senza salvare: variabili in linea su <html>, che vincono sui fogli di stile. */
export function previewPalette(p: Palette | null) {
  const s = document.documentElement.style;
  for (const k of Object.keys(derive(DEFAULT))) s.removeProperty(k);
  if (p) for (const [k, v] of Object.entries(derive(p))) s.setProperty(k, v);
}
