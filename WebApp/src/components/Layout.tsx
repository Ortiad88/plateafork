import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Home, Search, LayoutDashboard, FolderOpen, Users, ListChecks, SearchCheck, Cpu, Settings, ScrollText, Server, Terminal, Info, LogOut, Library as LibraryIcon, ListVideo, Film, Tv, BookOpen, ArrowLeft, ArrowUp, ChevronDown, Network, Radio, Clapperboard, Combine } from "lucide-react";
import { Logo, useServerName } from "./Logo";
import { api, mediaUrl } from "../api/client";
import type { Library, Page } from "../api/types";
import { useSession } from "../session";
import { useT } from "../i18n";
import { AudioBar } from "../audio/AudioBar";
import { useLiveStatus } from "../pages/LiveTV";
import { InstallButton } from "./InstallButton";

export function useLibraries() {
  return useQuery({ queryKey: ["libraries"], queryFn: () => api<Page<Library>>("/api/v1/libraries").then((r) => r.items), staleTime: 60_000 });
}

/** Immagine del profilo, o le iniziali su un colore ricavato dal nome. */
export function Avatar({ name, url, size = 28 }: { name: string; url: string | null; size?: number }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  if (url) return <img className="avatar" src={mediaUrl(url)} alt="" style={style} />;
  return <span className="avatar avatar--initials" style={{ ...style, background: `hsl(${h} 45% 32%)` }} aria-hidden>{name.slice(0, 1).toUpperCase()}</span>;
}

/** Sezioni dell'amministrazione: menu laterale su desktop, barra scorrevole su telefono. */
const ADMIN_LINKS = [
  { to: "/admin", end: true, icon: LayoutDashboard, label: "admin.overview.title" },
  { to: "/admin/libraries", icon: FolderOpen, label: "admin.libraries.title" },
  { to: "/admin/users", icon: Users, label: "admin.users.title" },
  { to: "/admin/review", icon: SearchCheck, label: "admin.review.title" },
  { to: "/admin/series-merge", icon: Combine, label: "admin.seriesMerge.title" },
  { to: "/admin/jobs", icon: ListChecks, label: "admin.jobs.title" },
  { to: "/admin/transcode", icon: Cpu, label: "admin.transcode.title" },
  { to: "/admin/nodes", icon: Network, label: "admin.nodes.title" },
  { to: "/admin/livetv", icon: Radio, label: "admin.livetv.title" },
  { to: "/admin/streaming", icon: Clapperboard, label: "admin.streaming.title" },
  { to: "/admin/settings", icon: Settings, label: "admin.settings.title" },
  { to: "/admin/activity", icon: ScrollText, label: "admin.activity.title" },
  { to: "/admin/logs", icon: Terminal, label: "admin.logs.title" },
  { to: "/admin/system", icon: Server, label: "admin.system.title" },
] as const;

/** Su telefono il menu laterale non c'è: le sezioni admin stanno in una barra orizzontale. */
function AdminSubnav() {
  const t = useT();
  const { pathname } = useLocation();
  useEffect(() => {
    // La sezione attiva resta visibile anche se la barra è scorsa.
    document.querySelector(".admin-subnav a.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);
  return (
    <nav className="admin-subnav" aria-label={t("nav.admin")}>
      {ADMIN_LINKS.map(({ to, icon: Icon, label, ...rest }) => (
        <NavLink key={to} to={to} end={"end" in rest} className={({ isActive }) => (isActive ? "active" : undefined)}><Icon />{t(label)}</NavLink>
      ))}
    </nav>
  );
}

/** Icona di una libreria secondo il tipo di contenuto. */
const LIB_ICON = { movies: Film, shows: Tv, audiobooks: BookOpen } as const;

/** Pulsante "torna su": compare dopo un po' di scorrimento. */
function BackToTop() {
  const t = useT();
  const [show, setShow] = useState(false);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setShow(window.scrollY > window.innerHeight * 0.8));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, []);
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return (
    <button className={`back-to-top${show ? " is-visible" : ""}`} aria-label={t("nav.backToTop")} title={t("nav.backToTop")} tabIndex={show ? 0 : -1} aria-hidden={!show}
      onClick={() => window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })}>
      <ArrowUp />
    </button>
  );
}

export function Layout() {
  const t = useT();
  const { me, logout } = useSession();
  const nav = useNavigate();
  const { data: libs } = useLibraries();
  const { pathname } = useLocation();
  const inAdmin = pathname.startsWith("/admin");
  const isHome = pathname === "/";
  const { data: tv } = useLiveStatus();
  const serverName = useServerName();
  const [open, setOpen] = useState(false);
  // Con il mouse il menu si apre sfiorandolo (piccolo ritardo per non aprirlo passando) e si chiude uscendo.
  const hoverTimer = useRef<number | undefined>(undefined);
  const canHover = typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  const hoverIn = () => { if (canHover) hoverTimer.current = window.setTimeout(() => setOpen(true), 140); };
  const hoverOut = () => { window.clearTimeout(hoverTimer.current); if (canHover) setOpen(false); };
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  const burger = useRef<HTMLButtonElement>(null);
  // Se le voci non stanno tutte, in fondo compare un invito a scorrere ("ce n'è altre sotto").
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 6);
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", update); ro.disconnect(); };
  }, [libs, inAdmin, open]);
  // Il menu aperto si chiude cambiando pagina e con Esc (il focus torna al pulsante).
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); burger.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const link = ({ isActive }: { isActive: boolean }) => `rail__item${isActive ? " active" : ""}`;
  // Da chiuso il nome resta nel tooltip; da aperto è scritto accanto all'icona.
  const tip = (label: string) => (open ? {} : { title: label });
  const label = (text: string) => <span className="rail__label">{text}</span>;
  return (
    <div className={`app${isHome ? " app--home" : ""}${inAdmin ? " app--admin" : ""}${open ? " app--menu" : ""}`}>
      <div className="rail-veil" aria-hidden onClick={() => setOpen(false)} />
      <aside id="main-menu" className={`rail${open ? " is-open" : ""}`} onMouseEnter={hoverIn} onMouseLeave={hoverOut}>
        <div className="rail__head">
          <button ref={burger} className="rail__burger" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="main-menu" aria-label={t(open ? "nav.closeMenu" : "nav.openMenu")} title={t(open ? "nav.closeMenu" : "nav.openMenu")}>
            <span aria-hidden />
          </button>
          <Link to="/" className="rail__brand" tabIndex={open ? 0 : -1}>{serverName}</Link>
        </div>
        <div className={`rail__scrollbox${more ? " has-more" : ""}`}>
        <div ref={scroller} className="rail__scroll">
          {inAdmin ? (
            <nav className="rail__nav" aria-label={t("nav.admin")}>
              <Link to="/" className="rail__item" {...tip(t("nav.backHome"))}><ArrowLeft />{label(t("nav.backHome"))}</Link>
              {me?.is_admin && ADMIN_LINKS.map(({ to, icon: Icon, label: key, ...rest }) => (
                <NavLink key={to} to={to} end={"end" in rest} className={link} {...tip(t(key))}><Icon />{label(t(key))}</NavLink>
              ))}
              {me?.is_admin && <NavLink to="/about" className={link} {...tip(t("nav.about"))}><Info />{label(t("nav.about"))}</NavLink>}
            </nav>
          ) : <>
            <nav className="rail__nav" aria-label={t("nav.main")}>
              <NavLink to="/search" className={link} {...tip(t("nav.search"))}><Search />{label(t("nav.search"))}</NavLink>
              {tv?.enabled && <NavLink to="/tv" className={link} {...tip(t("nav.tv"))}><Radio />{label(t("nav.tv"))}</NavLink>}
              <NavLink to="/streaming" className={link} {...tip(t("nav.streaming"))}><Clapperboard />{label(t("nav.streaming"))}</NavLink>
              <NavLink to="/playlists" className={link} {...tip(t("nav.playlists"))}><ListVideo />{label(t("nav.playlists"))}</NavLink>
            </nav>
            {!!libs?.length && (
              <nav className="rail__nav rail__libs" aria-label={t("nav.libraries")}>
                <span className="rail__heading" aria-hidden>{t("nav.libraries")}</span>
                {libs.map((l) => {
                  const Icon = LIB_ICON[l.kind] ?? LibraryIcon;
                  return <NavLink key={l.id} to={`/library/${l.id}`} className={link} {...tip(l.name)}><Icon />{label(l.name)}</NavLink>;
                })}
              </nav>
            )}
          </>}
        </div>
        {more && (
          <button type="button" className="rail__more" aria-label={t("nav.moreBelow")} title={t("nav.moreBelow")}
            onClick={() => scroller.current?.scrollBy({ top: scroller.current.clientHeight * 0.7, behavior: "smooth" })}>
            <ChevronDown />
          </button>
        )}
        </div>
        <div className="rail__foot">
          {me?.is_admin && !inAdmin && <NavLink to="/admin" className={link} {...tip(t("nav.admin"))}><Settings />{label(t("nav.admin"))}</NavLink>}
          <button className="rail__item rail__extra" tabIndex={open ? 0 : -1} onClick={async () => { await logout(); nav("/login"); }}>
            <LogOut />{label(t("nav.logout"))}
          </button>
          <NavLink to="/account" className={({ isActive }) => `rail__me${isActive ? " active" : ""}`} {...tip(me?.username ?? "")}>
            <Avatar name={me?.username ?? ""} url={me?.avatar ?? null} size={40} />
            <span className="rail__label"><b>{me?.username}</b><small>{t(me?.is_admin ? "account.roleAdmin" : "account.roleUser")}</small></span>
          </NavLink>
        </div>
      </aside>
      <div className="app__content">
        <header className="topbar">
          <Logo />
          <div className="topbar__actions">
            <InstallButton />
            {me?.is_admin && <NavLink to="/admin" className="icon-btn" aria-label={t("nav.admin")}><Settings /></NavLink>}
            <NavLink to="/account" className="icon-btn" aria-label={t("nav.account")}><Avatar name={me?.username ?? ""} url={me?.avatar ?? null} size={30} /></NavLink>
          </div>
        </header>
        {me?.is_admin && inAdmin && <AdminSubnav />}
        <main className="main">
          <Outlet />
        </main>
        <BackToTop />
        <AudioBar />
        <nav className="tabbar" aria-label={t("nav.main")}>
          <NavLink to="/" end><Home />{t("nav.home")}</NavLink>
          <NavLink to="/search"><Search />{t("nav.search")}</NavLink>
          <NavLink to="/libraries"><LibraryIcon />{t("nav.libraries")}</NavLink>
          <NavLink to="/streaming"><Clapperboard />{t("nav.streaming")}</NavLink>
          <NavLink to="/playlists"><ListVideo />{t("nav.playlists")}</NavLink>
        </nav>
      </div>
    </div>
  );
}
