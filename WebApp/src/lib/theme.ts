/** Tema: scuro predefinito; chiaro per chi lo sceglie; "sistema" segue il dispositivo. */
export type Theme = "dark" | "light" | "system";
const KEY = "platea.theme";

export function getTheme(): Theme {
  try { return (localStorage.getItem(KEY) as Theme) || "dark"; } catch { return "dark"; }
}

// ponytail: il fork è solo scuro; getTheme/setTheme restano per non toccare il resto di upstream.
export function applyTheme(_t: Theme = getTheme()) {
  document.documentElement.dataset.theme = "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#071325");
}

export function setTheme(t: Theme) {
  try { localStorage.setItem(KEY, t); } catch { /* ignora */ }
  applyTheme(t);
}
