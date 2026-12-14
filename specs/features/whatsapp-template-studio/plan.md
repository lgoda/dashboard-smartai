# Plan: WhatsApp diretto — Studio dei template (fase 2 di 5)
<!-- spec: specs/features/whatsapp-template-studio/spec.md -->
<!-- created: 2026-12-14 -->

## Architecture notes

Tutto resta nel monolite Next.js su Vercel con Supabase, come la fase 1. Nessun servizio nuovo e nessuna modifica
live a Meta, n8n o Vercel per rilasciare: le rotte nuove sono inerti finché un cliente non usa lo studio.

- **Registro locale dei template.** Una tabella con una riga per template e lingua dell'account WhatsApp. Contiene:
  - le bozze dello studio, che esistono solo qui;
  - le versioni mandate a Meta;
  - i template creati altrove, adottati dall'allineamento.

  Le versioni dello stesso template condividono una "famiglia". In uso è la versione approvata più recente non
  sostituita (TD3, come in zenith-book).
- **Accesso.** Ogni rotta parte da una connessione dell'utente (`ownsConnection`) e ne ricava l'account WhatsApp. Un
  template si legge, cambia o invia solo se il suo account coincide con quello di una connessione attiva dell'utente
  (TD1, AC38). Lettura, scrittura ed esclusione degli altri clienti funzionano come nella fase 1: tabelle senza
  policy e rotte server che filtrano.
- **Regole condivise.** Un modulo puro (`templateRules.ts`, senza dipendenze server) contiene i controlli della spec
  (AC6-AC13). Lo usa l'editor nel browser per mostrare i problemi mentre si scrive, e lo usa il server prima di ogni
  invio a Meta: il browser non è mai l'ultima parola.
- **Modello del contenuto.** Un modulo puro (`templateModel.ts`) traduce il contenuto dello studio nei due formati di
  Meta e indietro:
  - contenuto → richiesta di creazione, con formato a variabili con nome, esempi, gruppi di pulsanti ordinati e
    variabile dell'indirizzo `{{1}}`;
  - componenti letti da Meta → contenuto e "supportato o no", per i template creati altrove;
  - contenuto e valori → componenti d'invio;
  - testo dell'anteprima e testo archiviato.

  Il nome tecnico nasce dal titolo: minuscole, senza accenti, `_` al posto del resto, primo nome libero
  nell'account. Le versioni aggiungono `_v2`, `_v3`.
- **Allineamento con Meta (TD7).** Un nuovo lavoro dell'orologio, `templates`. Per ogni account con connessioni
  attive è in scadenza dopo 2 minuti se ha template in revisione, altrimenti dopo 15. Legge
  `GET /{waba}/message_templates` per intero, a pagine, poi:
  - aggiorna le righe esistenti;
  - adotta i template nuovi come "creati altrove";
  - segna eliminati quelli spariti;
  - apre gli avvisi dei cambiamenti (approvato, rifiutato, pausa, disattivazione, categoria, qualità) a ogni utente
    con una connessione su quell'account.

  Quando una versione diventa approvata, le precedenti approvate della famiglia sono sostituite e tolte da Meta per
  identificativo e nome. Le disattivate restano, perché Meta non le elimina (Assumption 19). "Aggiorna ora" chiama
  lo stesso codice per un solo account. Il token è quello di una connessione attiva dell'account.
- **Invio a Meta.** "Manda a Meta" rilegge la bozza, rifà i controlli, verifica il tetto con il conteggio
  dell'ultimo allineamento, carica il file d'esempio se serve, poi:
  - bozza mai mandata o nuova versione: `POST /{waba}/message_templates`;
  - template rifiutato: `POST /{template-id}` con i nuovi componenti (modifica senza limiti);
  - nome già usato (2388024): rilettura per nome; con lo stesso contenuto il template si adotta (AC21), con un altro
    si passa al nome libero successivo.

  La riga si aggiorna con identificativo, stato e categoria restituiti da Meta, mai con quelli richiesti
  (Assumption 16).
- **File dell'intestazione (TD8).** Il browser carica il file direttamente nel bucket privato `whatsapp-media` con
  un indirizzo di caricamento firmato, dato dal server dopo il controllo di tipo e dimensione. Così il limite di
  4,5 MB del corpo delle richieste Vercel non conta.
  - Per l'esempio di Meta il server scarica il file dal bucket e lo carica con la Resumable Upload API, prima con il
    token dell'account del cliente (Assumption 30).
  - All'invio l'intestazione usa un collegamento firmato al file, valido 24 ore, così non serve tenere identificativi
    media che scadono.
  - Se il caricamento dell'esempio fallisce per il token, il problema compare sul campo e l'intestazione con file non
    si può mandare: resta quella di testo.
- **Invio dei template (TD6).** `templateSend.ts` continua a leggere il template da Meta al momento dell'invio, che è
  la verità sullo stato (AC35). Ora costruisce tutti i componenti supportati:
  - intestazione di testo con variabile, con nome o numerata;
  - intestazione con file, con il collegamento firmato del file del registro;
  - variabili del corpo;
  - parte finale dell'indirizzo;
  - dato delle risposte rapide: `STOP` per il pulsante di disiscrizione, l'etichetta per le altre.

  Valori di riserva e pulizia (a capo, tabulazioni, spazi multipli) vengono dal registro. `send.ts` resta l'unico
  punto d'invio: aggiunge il limite di 10 prove l'ora per numero (origine "prova", tipo template) e il messaggio per
  131063.
- **Costi (TD9).** Un modulo `pricing.ts` con il listino italiano e la sua data di validità (Marketing 0,0658 €,
  Utilità 0,0248 €, dal 2026-10-01). Si aggiorna con un rilascio quando Meta cambia le tariffe: succede al massimo
  quattro volte l'anno, con un mese di preavviso.
- **Interfaccia.** Una pagina `dashboard/whatsapp-business/[id]/template`, dove `[id]` è la connessione, raggiungibile
  dalla scheda del numero e dal registro. Contiene:
  - l'elenco con stati, conteggio e "Aggiorna ora";
  - l'editor con l'anteprima a fianco e i problemi accanto ai campi;
  - i modelli di partenza;
  - la prova.

  Un componente d'invio di template serve sia alla prova sia al registro (TD11), e lo riprenderà la fase 4. Lo stile
  segue le pagine WhatsApp della fase 1.
- **Amministratore.** La rotta admin esistente aggiunge, per ogni account, i conteggi per stato, i rifiuti degli
  ultimi 30 giorni e l'ultimo allineamento (AC42). Nessuna pagina nuova.
- **Riuso.** `graph.ts`, `serverConnection.ts`, `routeAuth.ts`, `alerts.ts`, `send.ts`, `metaErrors.ts`, il bucket
  della fase 1. Da zenith-book si portano i modelli, non il codice dei dati: versioni, adozione per nome e mappa dei
  rifiuti in italiano.

## Data model notes

Una migrazione additiva. Tabelle con RLS attiva e nessuna policy, scritte solo dal server, come nella fase 1.

- `whatsapp_cloud_templates`, una riga per template, lingua e versione:
  - `waba_id` (account), `family_id`, `version`, `created_by` (vuoto per i creati altrove);
  - `source`: `dashboard` o `external`;
  - `title`, `name` (vuoto finché è bozza), `language`;
  - `category` (quella di Meta), `requested_category`, `correct_category` e `category_change_at` (preannuncio);
  - `status`: `draft` più gli stati di Meta in minuscolo;
  - `rejected_reason`, `status_note` (testo in italiano), `quality`;
  - `meta_template_id`, `content` (jsonb, modello dello studio), `meta_components` (jsonb, come su Meta);
  - `parameter_format`, `supported` e `unsupported_reason`;
  - `media_path`, `media_mime`, `media_name` (file del bucket per esempio e invii);
  - `submitted_at`, `approved_at`, `superseded_at`, `meta_updated_at`, `synced_at`;
  - `updated_at` (versione della riga, per il controllo di due schede: AC15), `created_at`.

  Vincoli:
  - unico (`waba_id`, `name`, `language`) tra le righe con nome e non eliminate;
  - unico (`family_id`, `version`).

  Indici: (`waba_id`, `status`), (`family_id`).
- `whatsapp_cloud_template_accounts`, una riga per account WhatsApp: ultimo allineamento tentato e riuscito,
  ultimo errore, conteggio su Meta, tetto noto (250 o 6.000), prossimo allineamento dovuto.

Nessuna modifica alle tabelle della fase 1. I messaggi inviati riportano già nome e lingua del template in
`details` e la categoria in `template_category`; si aggiunge `template_id` in `details`.

## Phases

### Phase 1 — Dati e listino
- Scope: migrazione delle due tabelle; modulo del listino.
- Deliverables: `supabase/migrations/20261214000000_whatsapp_templates.sql`; `pricing.ts`.
- Quality gate:
  - migrazione applicata e riletta;
  - lettura e scrittura dirette con la chiave pubblica rifiutate (AC39);
  - advisor senza novità oltre "RLS senza policy", che è voluto.
- Estimated complexity: S

### Phase 2 — Regole, modello e modelli di partenza (moduli puri)
- Scope: controlli della spec, traduzioni contenuto ↔ Meta, nome tecnico, anteprima, modelli di partenza.
- Deliverables: `templateRules.ts`, `templateModel.ts`, `templateStarters.ts`.
- Quality gate: uno script di prova (`scripts/template-rules-check.ts`, lanciato con `npx tsx`) verifica:
  - ogni caso di AC6-AC13 con un esempio giusto e uno sbagliato;
  - la richiesta di creazione di un template completo confrontata con la forma della documentazione;
  - l'andata e ritorno contenuto → componenti → contenuto;
  - che gli 8 modelli di partenza passino tutti i controlli (AC41);
  - i nomi tecnici: accenti, simboli, lunghezza, collisioni.
- Estimated complexity: M

### Phase 3 — Allineamento e invio a Meta
- Scope: lettura e adozione dei template, mappa degli stati, avvisi, sostituzione delle versioni, invio a Meta
  (creazione, modifica di un rifiutato, nuova versione, adozione per nome), eliminazione, caricamento del file
  d'esempio, lavoro dell'orologio.
- Deliverables: `templates.ts` (registro e operazioni), `templateSync.ts`, `templateMedia.ts`; rotte
  `api/whatsapp-business/templates` e `templates/[id]`; lavoro `templates` in `tick.ts`.
- Quality gate:
  - con Meta simulata dallo script di prova, la mappa degli stati e la sostituzione delle versioni producono le righe
    e gli avvisi attesi (AC17, AC18, AC24), e l'adozione per nome non crea doppioni (AC21);
  - le rotte, chiamate in locale con due account, rifiutano gli identificativi dell'altro (AC38);
  - una bozza salvata non chiama Meta (AC14);
  - un salvataggio con versione vecchia è rifiutato (AC15).
- Estimated complexity: L

### Phase 4 — Invio dei template esteso
- Scope: componenti d'invio completi, valori di riserva, limite delle prove, testi della fase 1 allineati a
  "Utilità", errore 131063.
- Deliverables: `templateSend.ts` e `send.ts` estesi; `metaErrors.ts` con 131063 e 131021; parola del pulsante di
  disiscrizione riconosciuta.
- Quality gate: lo script di prova costruisce il carico d'invio per intestazione di testo con variabile, intestazione
  con file, indirizzo variabile e disiscrizione, e lo confronta con la forma della documentazione (AC33). Inoltre:
  - variabile vuota → valore di riserva;
  - undicesima prova nell'ora bloccata (AC31);
  - invio al numero collegato bloccato (AC30).
- Estimated complexity: M

### Phase 5 — Interfaccia e chiusura
- Scope: pagina dello studio, editor con anteprima, modelli di partenza, prova, invio dal registro, collegamenti,
  conteggi per l'amministratore, verifica finale e rilascio.
- Deliverables:
  - `dashboard/whatsapp-business/[id]/template/` (pagina e componenti);
  - `TemplateSendBox` usato dalla prova e dal registro;
  - link dalla scheda del numero e dal registro;
  - conteggi nella rotta e nella tabella admin;
  - tabella dei criteri con esito in `live-changes.md`.
- Quality gate:
  - percorso principale fatto dal browser in locale fino a "Manda a Meta" escluso, con gli stati simulati;
  - tipi e lint puliti sui file toccati;
  - rilascio in produzione e prova delle rotte senza sessione (401);
  - le prove che creano template veri su Meta restano allo studio usato da una persona, sul numero di prova o col
    suo consenso.
- Estimated complexity: L

## Risks

- L'unico numero collegato è dell'utente e appartiene a un'azienda reale: creare un template lì è una modifica live
  sul suo account Meta. Mitigazione: nessun template creato dalla sessione di sviluppo; la prima creazione vera la
  fa una persona dallo studio. Le prove automatiche usano una Meta simulata.
- Caricamento del file d'esempio con il token dell'account del cliente non documentato (Assumption 30). Mitigazione:
  errore chiaro sul campo, intestazione di testo sempre disponibile, esito annotato alla prima prova vera.
- Variabile dell'indirizzo nei template con variabili con nome (Assumption 31). Mitigazione: si usa `{{1}}`, la sola
  forma documentata. Se Meta la rifiuta, l'errore arriva al cliente come indicazione pratica e il pulsante con
  indirizzo fisso resta disponibile.
- Eliminazione automatica delle versioni sostituite: se la fase 3 arriva senza il controllo sulle campagne, una
  campagna potrebbe perdere il template. Mitigazione: la sostituzione passa da una funzione unica che la fase 3
  estenderà. Il vincolo è scritto in TD3 e nella spec della fase 3.
- Allineamento lento con molti template: un account vicino a 250 template sono 3 pagine. Mitigazione: scadenza per
  giro e al massimo 10 account per giro, come il controllo periodico della fase 1.
- Nessuna suite di test. Mitigazione: logica pura in moduli piccoli e uno script di prova ripetibile per le fasi 2-4.
- La build ignora gli errori di tipo. Mitigazione: controllo dei tipi sui file toccati come cancello di ogni fase.
- Template creati altrove con intestazione con file: la dashboard non ha il file. Mitigazione: alla prova o
  all'invio il cliente lo carica una volta e resta legato al template.

## Assumptions

1. Il bucket `whatsapp-media` della fase 1 accetta caricamenti firmati fino a 16 MB.
2. La Graph API v26.0, già fissata in `graph.ts`, vale per tutte le chiamate di questa fase.
3. La libreria di modelli di Meta resta fuori: la sua offerta in italiano non si può verificare senza una lettura
   dal vivo, e aggiungerla dopo non cambia nulla di questa fase (spec, Assumption 32).
4. Le rotte e il lavoro dell'orologio si possono rilasciare subito. Senza template in revisione il lavoro fa una
   lettura ogni 15 minuti per account: oggi un solo account.
5. Gli avvisi dei template vanno al solo cliente. All'amministratore bastano i conteggi della sua vista.

## Quality gates

- Tipi: nessun errore di tipo nuovo nei file toccati, con un controllo a parte, perché la build li ignora.
- Lint: `npm run lint` pulito sui file toccati.
- Build: mai `next build` con il server di sviluppo acceso; le rotte si provano chiamandole.
- Migrazione: additiva, applicata e riletta; advisor senza novità impreviste.
- Isolamento: ogni rotta nuova provata con due account (AC38).
- Segreti: nessun token di Meta in risposte, log o file; l'indirizzo firmato del file non va nei log.
- Dal vivo: nessun template creato o eliminato e nessun messaggio inviato su Meta dalla sessione di sviluppo senza
  conferma esplicita; ogni modifica live annotata in `live-changes.md`.
- Chiusura: ognuno dei 42 criteri ha un esito scritto (verde, da provare dal vivo, scostamento).
