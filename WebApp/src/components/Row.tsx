import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../i18n";

/**
 * Riga orizzontale di locandine senza barra di scorrimento: frecce in vetro ai lati (solo dove c'è altro da vedere)
 * che scorrono di quasi una schermata. Su touch si scorre con il dito.
 */
export function Row({ className = "", children }: { className?: string; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ prev: false, next: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdges({ prev: el.scrollLeft > 4, next: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", update); ro.disconnect(); };
  }, [children]);
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: reduce ? "auto" : "smooth" });
  };
  return (
    <div className="row-scroll">
      <div ref={ref} className={`poster-row ${className}`}>{children}</div>
      {edges.prev && <button type="button" className="row-scroll__arrow row-scroll__arrow--prev" aria-label={t("common.previous")} onClick={() => move(-1)}><ChevronLeft /></button>}
      {edges.next && <button type="button" className="row-scroll__arrow row-scroll__arrow--next" aria-label={t("common.next")} onClick={() => move(1)}><ChevronRight /></button>}
    </div>
  );
}
