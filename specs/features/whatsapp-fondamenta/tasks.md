# Tasks: WhatsApp diretto — Fondamenta (fase 1 di 5)
<!-- spec: specs/features/whatsapp-fondamenta/spec.md -->
<!-- plan: specs/features/whatsapp-fondamenta/plan.md -->
<!-- created: 2026-12-13 -->

Le prove sul numero di prova e le modifiche live (app Meta, n8n, variabili su Vercel) sono di una persona: i task
`automation` le preparano e le annotano in `live-changes.md`, non le eseguono.

## Critical path
T01 → T03 → T04 → T05 → T06 → T07 → T09 → T12 → T13 → T17 → T18 → T21 → T28 → T31 → T33

## Stato al 2026-12-13
- Fatti (codice scritto, provato dove possibile senza produzione): T01, T03, T04, T06-T13, T15-T23, T25-T33.
- T05: migrazione provata su PGlite (32 controlli verdi), non applicata in produzione: azione A3 di una persona.
- T02, T14, T24: preparati e annotati in `live-changes.md` (A1, A2, A5, A6, A7), da eseguire da una persona.
- Fuori lista: correzioni della revisione del codice e vulnerabilità preesistente su `profiles.role` (azione A0),
  descritte in `live-changes.md`.
- Aggiornamento (sera del 2026-12-13, con autorizzazione dell'utente): applicate A0, A3 (T05), A2 (parte variabili di
  T02), A4 (T14) e il rilascio di A6. Restano A1 (numero di prova), A5 (campi dell'app Meta), le prove dal vivo di A6
  (T24) e A7. Dettagli in `live-changes.md`.

## Tasks

### Phase 0 — Prerequisiti

### T01 — Registro delle modifiche live e controllo su zenith-book
- Domain: automation
- Skills: integrations
- Depends on: —
- Parallel: yes
- Validation: `live-changes.md` esiste in questa cartella; contiene l'esito, letto sul codice di zenith-book, di cosa
  registra quando riceve campi non gestiti, e l'elenco delle azioni live in attesa con chi le fa.

### T02 — Prerequisiti di una persona: numero di prova e variabili
- Domain: automation
- Depends on: T01
- Parallel: yes
- Validation: in `live-changes.md` ci sono le istruzioni passo per passo (numero di prova, variabili d'ambiente nuove
  su Vercel) con lo stato "da fare".

### Phase 1 — Schema dei dati

### T03 — Tabelle e colonne nuove
- Domain: data
- Depends on: —
- Parallel: yes
- Validation: il file di migrazione crea le 9 tabelle del plan e le colonne su `whatsapp_cloud_connections`, con RLS
  attiva e nessuna policy, indici unici di deduplicazione.

### T04 — Funzioni Postgres e bucket dei media
- Domain: data
- Depends on: T03
- Parallel: no
- Validation: la stessa migrazione definisce presa in carico in ingresso, applicazione degli stati che avanza
  soltanto, contatore degli eventi ignorati, bucket privato `whatsapp-media`; eseguibili solo dal ruolo di servizio.

### T05 — Applicazione e verifica della migrazione
- Domain: data
- Depends on: T04
- Parallel: no
- Validation: migrazione applicata; con la chiave anonima la lettura delle tabelle nuove restituisce zero righe e la
  scrittura è rifiutata; la funzione di stato non fa tornare "letto" a "consegnato"; advisor senza novità impreviste.

### Phase 2 — Ricezione degli eventi

### T06 — Rotta webhook: verifica, firma, scomposizione, registrazione
- Domain: backend
- Skills: integrations, messaging
- Depends on: T05
- Parallel: no
- Validation: `GET` con token giusto restituisce la sfida, sbagliato 403; `POST` con firma errata 401 senza scritture;
  variabili mancanti 500; `POST` valido registra un elemento per messaggio e per stato prima di rispondere 200.

### T07 — Gestori di messaggi in arrivo e contatti
- Domain: backend
- Skills: messaging
- Depends on: T06
- Parallel: no
- Validation: un testo in arrivo simulato crea contatto e messaggio legati alla connessione; lo stesso evento due volte
  produce un solo messaggio; un tipo sconosciuto è archiviato come "non supportato".

### T08 — Gestore degli stati ed errori di Meta in italiano
- Domain: backend
- Skills: messaging, integrations
- Depends on: T06
- Parallel: yes
- Validation: stati simulati fuori ordine lasciano "letto"; "fallito" con 131026 salva codice e motivo in italiano;
  uno stato per un messaggio sconosciuto non produce errori.

### T09 — Elaborazione, ripresa e numeri sconosciuti
- Domain: backend
- Depends on: T07, T08
- Parallel: no
- Validation: un lotto con un elemento rotto elabora gli altri e lascia quello "fallito"; un numero sconosciuto aumenta
  il contatore giornaliero senza righe; gli elementi "in attesa" vengono ripresi da una chiamata della funzione di ripresa.

### T10 — Simulatore di eventi firmati
- Domain: testing
- Depends on: T06
- Parallel: yes
- Validation: `scripts/whatsapp-webhook-sim.mjs` invia a un indirizzo dato eventi firmati (testo, stato, eco, media,
  STOP, numero sconosciuto, firma errata) e stampa lo stato HTTP; usato per le prove di T06-T09.

### Phase 3 — Indirizzo dedicato, orologio, controllo periodico

### T11 — Iscrizione con indirizzo dedicato e rilettura
- Domain: backend
- Skills: integrations
- Depends on: T05
- Parallel: yes
- Validation: `onboarding.ts` iscrive con `override_callback_uri` solo se la variabile dell'indirizzo è presente, poi
  rilegge e imposta lo stato della ricezione; senza variabile la connessione resta "spenta" e niente chiamate in più.

### T12 — Orologio e battito
- Domain: backend
- Depends on: T09
- Parallel: no
- Validation: `tick` senza segreto 401; con segreto esegue i lavori in sequenza con tempo limitato e aggiorna
  `whatsapp_cloud_jobs`; `health` apre un solo avviso di piattaforma quando l'ultimo giro ha più di 30 minuti.

### T13 — Controllo periodico e avvisi
- Domain: backend
- Skills: integrations
- Depends on: T11, T12
- Parallel: no
- Validation: per una connessione con ricezione attiva il controllo salva salute, qualità e limite; indirizzo
  mancante viene rimesso; errore 190 porta la connessione a "error" con avviso; lo stesso avviso non si ripete.

### T14 — Attivazione della ricezione sulla connessione esistente
- Domain: backend
- Depends on: T13
- Parallel: no
- Validation: azione server "attiva ricezione" (solo admin) iscrive con indirizzo, rilegge e porta la connessione ad
  "attiva"; un utente non admin riceve 403.

### T15 — Orologio n8n e cron giornaliero: preparazione
- Domain: automation
- Skills: n8n
- Depends on: T12
- Parallel: yes
- Validation: in `live-changes.md` c'è il workflow dell'orologio pronto da importare (trigger ogni minuto, richiesta
  con intestazione) e la riga di `vercel.json` per il cron giornaliero del battito già nel repository.

### Phase 4 — Invio singolo

### T16 — Finestra, destinatario e controlli d'invio
- Domain: backend
- Skills: messaging
- Depends on: T08
- Parallel: yes
- Validation: funzioni pure per finestra (23 h 30 min), normalizzazione del destinatario, variabili vuote; ogni blocco
  restituisce un codice e un messaggio in italiano.

### T17 — Modulo di invio "prima segna, poi invia"
- Domain: backend
- Skills: messaging, integrations
- Depends on: T13, T16
- Parallel: no
- Validation: invio bloccato non chiama Meta; invio riuscito salva l'identificativo di Meta; errore di Meta salva
  "fallito" col motivo; timeout salva "incerto"; 190 porta la connessione a "error".

### T18 — Rotta di invio e invii fermi
- Domain: backend
- Depends on: T17
- Parallel: no
- Validation: `POST /api/whatsapp-business/messages` richiede sessione e possesso della connessione; la stessa chiave
  di idempotenza non produce due messaggi; il lavoro dell'orologio porta a "incerto" gli invii "in invio" da oltre 2 minuti.

### Phase 5 — Contatti, esclusioni, disiscrizione

### T19 — Disiscrizione da parola chiave ed esclusione da Meta
- Domain: backend
- Skills: messaging
- Depends on: T17, T09
- Parallel: no
- Validation: "STOP" esclude e manda una sola conferma anche se l'evento torna; "non fare stop" non esclude; uno stato
  fallito 131050 aggiunge l'esclusione "Meta"; il controllo d'invio blocca il marketing verso un escluso.

### T20 — Rotte contatti, esclusioni e impostazioni
- Domain: backend
- Depends on: T19
- Parallel: no
- Validation: elenco e modifica dei contatti; cancellazione dei dati di un contatto che lascia solo l'esclusione;
  aggiunta, rimozione con conferma e autore, importazione con conteggi; un altro utente riceve 404 sugli stessi id.

### Phase 6 — Coesistenza e media

### T21 — Messaggi dal telefono, modifiche, eliminazioni, identificativi utente
- Domain: backend
- Skills: messaging
- Depends on: T09
- Parallel: yes
- Validation: un eco simulato è archiviato come uscita "dal telefono" senza cambiare la finestra; modifica e revoca
  segnano il messaggio; un messaggio con solo identificativo utente crea un contatto rispondibile.

### T22 — Media: scarico, conservazione, apertura
- Domain: backend
- Skills: integrations
- Depends on: T09, T12
- Parallel: yes
- Validation: un media in arrivo crea una riga "in attesa"; lo scarico lo salva nel bucket o lo segna "troppo grande";
  la rotta del media restituisce un collegamento firmato solo al proprietario.

### T23 — Cronologia
- Domain: backend
- Skills: messaging
- Depends on: T21
- Parallel: no
- Validation: al collegamento con cronologia condivisa parte la richiesta; un blocco di cronologia simulato produce
  messaggi marcati "cronologia" senza conferme né avvisi; il rifiuto del titolare finisce in una nota sulla connessione.

### T24 — Iscrizione dei campi a livello di app: preparazione
- Domain: automation
- Depends on: T01
- Parallel: yes
- Validation: in `live-changes.md` ci sono i passi per iscrivere i campi, con la condizione emersa in T01.

### Phase 7 — Interfaccia del cliente

### T25 — Rotte di lettura per l'interfaccia
- Domain: backend
- Depends on: T20, T22
- Parallel: no
- Validation: `GET` stato esteso delle connessioni, registro dei messaggi paginato per connessione, avvisi con segno
  di lettura; nessuna risposta contiene il token.

### T26 — Stato per numero e registro attività
- Domain: frontend
- Depends on: T25
- Parallel: no
- Validation: la pagina WhatsApp Business mostra per numero ricezione, invio, qualità, limite, ultimo controllo; il
  registro elenca i messaggi con stato, apre i media e manda un messaggio di prova con l'esito in italiano.

### T27 — Contatti ed esclusioni
- Domain: frontend
- Depends on: T25
- Parallel: yes
- Validation: pagina con elenco contatti, modifica di nome e tag, cancellazione dei dati con conferma, lista di
  esclusione con aggiunta, rimozione con conferma del consenso e importazione da file con riepilogo.

### T28 — Avvisi nella navigazione
- Domain: frontend
- Depends on: T25
- Parallel: yes
- Validation: la voce WhatsApp mostra il numero di avvisi non letti; l'elenco degli avvisi si apre e li segna letti.

### Phase 8 — Vista admin, conservazione, chiusura

### T29 — Rotta admin e azioni
- Domain: backend
- Depends on: T14, T25
- Parallel: no
- Validation: rotta solo admin con tutte le connessioni, ultimo evento, ultimo controllo, errori 24 ore, elementi da
  rielaborare, eventi ignorati, battito; azioni "disattiva invii", "riattiva invii", "ricontrolla ora", "attiva
  ricezione", "rielabora"; un utente non admin riceve 403.

### T30 — Pagina admin WhatsApp
- Domain: frontend
- Depends on: T29
- Parallel: no
- Validation: pagina sotto `dashboard/admin` con la tabella delle connessioni, il battito e le azioni.

### T31 — Pulizia giornaliera
- Domain: backend
- Depends on: T22, T12
- Parallel: yes
- Validation: un messaggio con data forzata oltre il periodo viene eliminato col suo file; ingresso elaborato oltre
  7 giorni eliminato; media oltre il periodo eliminati dal bucket.

### T32 — Controllo dei tipi e lint
- Domain: testing
- Depends on: T30, T31
- Parallel: no
- Validation: `tsc --noEmit` senza errori nuovi nei file toccati; `next lint` pulito sui file toccati.

### T33 — Verifica dei criteri
- Domain: testing
- Depends on: T32
- Parallel: no
- Validation: tabella AC1-AC36 in `live-changes.md` con esito (verificato in locale, da provare sul numero di prova,
  scostamento) e la prova usata.
