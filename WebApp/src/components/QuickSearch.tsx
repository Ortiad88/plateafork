import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, ArrowRight } from "lucide-react";
import { api, imageUrl } from "../api/client";
import type { Item, Page } from "../api/types";
import { useT } from "../i18n";
import { useLibraries } from "./Layout";

const LIMIT = 8;

/** Ricerca della Home: mentre si scrive mostra i primi risultati sotto il campo; Invio apre la pagina completa. */
export function QuickSearch() {
  const t = useT();
  const nav = useNavigate();
  const listId = useId();
  const box = useRef<HTMLFormElement>(null);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const { data: libs } = useLibraries();

  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(h);
  }, [q]);
  useEffect(() => setActive(-1), [debounced]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const enabled = debounced.length >= 2;
  const { data, isFetching } = useQuery({
    queryKey: ["search", "quick", debounced],
    queryFn: () => api<Page<Item>>(`/api/v1/search?q=${encodeURIComponent(debounced)}&limit=${LIMIT}`),
    enabled,
    staleTime: 30_000,
  });
  const items = enabled ? data?.items ?? [] : [];
  const showAll = () => nav(q.trim() ? `/search?${new URLSearchParams({ q: q.trim() })}` : "/search");
  const openItem = (i: Item) => { setOpen(false); nav(`/item/${i.id}`); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (active >= 0 && items[active]) openItem(items[active]);
    else showAll();
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && items.length) { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % items.length); }
    else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
    else if (e.key === "Escape") { if (open) { e.preventDefault(); setOpen(false); } }
  };
  const meta = (i: Item) => [i.year, libs?.find((l) => l.id === i.library_id)?.name].filter(Boolean).join(" · ");
  const expanded = open && enabled;

  return (
    <form ref={box} className={`quick-search${expanded ? " is-open" : ""}`} role="search" onSubmit={submit}>
      <div className="quick-search__field">
        <button type="submit" aria-label={t("nav.search")}><Search /></button>
        <input
          type="search" name="q" value={q} autoComplete="off" placeholder={t("home.search")} aria-label={t("home.search")}
          role="combobox" aria-expanded={expanded} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        />
      </div>
      {expanded && (
        <div className="quick-search__panel">
          <ul id={listId} role="listbox" aria-label={t("home.search")}>
            {items.map((i, n) => (
              <li key={i.id} id={`${listId}-${n}`} role="option" aria-selected={n === active}
                className={n === active ? "is-active" : undefined}
                onPointerEnter={() => setActive(n)} onPointerDown={(e) => e.preventDefault()} onClick={() => openItem(i)}>
                <span className="quick-search__thumb" style={{ background: i.images.poster_color ?? undefined }}>
                  {(i.images.poster ?? i.images.still) && <img src={imageUrl(i.images.poster ?? i.images.still, 80)} alt="" loading="lazy" />}
                </span>
                <span className="quick-search__text"><b>{i.kind === "episode" && i.series_title ? `${i.series_title} · ${i.title}` : i.title}</b><small>{meta(i)}</small></span>
              </li>
            ))}
          </ul>
          {items.length === 0 && <div className="quick-search__empty">{isFetching || debounced !== q.trim() ? t("common.loading") : t("home.searchEmpty")}</div>}
          <button type="submit" className="quick-search__all" onPointerDown={(e) => e.preventDefault()}>
            {t("home.searchAll", { q: q.trim() })}<ArrowRight />
          </button>
        </div>
      )}
    </form>
  );
}
