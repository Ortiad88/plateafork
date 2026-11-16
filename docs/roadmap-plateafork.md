# Roadmap di PlateaFork

Proposta del 16 novembre 2026. La prima consegna è una nuova home web, provata con librerie, locandine e stato di visione di Platea. La direzione proposta è il render scuro con menu laterale e pannelli traslucidi. La scelta dello stile va confermata sull’anteprima.

## Punto di partenza

- Il fork parte da Platea 0.1.2. La correzione per Findroid è su `main` nel commit `38dca94`. L’accesso con Quick Connect è stato verificato sul telefono tramite Cloudflare. Restano da provare navigazione e riproduzione da Findroid.
- Il server di prova usa i mount rclone di Jellyfin in sola lettura. Platea ha già profili di scansione per le librerie remote, metadati TMDB, code di lavoro e una schermata per le associazioni dubbie. [Funzioni di Platea 0.1.2](https://github.com/enrico1203/Platea/tree/v0.1.2)
- Un video campione in MP4 è stato servito in Direct Play sul server di prova. Restano da verificare codec e tracce delle librerie reali, in particolare il 4K HDR.

## 1. Home web e navigazione

- Rifare la home con menu laterale richiudibile su desktop, navigazione compatta su telefono e accesso diretto alle librerie. Usare il logo originale, un fondo scuro e la trasparenza dove il contrasto rimane leggibile.
- Dare più spazio al titolo in evidenza e alla riga **Continua a guardare**. Mantenere l’avanzamento visibile e i nomi delle librerie nelle sezioni dei nuovi arrivi. Usare la ricerca già disponibile.
- Provare subito la home a due larghezze, con copertine presenti e mancanti, librerie appena create e titoli lunghi. La prima anteprima deve permettere di aprire una libreria, cercare un titolo e riprendere la visione.

## 2. Catalogo, schede e player web

- Rendere più leggibile il catalogo con filtri e ordinamento vicini alle locandine. Riutilizzare quelli già disponibili per genere, decennio, risoluzione, HDR e stato di visione.
- Ridisegnare le schede di film e serie. Mettere in evidenza **Riproduci** o **Riprendi**, poi stagione, episodio e informazioni utili sulla versione del file.
- Riorganizzare i controlli del player per telefono e desktop. Dare accesso a qualità, audio e sottotitoli dalla schermata di riproduzione. Mostrare il metodo scelto da Platea quando serve capire perché il server sta convertendo il file.
- Verificare la ripresa da un punto già visto e il passaggio all’episodio successivo con le preferenze esistenti.

## 3. Findroid e riproduzione reale

- Provare Findroid in rete locale e tramite Cloudflare. Verificare accesso, apertura delle librerie, avvio del video, salto a metà film e ripresa della visione dopo aver chiuso l’app.
- Preparare campioni rappresentativi per MP4 H.264/AAC, MKV HEVC 4K HDR, una traccia multicanale e sottotitoli. Per ciascuno annotare il metodo usato da Platea, il tempo di avvio e gli eventuali errori dopo il salto.
- Aggiungere un test di compatibilità delle risposte di login e librerie con l’SDK usato da Findroid. Prima delle build del server verificare che le migrazioni SQL conservino i fine riga originali e provare l’avvio su una copia del database.
- Valutare Intel Quick Sync sul container di prova se i test mostrano che serve transcodificare. Misurare il carico prima di decidere come configurarlo.

La verifica di accesso, librerie e avvio di un video va fatta già sulla prima anteprima della home.

## 4. Librerie rclone e amministrazione

- Partire da **Film Animati 4K** e **Cartoon** per misurare separatamente il tempo di scansione, le analisi dei file e l’associazione TMDB. Estendere la prova alle librerie Film e Serie TV dopo aver verificato il carico sui mount.
- Rendere visibile a colpo d’occhio a che punto è ogni libreria. Mostrare l’ultima scansione, le analisi in coda, le associazioni da verificare e gli errori di accesso al mount.
- Provare una scansione mirata dopo un import da Radarr o Sonarr con la chiave API `scan`. Usare un percorso di prova e verificare che l’aggiornamento riguardi quella cartella. [Scansione per percorso](https://github.com/enrico1203/Platea#cloud-storage-with-rclone)
- Semplificare la vista **Da verificare** con filtro per libreria e confronto tra nome della cartella, anno, ID IMDb o TVDB e candidati TMDB.

## Aggiornare il fork

Recuperare le novità da `upstream` e integrarle su un ramo di prova. Prima del merge su `main` verificare il login di Findroid, l’apertura delle librerie e il funzionamento della web UI con il server del fork. Provare ogni nuova immagine server su una copia del database.

## Idee da valutare dopo la prova

- Importazione dello stato di visione da Jellyfin, se decidiamo di usare Platea come server principale.
- Salto di sigle e titoli di coda, partendo dalle serie per cui abbiamo dati affidabili.
