# Plan: WhatsApp diretto — Fondamenta (fase 1 di 5)
<!-- spec: specs/features/whatsapp-fondamenta/spec.md -->
<!-- created: 2026-12-13 -->

## Architecture notes

Tutto resta nel monolite Next.js su Vercel con Supabase, come il resto del progetto. Nessun nuovo servizio.

- **Ricezione.** Una rotta `api/whatsapp-business/webhook` (runtime Node). `GET` risponde alla verifica di Meta. `POST`
  verifica la firma sul corpo grezzo con `META_APP_SECRET`, scompone l'evento in elementi (un messaggio, uno stato, un
  messaggio dal telefono, un blocco di cronologia), li registra in una tabella di ingresso con una chiave di
  deduplicazione e solo allora risponde 200. L'elaborazione parte subito dopo la risposta con `after()` (già usato in
  `api/billing/sync-retell`); ciò che resta non elaborato viene ripreso dall'orologio. Così Meta non ritenta per errori
  nostri (AC10) e un elemento fallito non blocca gli altri (AC9).
- **Instradamento.** Ogni elemento si lega alla connessione tramite l'identificativo del numero. Numero sconosciuto:
  nessuna riga, solo un contatore giornaliero (AC8).
- **Idempotenza.** Tre livelli: chiave unica in ingresso, identificativo Meta unico sul messaggio, aggiornamento di
  stato fatto da una funzione Postgres che non torna mai indietro (AC5, AC6). Gli effetti collaterali (conferma di
  disiscrizione, avvisi) partono solo quando la riga del messaggio è stata creata in quella esecuzione.
- **Invio singolo.** Un solo modulo `send` attraversato da ogni invio, anche dalle fasi successive. Ordine: possesso e
  stato della connessione, invii disattivati, destinatario valido e diverso dal numero collegato, esclusioni, finestra
  (solo testo libero), variabili. Poi "prima segna, poi invia": riga del messaggio in stato "in invio" con un
  riferimento interno, chiamata a Meta con quel riferimento, aggiornamento con l'esito. Risposta di errore di Meta =
  fallito. Nessuna risposta = esito incerto, mai ritentato; lo stato che torna da Meta col riferimento lo risolve (AC23).
- **Orologio.** Una rotta `api/whatsapp-business/tick` chiamata ogni minuto, protetta da `CRON_SECRET` in
  `Authorization: Bearer`. Lavori a tempo limitato, in sequenza: battito, ripresa degli elementi in ingresso, media in
  attesa, invii fermi "in invio" da più di 2 minuti (diventano incerti), controllo periodico delle connessioni in
  scadenza, pulizia giornaliera. Chi chiama: un workflow n8n con solo un trigger a tempo e una richiesta HTTP, come
  per `sync-retell`. Il piano Vercel non è leggibile dal connettore e Vercel Cron al minuto richiede il piano Pro; la
  rotta accetta la stessa intestazione che usa Vercel Cron, quindi il passaggio è una riga in `vercel.json`.
- **Battito.** `api/whatsapp-business/health` confronta l'ora dell'ultimo giro con adesso e, oltre 30 minuti, apre un
  avviso di piattaforma (una volta sola). La chiamano tre soggetti indipendenti dall'orologio: l'elaborazione dei
  webhook, un Vercel Cron giornaliero (consentito anche sul piano gratuito) e l'apertura della vista admin (AC16).
- **Controllo periodico.** Per ogni connessione, ogni 15 minuti, tre letture su Meta: numero (stato, qualità, salute,
  limite di messaggistica, coesistenza), account (salute, revisione), app iscritte (indirizzo dedicato presente).
  Dodici richieste l'ora per account, contro un limite di 200. Indirizzo mancante: viene rimesso. Token rifiutato:
  connessione "da ricollegare". Ogni cambiamento che blocca l'invio apre un avviso.
- **Indirizzo dedicato.** `onboarding.ts` oggi iscrive l'app senza indirizzo. L'iscrizione passerà l'indirizzo e il
  token di verifica, poi rileggerà. L'indirizzo viene da una variabile d'ambiente esplicita: senza, niente
  registrazione (sviluppo locale e anteprime non si registrano mai). La connessione esistente parte "spenta" e si
  accende con un'azione dell'amministratore, così il rilascio non tocca il numero del cliente reale finché non lo si
  decide.
- **Media.** Bucket privato di Supabase Storage (componente nuovo per il progetto, parte della piattaforma già in uso).
  Scarico subito dopo l'arrivo, con ritentativi dall'orologio entro i 7 giorni di Meta. Lettura solo tramite una rotta
  che controlla il proprietario e restituisce un collegamento firmato di breve durata.
- **Lettura dal browser.** Solo tramite rotte server che filtrano per utente, come fa già `api/whatsapp-business`. Le
  tabelle nuove hanno RLS attiva e nessuna policy. Il canale in tempo reale arriva con la fase 4.
- **Avvisi.** Una tabella, con chiave per non ripetere lo stesso avviso. Quelli di piattaforma vanno anche a un
  indirizzo esterno configurabile (per esempio un webhook n8n che scrive su Telegram).
- **Riuso.** `graph.ts`, `tokenCrypto.ts`, `connections.ts`, `supabaseAdmin()`, `contactParser.ts` (normalizzazione
  dei numeri). Da zenith-book si portano i modelli, non il codice dei dati: verifica della firma, classificazione degli
  errori di Meta, pulizia dei parametri.

## Data model notes

Tabelle nuove, tutte con `user_id`, RLS attiva senza policy, scritte solo col ruolo di servizio.

- `whatsapp_cloud_webhook_events` — ingresso. Connessione, tipo di elemento, chiave di deduplicazione unica, contenuto
  dell'elemento, stato (in attesa, in lavorazione, elaborato, fallito, ignorato), tentativi, errore, orari. Le righe
  elaborate si cancellano dopo 7 giorni.
- `whatsapp_cloud_webhook_ignored` — contatore giornaliero per numero sconosciuto.
- `whatsapp_cloud_contacts` — per cliente. Numero in formato internazionale e identificativo utente di Meta (almeno
  uno dei due, ognuno unico per cliente), nome del profilo, nome scelto dal cliente, tag.
- `whatsapp_cloud_messages` — connessione, contatto, direzione, origine (contatto, dashboard, telefono, sistema,
  prova; campagna e IA dalle fasi successive), identificativo Meta (unico per connessione), riferimento interno
  (unico), tipo, testo effettivamente inviato o ricevuto, dettagli del tipo, stato (in invio, accettato, inviato,
  consegnato, letto, ascoltato, fallito, incerto, ricevuto), orario di ogni stato, codice e testo dell'errore, dati di
  prezzo di Meta, segno "cronologia", orari di modifica ed eliminazione, ora di Meta.
- `whatsapp_cloud_media` — messaggio, identificativo Meta del media, tipo, dimensione, percorso nel bucket, stato (in
  attesa, conservato, troppo grande, fallito, scaduto), tentativi.
- `whatsapp_cloud_exclusions` — per cliente. Numero o identificativo utente, origine (parola chiave, pulsante, Meta,
  manuale, importazione, IA), connessione d'origine, autore, data; rimozione con data, autore e nota. Unica per
  cliente tra le righe non rimosse.
- `whatsapp_cloud_settings` — per cliente. Parole di disiscrizione aggiunte, testo di conferma, mesi di conservazione
  dei messaggi, giorni dei media. Senza riga valgono i valori predefiniti della spec.
- `whatsapp_cloud_alerts` — cliente (vuoto per gli avvisi di piattaforma), connessione, tipo, testo, chiave anti
  ripetizione, creato, letto, risolto.
- `whatsapp_cloud_jobs` — una riga per lavoro dell'orologio: ultimo giro, ultimo giro riuscito, nota.

Modifiche a `whatsapp_cloud_connections`: stato della ricezione (spenta, attiva, non attiva) con ora dell'ultimo
controllo e dell'ultimo evento; fotografia della salute (può inviare, qualità, limite, stato del numero, revisione
dell'account) con la sua ora; invii disattivati dall'amministratore (ora e autore). Lo stato esistente non cambia
significato: `active`, `disconnected` (numero non più collegato su Meta), `error` (token rifiutato, "da ricollegare").
La riga esistente parte con ricezione "spenta".

Funzioni Postgres, sul modello di `claim_next_contacts`:
- presa in carico degli elementi in ingresso con `FOR UPDATE SKIP LOCKED`, che riprende anche quelli fermi "in
  lavorazione" da più di 5 minuti;
- applicazione di uno stato a un messaggio, cercato per identificativo Meta o per riferimento interno, che avanza
  soltanto e completa gli orari mancanti;
- incremento del contatore degli eventi ignorati.

Non si crea una tabella delle conversazioni: in questa fase la finestra di 24 ore è l'ora dell'ultimo messaggio in
arrivo, non di cronologia, per la coppia connessione e contatto. La tabella arriva con la fase 4.

Variabili d'ambiente nuove: indirizzo pubblico del webhook, indirizzo e segreto del canale degli avvisi di
piattaforma. Restano `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_TOKEN_ENC_KEY`, `CRON_SECRET`.

## Phases

### Phase 0 — Prerequisiti
- Scope: numero di prova, decisioni operative, controlli sull'app Meta condivisa. Nessun codice.
- Deliverables:
  - un numero WhatsApp Business di proprietà della piattaforma collegato a un account di prova della dashboard: tutte
    le prove dal vivo usano solo quello;
  - lettura di cosa registra zenith-book quando riceve un campo che non gestisce (spec, assunzione 13);
  - variabili d'ambiente nuove in produzione;
  - file `live-changes.md` in questa cartella, dove annotare ogni modifica live (app Meta, n8n, variabili).
- Quality gate: il numero di prova compare in `whatsapp_cloud_connections`; l'esito del controllo su zenith-book è
  scritto in `live-changes.md` con la decisione (procedere, oppure prima correggere zenith-book).
- Estimated complexity: S

### Phase 1 — Schema dei dati
- Scope: una migrazione additiva con tabelle, colonne, indici, funzioni e bucket privato.
- Deliverables: file in `supabase/migrations/`; migrazione applicata; riga esistente con ricezione "spenta".
- Quality gate: con il token di un utente normale, lettura e scrittura dirette sulle tabelle nuove sono rifiutate
  (AC31); la funzione di stato, provata a mano, non fa tornare "letto" a "consegnato" e completa l'orario mancante
  (AC6); nessun nuovo avviso di sicurezza dagli advisor di Supabase oltre "RLS senza policy", che è voluto.
- Estimated complexity: M

### Phase 2 — Ricezione degli eventi
- Scope: rotta webhook, verifica della firma, registrazione in ingresso, elaborazione di testi in arrivo e stati,
  creazione dei contatti.
- Deliverables: `webhook/route.ts`; moduli per firma, scomposizione e registrazione, gestori di messaggio e stato,
  contatti; `maxDuration` 60 per la rotta.
- Quality gate: in locale, con richieste firmate costruite a mano: verifica con token giusto e sbagliato (AC1), firma
  errata (AC2), variabili mancanti (AC3), testo in arrivo in archivio (AC4), stesso evento due volte (AC5), stati fuori
  ordine (AC6), stato fallito con codice (AC7), numero sconosciuto (AC8), lotto con un elemento rotto (AC9),
  registrazione fallita che non risponde 200 (AC10). Nei log non compare il corpo.
- Estimated complexity: M

### Phase 3 — Indirizzo dedicato, orologio, controllo periodico
- Scope: registrazione e rilettura dell'indirizzo dedicato, rotta dell'orologio, battito, controllo periodico, avvisi.
- Deliverables: iscrizione con indirizzo in `onboarding.ts`; `tick/route.ts` e `health/route.ts`; moduli per indirizzo
  dedicato, controllo periodico, avvisi; workflow n8n "orologio" (creato da una persona, esecuzioni riuscite non
  salvate); Vercel Cron giornaliero sul battito; azione "attiva ricezione" lato server.
- Quality gate, sul numero di prova in produzione: dopo il collegamento l'indirizzo risulta su Meta e la connessione è
  "ricezione attiva" (AC11); un messaggio vero dal telefono personale arriva in archivio (AC4 dal vivo); tolto
  l'indirizzo a mano su Meta, torna entro 15 minuti (AC13); la qualità e il limite mostrati coincidono con WhatsApp
  Manager (AC14); con un token volutamente rovinato sulla riga di prova la connessione diventa "da ricollegare"
  (AC15); orologio fermo 30 minuti: avviso sul canale esterno (AC16). Solo dopo: attivazione sul numero del cliente
  (AC12), con la sua conferma.
- Estimated complexity: L

### Phase 4 — Invio singolo
- Scope: modulo di invio con tutti i controlli, classificazione degli errori di Meta in italiano, rotta di invio,
  gestione dell'esito incerto.
- Deliverables: moduli `send`, errori di Meta, finestra; `POST messages`; lavoro dell'orologio sugli invii fermi.
- Quality gate, sul numero di prova: testo libero dentro la finestra arriva e passa a consegnato e letto (AC21);
  testo libero a chi non ha mai scritto è bloccato senza chiamare Meta (AC22); con la chiamata a Meta fatta scadere,
  il messaggio è "incerto" e lo stato successivo lo corregge (AC23); template con variabile vuota bloccato (AC24);
  doppio clic con la stessa chiave produce un solo messaggio; nessuna risposta o log contiene il token (AC33).
- Estimated complexity: M

### Phase 5 — Contatti, esclusioni, disiscrizione
- Scope: riconoscimento delle parole di disiscrizione con conferma fissa, esclusione da errore di Meta, controllo
  delle esclusioni nell'invio, rotte per contatti ed esclusioni, cancellazione dei dati di un contatto.
- Deliverables: modulo di disiscrizione; rotte `contacts` ed `exclusions` (aggiunta, rimozione con conferma,
  importazione di un elenco); impostazioni per cliente.
- Quality gate: STOP dal telefono di prova porta esclusione e una sola conferma, anche rimandando l'evento (AC25,
  AC5); una frase che contiene "stop" non esclude; stato fallito 131050 simulato porta esclusione "Meta" (AC26);
  template marketing verso un escluso bloccato, di servizio con conferma (AC27); rimozione registrata (AC28);
  importazione con doppioni e numeri non validi (AC29); cancellazione di un contatto escluso lascia solo l'esclusione
  (AC34).
- Estimated complexity: M

### Phase 6 — Coesistenza e media
- Scope: iscrizione dei campi a livello di app (persona), messaggi dal telefono, media, cronologia, modifiche ed
  eliminazioni, messaggi senza numero.
- Deliverables: gestori per messaggi dal telefono e cronologia; modulo media con scarico, limite a 16 MB e
  ritentativi; rotta `media/[id]`; richiesta della cronologia al collegamento.
- Quality gate, sul numero di prova: risposta scritta dall'app sul telefono in archivio come "dal telefono", finestra
  invariata (AC17); immagine, vocale e PDF in arrivo conservati e apribili solo dal proprietario, file oltre limite
  con segnaposto (AC18); numero di prova ricollegato accettando la cronologia: messaggi segnati "cronologia", nessuna
  conferma di disiscrizione né avviso (AC19); evento costruito con solo identificativo utente archiviato e
  rispondibile (AC20). Esiti delle assunzioni 28 e 30 scritti in `live-changes.md`.
- Estimated complexity: L

### Phase 7 — Interfaccia del cliente
- Scope: stato per numero, registro attività con messaggio di prova e apertura dei media, contatti, esclusioni, avvisi
  nella barra di navigazione.
- Deliverables: sezioni nuove sotto `dashboard/whatsapp-business`; `GET messages` paginato; `alerts`.
- Quality gate: il percorso principale della spec fatto per intero dal browser con l'account di prova; con un secondo
  account, ogni rotta chiamata con identificativi del primo risponde con un rifiuto (AC30); un account col flag attivo
  ma senza connessione non legge e non invia (AC32); testi in italiano, nessun errore grezzo di Meta.
- Estimated complexity: L

### Phase 8 — Vista admin, conservazione, chiusura
- Scope: vista di tutte le connessioni con azioni, pulizia giornaliera, verifica finale di tutti i criteri.
- Deliverables: pagina admin WhatsApp (stato, ultimo evento, ultimo controllo, errori 24 ore, elementi da
  rielaborare, eventi ignorati, battito; "disattiva invii", "ricontrolla ora", "attiva ricezione"); lavoro di pulizia;
  tabella dei 36 criteri con esito in `live-changes.md`.
- Quality gate: vista completa (AC36); invii disattivati rifiutati con motivo mentre la ricezione continua; messaggio
  con data forzata oltre il periodo eliminato con il suo media al giro di pulizia (AC35); tutti i criteri AC1-AC36
  verdi o con scostamento dichiarato; esito dell'assunzione 29 annotato per la fase 3 del programma.
- Estimated complexity: M

## Risks

- Il numero oggi collegato è di un cliente reale: provare lì significa scrivere nelle sue chat. Mitigazione: numero di
  prova (Phase 0), ricezione "spenta" per la riga esistente, attivazione solo con conferma.
- L'iscrizione di nuovi campi sull'app Meta vale anche per zenith-book, che potrebbe registrare nei log il contenuto
  dei messaggi dei suoi saloni. Mitigazione: controllo in Phase 0 e iscrizione solo in Phase 6; rimandabile senza
  bloccare le fasi 2-5.
- Finché l'indirizzo dedicato manca, gli eventi vanno a zenith-book e sono persi. Mitigazione: rilettura a ogni
  iscrizione, riparazione entro 15 minuti, periodo scoperto mostrato sulla connessione.
- Fatti di Meta non provati (spec, assunzioni 17, 28, 29, 30). Mitigazione: ognuno ha una prova dal vivo in Phase 3 o
  6; se l'indirizzo dedicato non ricevesse messaggi dal telefono e cronologia, quelle due funzioni escono dalla fase
  senza toccare il resto.
- n8n fermo ferma l'orologio. Gli eventi in arrivo si elaborano comunque subito; restano indietro ritentativi,
  controlli e pulizie. Mitigazione: battito con tre chiamanti indipendenti; passaggio a Vercel Cron se il piano lo
  consente.
- L'elaborazione dopo la risposta può interrompersi. Mitigazione: l'elemento resta in ingresso e l'orologio lo
  riprende; gestori idempotenti.
- Cronologia voluminosa (180 giorni di chat) al collegamento. Mitigazione: passa dalla stessa coda in ingresso, a
  blocchi, col tempo limitato dell'orologio; nessun effetto collaterale.
- Nessuna suite di test nel progetto. Mitigazione: logica pura in moduli piccoli (firma, ordine degli stati, parole
  di disiscrizione, finestra, errori) e prove ripetibili descritte per ogni fase; i test automatici restano una
  scelta da fare con la skill `testing`.
- La build ignora gli errori di tipo. Mitigazione: controllo dei tipi sui file toccati come cancello di ogni fase.
- Lo stesso `CRON_SECRET` protegge già altre rotte. Mitigazione: solo intestazione, mai nell'indirizzo; rotazione
  unica per tutte.

## Assumptions

1. Esiste, o si può collegare, un numero WhatsApp Business della piattaforma da usare come numero di prova.
2. Il workflow n8n dell'orologio lo crea e lo pubblica una persona (politica di pubblicazione: umana), sull'istanza
   che già chiama `sync-retell`.
3. Vale il valore predefinito delle due domande aperte della spec: conservazione 12 mesi e 90 giorni; il numero del
   12 dicembre parte senza cronologia.
4. Supabase Storage è utilizzabile nel progetto attuale con file fino a 16 MB.
5. La versione v26.0 della Graph API, già fissata in `graph.ts`, resta valida per tutte le chiamate di questa fase.
6. Le rotte nuove si distribuiscono in produzione inerti: senza la variabile dell'indirizzo del webhook e senza
   l'orologio non accade nulla.
7. L'invio di template in questa fase è una capacità del server, senza interfaccia: categoria e struttura si leggono
   da Meta al momento dell'invio; il registro locale dei template arriva con la fase 2 del programma.
8. La rubrica del telefono non viene importata; se Meta la richiedesse prima della cronologia, la si chiede e si
   scartano i dati.

## Quality gates

- Tipi: nessun errore di tipo nuovo nei file toccati (controllo a parte, perché la build li ignora).
- Lint: `npm run lint` pulito sui file toccati.
- Build: mai `next build` con il server di sviluppo acceso; le rotte si provano chiamandole.
- Migrazione: additiva, ripetibile, applicata e riletta sul database; advisor di sicurezza senza novità impreviste.
- Isolamento: ogni rotta nuova provata con due account, uno dei quali tenta di usare gli identificativi dell'altro.
- Segreti: ricerca nei log e nelle risposte di ogni fase per token di Meta, segreto dell'app e `CRON_SECRET`: zero
  occorrenze.
- Dal vivo: ogni prova su Meta usa solo il numero di prova; un invio verso una persona reale richiede una conferma
  esplicita; l'effetto si verifica sul telefono e nello stato su Meta, non sulla risposta della chiamata.
- Modifiche live: ognuna annotata in `live-changes.md` con cosa, perché, come è stata verificata e come tornare
  indietro.
- Chiusura: i 36 criteri della spec hanno un esito scritto; `spec-review` può partire da lì.
