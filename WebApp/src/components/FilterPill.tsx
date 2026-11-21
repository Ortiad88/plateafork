import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";

export interface PillOption { value: string; label: string }

/**
 * Filtro in vetro: pulsante con nome e valore attuale che apre un menu di scelte.
 * Attivo (bordo blu) quando il valore non è il primo, cioè quello predefinito. Esc o clic fuori chiudono.
 */
export function FilterPill({ label, value, options, onChange }: { label: string; value: string; options: PillOption[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); btn.current?.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const opts = [...(box.current?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? [])];
      const i = opts.indexOf(document.activeElement as HTMLButtonElement);
      opts[(i + (e.key === "ArrowDown" ? 1 : opts.length - 1)) % opts.length]?.focus();
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    box.current?.querySelector<HTMLButtonElement>("[aria-selected=true]")?.focus();
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={box} className={`filter-pill${open ? " is-open" : ""}${value !== options[0]?.value ? " is-active" : ""}`}>
      <button ref={btn} type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <small>{label}</small>{current?.label}<ChevronDown aria-hidden />
      </button>
      {open && (
        <div id={id} className="filter-pill__menu" role="listbox" aria-label={label}>
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} onClick={() => { onChange(o.value); setOpen(false); btn.current?.focus(); }}>
              {o.label}{o.value === value && <Check aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
