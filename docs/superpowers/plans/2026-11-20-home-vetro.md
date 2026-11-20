# Home "Vetro" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Portare in Platea la Home della bozza D (hero a tutto schermo con carosello 3D, barra laterale in vetro con
hamburger, righe ridisegnate) e rendere l'app solo scura.

**Architecture:** Logica pura (scelta dei titoli in evidenza, posizione delle schede nel carosello, novità più votate)
in un modulo senza React con un controllo eseguibile da Node. Componenti React per hero/carosello, riga Top e barra
laterale. Tutto lo stile nuovo in `cinema.css`, il foglio del fork.

**Tech Stack:** React 19, TypeScript, Vite, react-query, lucide-react, CSS.

**Spec:** `docs/superpowers/specs/2026-11-20-home-vetro-design.md`

## Global Constraints

- Colori: fondo `#071325`; azione `linear-gradient(115deg, #005bb7 0%, #3b43b7 53%, #7029b4 100%)`; selezione
  `linear-gradient(105deg, #0d3d76, #3e277c)`; avanzamento `linear-gradient(90deg, #0ed4ee, #3f81f2 53%, #a453dc)`.
- Vetro: sfocatura 24–28px con saturazione, bordo `rgba(255,255,255,.14–.18)`, riflesso interno in alto.
- Rotazione carosello: 7 s; massimo 7 titoli; carosello solo con almeno 3 titoli.
- "Novità più votate": 10 titoli, compare con almeno 5 titoli con voto.
- Solo tema scuro. Nessuna nuova dipendenza. Nessuna modifica al server.
- Testi nuovi in `i18n/it.ts` e `i18n/en.ts`. Campi di testo ≥ 16px su touch (regola di `CLAUDE.md`).
- Telefono (≤ 900px): niente barra laterale né carosello; barra in alto e a schede in vetro.

## Review Focus

- Libreria con pochi titoli o senza sfondi: niente carosello, hero singolo o nessun hero, nessun errore (Task 1 check).
- Movimento ridotto attivo: nessuna rotazione automatica (Task 2, verifica nel browser).
- Navigazione da tastiera: hamburger, voci del menu, Esc che chiude e riporta il focus al pulsante (Task 4).
- Cambio pagina col menu aperto: si chiude (Task 4).
- Utente non admin: nessuna voce Amministrazione nel menu (Task 4).

---

### Task 1: Logica dei titoli in evidenza

**Files:**
- Create: `WebApp/src/lib/featured.ts`
- Create: `WebApp/src/lib/featured.check.ts`
- Modify: `WebApp/src/components/Hero.tsx` (rimuovere `pickFeatured`, ora in `lib/featured.ts`)

**Interfaces:**
- Produces:
  - `pickFeaturedList(resume: Item[], recent: Item[], day: number, max = 7): { item: Item; resume: boolean }[]`
    — prima i `resume` con backdrop; poi `recent` film/serie con backdrop **e** poster, ruotati di `day % n` così da
    restare stabili nel giorno; senza doppioni (per id, e per serie: un episodio in resume esclude la sua serie).
  - `slotOf(index: number, active: number, count: number): -2 | -1 | 0 | 1 | 2 | null` — distanza circolare,
    `null` oltre ±2.
  - `topRated(items: Item[], limit = 10): Item[]` — film/serie con `community_rating`, ordine decrescente,
    senza doppioni.

- [ ] **Step 1: Scrivere `featured.check.ts`** con `assert` di Node su dati minimi:
  `pickFeaturedList([], [], 0)` → `[]`; resume con backdrop viene primo con `resume: true`; titolo senza poster escluso
  dai recenti; nessun id ripetuto; `max` rispettato; stesso `day` → stesso ordine.
  `slotOf(0,0,7)===0`, `slotOf(6,0,7)===-1`, `slotOf(2,0,7)===2`, `slotOf(3,0,7)===null`, `slotOf(1,0,2)===1`.
  `topRated` scarta voti null e ordina 9.0 > 8.1 > 7.2.
- [ ] **Step 2:** `node WebApp/src/lib/featured.check.ts` → fallisce (modulo assente).
- [ ] **Step 3:** implementare `featured.ts`; `Hero.tsx`/`Home.tsx` importano da lì.
- [ ] **Step 4:** `node WebApp/src/lib/featured.check.ts` → stampa `featured ok`; `npm run typecheck` pulito.
- [ ] **Step 5:** commit `Home: logica dei titoli in evidenza`.

### Task 2: Hero a tutto schermo con carosello 3D

**Files:**
- Modify: `WebApp/src/components/Hero.tsx`, `WebApp/src/pages/Home.tsx`, `WebApp/src/styles/cinema.css`,
  `WebApp/src/i18n/it.ts`, `WebApp/src/i18n/en.ts`

**Interfaces:**
- Consumes: `pickFeaturedList`, `slotOf` (Task 1).
- Produces: `<HeroStage items={{ item: Item; resume: boolean }[]} />` (sostituisce `Hero`).

- [ ] **Step 1:** `HeroStage`: stato `active`; due livelli di sfondo per la dissolvenza incrociata (precarica del
  successivo con `new Image()`); corpo con etichetta (testi `hero.*` esistenti), logo dal dettaglio o titolo, meta
  (anno, durata film, classificazione, ★ voto, 3 generi), badge tecnici dai `files` del dettaglio (4K se altezza ≥
  2000, HDR/Dolby Vision da `hdr`, 5.1/7.1 da `channels`), trama (3 righe), "Guarda ora"/"Riprendi", "La mia lista"
  (toggle `favorite` con stato), "Dettagli".
- [ ] **Step 2:** carosello: una scheda per titolo con classe da `slotOf`; clic porta al centro; frecce ←/→ con focus
  sul carosello; pallini cliccabili; alone dalla locandina centrale; `aria-roledescription` e `aria-live` per i
  cambi manuali.
- [ ] **Step 3:** rotazione 7 s; pausa con hover/focus dentro l'hero, `document.hidden`, `prefers-reduced-motion`.
- [ ] **Step 4:** stile in `cinema.css` (hero alto ~88vh desktop, sfumature verso `#071325`, misure del carosello
  dalla bozza D a 1280/1440/1920); sotto 900px carosello nascosto, hero a tutta larghezza con pallini.
- [ ] **Step 5:** `npm run build` pulito; verifica nel browser con dati reali (rotazione, clic, tastiera, nessun salto
  al caricamento). Commit `Home: hero a tutto schermo con carosello`.

### Task 3: Barra della Home e righe ridisegnate

**Files:**
- Modify: `WebApp/src/pages/Home.tsx`, `WebApp/src/components/PosterCard.tsx` (solo classi), `WebApp/src/styles/cinema.css`,
  i18n.

**Interfaces:**
- Consumes: `topRated` (Task 1), `useLibraries` (`Layout.tsx`).

- [ ] **Step 1:** barra in vetro sopra l'hero: schede "Per te" + librerie (link a `/library/:id`), ricerca esistente.
- [ ] **Step 2:** sezione `top` "Novità più votate" (numeri giganti a contorno sfumato) inserita dopo `resume`,
  visibile con ≥ 5 titoli; resto dell'ordine `home_sections` invariato.
- [ ] **Step 3:** stile righe: schede "Continua a guardare" in vetro con barra sfumata, locandine raggio 18px, ombra,
  bordo luminoso e sollevamento al passaggio, titoli di sezione 20px con "Vedi tutto".
- [ ] **Step 4:** build + verifica nel browser (desktop e 390px). Commit `Home: barra e righe in vetro`.

### Task 4: Barra laterale in vetro con hamburger

**Files:**
- Modify: `WebApp/src/components/Layout.tsx`, `WebApp/src/styles/cinema.css`, i18n.

- [ ] **Step 1:** rimuovere `useCollapsed` e il pulsante comprimi; stato `open` locale. Struttura: hamburger (X da
  aperto), nome server (visibile da aperto), voci con icona + `nav__label`, librerie con icona per tipo (`Film`,
  `Tv`, `BookOpen`), piede con Amministrazione (solo admin), avatar/account, e da aperto Info ed Esci. In admin:
  "Torna alla home" + sezioni admin.
- [ ] **Step 2:** apertura sopra il contenuto con velo sfocato; chiusura con X, clic sul velo, Esc (focus torna
  all'hamburger) e cambio di `pathname`. `aria-expanded`, `aria-controls`, `title` sulle icone da chiuso.
- [ ] **Step 3:** `.app__content` con margine fisso per la barra compressa (84px + 2×16px); topbar e tabbar del
  telefono in vetro.
- [ ] **Step 4:** build + verifica: utente admin/non admin, tastiera, cambio pagina, pagina admin, telefono.
  Commit `Barra laterale in vetro con menu hamburger`.

### Task 5: Solo tema scuro e rifinitura

**Files:**
- Modify: `WebApp/src/lib/theme.ts`, `WebApp/src/pages/Account.tsx`, `WebApp/src/styles/cinema.css`.

- [ ] **Step 1:** `applyTheme()` imposta sempre `dark`; togliere il selettore del tema da Account (le altre
  preferenze restano). Le chiavi i18n inutilizzate restano (upstream).
- [ ] **Step 2:** giro completo nel browser: Home, scheda titolo, catalogo, player, admin, account, a 1440px e 390px;
  console senza errori; nessuno scorrimento orizzontale.
- [ ] **Step 3:** `npm run build`; commit `Solo tema scuro`; aggiornare `PROGRESS.md` (sezione fork) e push.
- [ ] **Step 4:** deploy sul Proxmox con gli script di release (solo web cambia, server invariato) dopo l'ok
  dell'utente sulla verifica.
