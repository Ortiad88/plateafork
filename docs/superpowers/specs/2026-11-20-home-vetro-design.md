# Home "Vetro" e barra laterale — progetto

Data: 20 novembre 2026. Riferimento visivo approvato: bozza **D** (`claude privato/bozze-grafica/d-scelta.html`,
fuori dal repository).

## Perché

La Home è la prima cosa che vedono amici e familiari quando entrano in Platea: deve fare effetto come un servizio di
streaming commerciale (Netflix, Prime Video, Apple TV), con un linguaggio moderno in vetro smerigliato
(glassmorphism), mantenendo i colori del fork: blu notte, azione blu → indaco → viola, avanzamento ciano → viola.

## Obiettivi

- Home con **hero a tutto schermo**: sfondo del titolo in evidenza a piena larghezza che sfuma nel fondo pagina, logo
  del titolo (o titolo testuale), metadati, trama, "Guarda ora"/"Riprendi" e "La mia lista".
- **Carosello 3D** a destra dell'hero: locandina centrale grande e illuminata, due per lato in prospettiva, alone del
  colore della locandina centrale. Ruota da solo; clic su una laterale la porta al centro; hero e carosello cambiano
  insieme.
- **Barra laterale in vetro** sempre compressa a icone, staccata dai bordi e arrotondata, indicatore sfumato sulla voce
  attiva. Pulsante hamburger (sfumatura d'azione) che la apre **sopra** il contenuto con le voci scritte; il resto della
  pagina si scurisce e sfoca. Si chiude con la X, clic fuori, Esc o cambiando pagina.
- Righe della Home ridisegnate: "Continua a guardare" in schede di vetro con barra sfumata; locandine con bordo
  luminoso al passaggio; riga **"Novità più votate"** con numeri giganti in stile Top 10.
- Barra in alto sulla Home in vetro: schede delle librerie e ricerca.
- Cura dei dettagli: transizioni morbide, caricamento senza salti, tastiera e lettori di schermo, movimento ridotto.

## Non obiettivi (in questa fase)

- Ridisegno di scheda titolo, catalogo, player, amministrazione: ereditano i nuovi token di vetro e la nuova barra,
  ma il loro layout non cambia. Saranno fasi successive.
- Modifiche al server o alle API. Tutto si fa con i dati esistenti.
- Nessun tema chiaro: decisione dell'utente. L'app è solo scura; la scelta del tema in Account viene tolta e un tema
  chiaro salvato in precedenza viene ignorato.

## Anti-obiettivi

- Niente scatti: immagini che compaiono di colpo, testo che salta, carosello che rimbalza al caricamento.
- Niente perdita di funzioni esistenti: ordine delle sezioni configurato dall'utente (`home_sections`), audiolibri in
  ascolto, Live TV in onda, librerie, playlist, amministrazione, account, info, uscita, "torna su", barra audio.
- Niente lentezza percepibile: sfocature limitate a pochi elementi grandi, immagini già ridimensionate dal server.

## Vincoli

- WebApp React + TypeScript + Vite esistente; icone `lucide-react`; testi in `i18n/it.ts` ed `en.ts`.
- I dati della Home vengono da `/api/v1/home` (`resume`, `listening`, `next_up`, `recent` per libreria). Il logo e i
  dettagli tecnici di un titolo richiedono `/api/v1/items/{id}`, come fa già l'hero attuale.
- Il fork deve restare facile da riallineare con upstream: modifiche concentrate in `cinema.css`, nei componenti della
  Home, in `Hero.tsx` e in `Layout.tsx`; nessun cambiamento ai file di upstream non necessario.
- Telefono (≤ 900px): oggi niente barra laterale, barra in alto e barra a schede in basso. Va mantenuto.

## Approcci considerati

1. **Solo CSS sul markup esistente** — minimo diff, ma l'hero attuale è una scheda, non a tutto schermo, e il carosello
   non esiste: non si ottiene la bozza D.
2. **Nuovi componenti Home + CSS del fork (scelto)** — riscrivere `Hero` come hero con carosello, aggiungere la riga
   Top e la barra della Home; la barra laterale si rifà in `Layout.tsx` mantenendo tutte le voci. Diff contenuto nei
   file già personalizzati dal fork.
3. **Libreria di carosello esterna** (Swiper ecc.) — aggiunge una dipendenza per un effetto che si ottiene con CSS
   transform e poche righe di stato; scartato.

## Decisioni di dettaglio

### Titoli in evidenza
- Fino a 7 titoli: prima ciò che si sta guardando (con sfondo), poi film e serie aggiunti di recente con sfondo e
  locandina, senza doppioni. Ordine stabile per tutta la giornata (come oggi).
- Con meno di 3 titoli il carosello non compare: resta l'hero.
- Etichetta sopra il logo: "Riprendi · S1 · E2 · mancano 20 min" per ciò che si sta guardando, altrimenti
  "Aggiunto il …" (testi già presenti).
- Badge tecnici (4K, HDR, Dolby Vision, 5.1) solo se ricavabili dai file del dettaglio; mai inventati.
- "La mia lista" usa il preferito esistente (`POST/DELETE /api/v1/items/{id}/favorite`) e mostra lo stato.

### Rotazione e accessibilità
- Cambio ogni 7 secondi; si ferma con mouse sopra l'hero, con il focus dentro, con la scheda del browser nascosta e
  con `prefers-reduced-motion` (in quel caso niente rotazione automatica e transizioni ridotte a dissolvenze).
- Frecce sinistra/destra sul carosello, pallini cliccabili, `aria-roledescription="carosello"`, annuncio del titolo
  attivo con `aria-live="polite"` solo per cambi manuali.
- Lo sfondo successivo si precarica prima del cambio; dissolvenza incrociata tra i due sfondi.

### Barra laterale
- Compressa: larghezza ~84px, in vetro, distanza 16px dai bordi. Voci: Home, Cerca, Live TV (se attiva), Playlist,
  Librerie (ogni libreria con la sua icona per tipo: film, serie, audiolibri), in fondo Amministrazione (admin),
  profilo (avatar) che porta all'account.
- Aperta: ~264px sopra il contenuto con nomi, nome del server, e in fondo Info e Esci. Nell'amministrazione mostra le
  sezioni admin e "Torna alla home" come oggi.
- Sostituisce il pulsante "comprimi" attuale e la sua preferenza salvata.
- Telefono: la barra laterale resta nascosta; la barra in alto e quella a schede in basso diventano in vetro.

### Righe
- Le righe esistenti mantengono contenuto e ordine; cambia l'aspetto: titoli di sezione più grandi, "Vedi tutto" a
  destra, schede "Continua a guardare" in vetro con barra sfumata, locandine con angoli 18px, ombra e bordo luminoso
  al passaggio.
- "Novità più votate": i 10 titoli con voto della comunità più alto tra quelli aggiunti di recente, con numeri giganti
  a contorno sfumato. Compare solo se ci sono almeno 5 titoli con voto.

### Stile
- Token del vetro in `cinema.css`: superficie, bordo chiaro, riflesso interno, sfocatura 24–28px con saturazione.
- Fondo `#071325`; azione, selezione e avanzamento restano quelli del fork.
- Font Geist già incluso.

## Lasciato a chi implementa

- Misure fini (dimensioni del carosello a varie larghezze, interlinee) partendo dalla bozza D e verificando a 1280,
  1440 e 1920px e su telefono.
- Struttura interna dei componenti, purché i file toccati restino quelli indicati.
- Verifica finale: build TypeScript, controllo nel browser con dati reali, rilascio sul Proxmox solo dopo l'ok.
