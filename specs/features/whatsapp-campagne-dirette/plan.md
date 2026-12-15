# Plan: WhatsApp diretto — Campagne dirette (fase 3 di 5)
<!-- spec: specs/features/whatsapp-campagne-dirette/spec.md -->
<!-- created: 2026-12-15 -->

## Architecture notes

Tutto resta nel monolite Next.js su Vercel con Supabase, come nelle fasi 1 e 2. L'orologio n8n che chiama
`/api/whatsapp-business/tick` ogni minuto esiste già: il motore delle campagne è un lavoro in più di quel giro.
Nessuna modifica allo scheduler n8n delle campagne GHL (V8).

- **CD1. Tabelle separate, solo server.** Le campagne dirette vivono in tabelle proprie (`whatsapp_cloud_campaigns`,
  `whatsapp_cloud_campaign_imports`, `whatsapp_cloud_campaign_recipients`), con RLS attiva e nessuna policy, come le
  altre tabelle `whatsapp_cloud_*`. Mai in `campaigns` e `campaign_contacts`, per due motivi provati sul codice:
  - lo scheduler n8n e la rotta manuale leggono tutte le campagne `active` con contatti in coda e chiamano
    `release_stale_contacts(30)` su tutta la tabella (spec, Assumption 17);
  - il browser può scrivere i propri `campaign_contacts` (Assumption 18).

  Così AC25 e AC26 valgono per costruzione: lo scheduler GHL non vede le righe dirette, e il browser non può
  scriverle.
- **CD2. Motore nell'orologio.** Il nuovo lavoro `campaigns` gira subito dopo `events`, con una scadenza di giro.
  - Prende le campagne dovute: `active` con `next_send_at` passato, al massimo 30, le più in ritardo prima.
  - Per ognuna prova un solo invio.
  - La presa in carico è una funzione Postgres, `whatsapp_cloud_campaign_claim`, che in una transazione:
    - blocca la riga della campagna con `FOR UPDATE SKIP LOCKED`;
    - riverifica stato e `next_send_at`;
    - prende il prossimo destinatario in coda, prima i ritentativi già dovuti, poi in ordine d'import;
    - lo segna "in invio" e sposta `next_send_at` di una pausa (fissa o casuale).

  Due giri sovrapposti non possono prendere la stessa campagna nello stesso minuto, e dopo un fermo non c'è raffica
  di recupero (AC16, AC21).
- **CD3. Invio e chiavi.** Ogni invio passa da `sendMessage` (fase 1), con:
  - origine `campaign`;
  - template per id del registro;
  - valori calcolati dalla mappa delle variabili;
  - chiave di idempotenza `campaign:<destinatario>:<n>`, dove `n` è il numero di prese in carico (`claims`).

  Un ritentativo ha quindi una chiave nuova. Un arresto a metà si ritrova dalla chiave:
  - "in invio" da più di 3 minuti e nessun messaggio con quella chiave → torna in coda (AC22);
  - messaggio presente → l'esito è quello del messaggio, quindi incerto se non è mai arrivata risposta (AC23).
- **CD4. Esito del destinatario.** La riga del destinatario ha il suo stato (`queued`, `sending`, `sent`,
  `delivered`, `read`, `failed`, `uncertain`, `excluded`, `not_sent`) più `replied_at` e `opted_out_at`. Il motore lo
  scrive all'invio. Gli stati di Meta lo aggiornano dal gestore degli stati, che rispecchia lo stato del messaggio
  già reso monotono da `whatsapp_cloud_apply_status`. Così l'esito non torna mai indietro e arriva con
  l'elaborazione dell'evento (AC29). I messaggi ricevono una colonna `campaign_id`, che serve a:
  - le soglie d'errore, che contano anche i fallimenti tardivi;
  - i messaggi a pagamento per categoria, dai `pricing` di Meta;
  - la vista dell'amministratore.
- **CD5. Tempi (modulo puro `campaignSchedule.ts`).** Giorni, fascia, fuso, inizio del giorno locale, prossima
  apertura della fascia, pausa casuale e stima della data di fine, tutto con `Intl`. Il giorno e l'ora sono quelli
  locali, quindi il cambio d'ora non sposta la fascia. Il limite giornaliero conta le prese in carico dal
  `last_attempt_at` del giorno locale, non UTC.
  - Fuori fascia o a limite raggiunto il motore porta `next_send_at` alla prossima apertura utile: nessun lavoro
    inutile a ogni giro.
- **CD6. Classi d'errore (modulo puro `campaignErrors.ts`).** Ogni esito di `sendMessage` diventa un'azione.

  | Esito | Destinatario | Campagna | Tentativo |
  |---|---|---|---|
  | accettato | inviato | — | consumato |
  | escluso | escluso | — | — |
  | dati mancanti | fallito "dati mancanti", senza chiamare Meta | — | — |
  | incerto | incerto, mai ritentato | — | consumato |
  | errore passeggero (limiti di velocità, servizio non disponibile, manutenzione, 131056) | in coda | — | consumato, prossimo a 5 min, 30 min, 2 h; al terzo "fallito" |
  | errore che ferma la campagna (template in pausa, disattivato o inesistente; pagamento; token; account bloccato o limitato; spam; marketing non abilitato; numero non registrato; connessione non attiva) | torna in coda | pausa automatica con motivo e rimedio | non consumato |
  | errore di configurazione del template (parametri, formato) | fallito | pausa "configurazione del template" al terzo di fila | — |
  | ogni altro rifiuto | fallito definitivo | — | — |

  Fallimento tardivo 131049 (troppe promozioni a quel contatto): un solo nuovo tentativo, non prima di 24 ore
  (Assumption 8).
- **CD7. Soglie (modulo puro `campaignThresholds.ts`).** Sugli ultimi 20 messaggi della campagna dall'ultimo lancio o
  dall'ultima ripresa (`counting_since`), ogni volta che si registra un esito, anche tardivo (AC37). Scatta la pausa
  "troppi errori", con il dettaglio dei motivi, se:
  - almeno 10 messaggi e il 30% o più falliti in modo definitivo;
  - 5 fallimenti di fila;
  - 3 incerti di fila.

  Le soglie sono costanti nel codice: le cambia solo la piattaforma, con un rilascio, come il listino della fase 2.
- **CD8. Limite di messaggistica (AC38).** Il codice d'errore esatto non è documentato (Assumption 31: una ricerca il
  2026-12-15 non l'ha trovato). Due difese:
  - **preventiva:** prima di ogni invio il motore conta i destinatari unici dei template inviati da quel numero
    nelle ultime 24 ore e li confronta con il livello letto dal controllo periodico (`messaging_limit`: TIER_250,
    TIER_2K, …). A livello raggiunto la campagna va in pausa automatica temporanea, `paused_until` = prossima
    apertura del giorno di invio successivo, con avviso, e riparte da sola;
  - **reattiva:** un insieme di codici `MESSAGING_LIMIT_CODES`, oggi vuoto, da riempire al primo caso reale visto
    nei log.
- **CD9. Pause, ripresa, stati.**
  - Lancio e ripresa rifanno il controllo di prontezza e azzerano `counting_since`.
  - La pausa manuale ha effetto subito: la presa in carico richiede `status = 'active'`, quindi al più l'invio già
    preso in carico si conclude (AC17).
  - "Programmata": all'inizio il motore rifà il controllo e passa ad attiva o a pausa automatica (AC9).
  - Data di fine raggiunta: "scaduta", e i destinatari in coda diventano "non inviati" (AC15). Riaprire richiede una
    nuova data di fine.
  - Nessuna coda e nessun "in invio" rimasti: "completata". Una campagna con ritentativi futuri resta attiva fino
    all'ultimo.
- **CD10. Controllo di prontezza (modulo puro `campaignReadiness.ts`).** Il server raccoglie connessione, template del
  registro, mappa, conteggi, consenso e avvisi aperti; il modulo restituisce voci con esito `ok`, `warning` o
  `blocking`, testo e rimedio (AC6, AC7, Assumption 11).
  - Per pagamento e invio marketing il modulo non può sapere: sono "non verificabile". La voce diventa bloccante
    solo con una prova contraria: avviso di pagamento aperto, oppure rifiuto 131063 recente su quel numero.
  - Stima del costo: coda per la tariffa della categoria, con la data del listino.
  - Data di fine prevista: simulata con fascia, pausa media e limiti (AC8).
  - Il lancio con avvisi richiede l'elenco delle conferme, una per avviso.
- **CD11. Import.** Il browser legge il file con `xlsx` (già usato dall'import GHL) e manda al server, in JSON, solo
  le colonne scelte. Così il limite di 4,5 MB del corpo delle richieste Vercel resta lontano. Il server:
  - normalizza con `toE164` (cellulari italiani, prefissi esteri);
  - toglie i doppioni nel file e su tutta la campagna, con un vincolo unico (`campaign_id`, `phone_e164`) a garanzia
    di AC20;
  - applica la lista di esclusione;
  - con `dryRun` restituisce solo il riepilogo; con la conferma del consenso inserisce e registra testo, data e
    autore (AC2, AC3).

  Avvisi all'import: numeri degli Stati Uniti con template marketing, contatti già in altre campagne attive.
- **CD12. Variabili (modulo puro `campaignValues.ts`).** Una mappa per variabile del template: fonte (nome completo,
  nome, cognome, telefono, colonna dell'import, testo fisso) e valore di riserva. Il motore calcola i valori;
  `prepareTemplate` resta l'ultima verifica. L'anteprima su tre contatti reali usa gli stessi moduli puri nel
  browser (AC5).
- **CD13. Risposte e disiscrizioni.** Nel gestore dei messaggi in arrivo, dopo l'archiviazione: il destinatario più
  recente di quel contatto con `sent_at` negli ultimi 7 giorni riceve `opted_out_at` se il testo o il pulsante è una
  disiscrizione, altrimenti `replied_at` (AC30, AC31). `handleOptOut` restituisce se il messaggio era una
  disiscrizione.
- **CD14. Template in uso protetti.** Un template usato da una campagna non conclusa non si elimina:
  - dallo studio: rifiuto con il nome della campagna;
  - in automatico, quando una nuova versione viene approvata: l'eliminazione su Meta si rimanda al primo giro dopo
    la fine della campagna.

  È il vincolo lasciato aperto dalla fase 2 (TD3, rischio "eliminazione automatica delle versioni sostituite").
- **CD15. Controlli di salute per campagna.** Prima di ogni invio il motore verifica:
  - il numero è attivo, non da ricollegare, non bloccato da Meta, con gli invii abilitati e la ricezione eventi
    attiva;
  - il template del registro è approvato e supportato.

  Altrimenti la campagna va in pausa automatica con motivo. Il registro è allineato ogni 15 minuti e la salute ogni
  15 minuti, quindi AC35 e AC36 valgono entro 15 minuti; subito se a dirlo è un invio rifiutato.
- **CD16. Avvisi.** Ogni pausa automatica apre un avviso al cliente (`kind = 'campaign'`) e uno di piattaforma
  (`openAlertForBoth`), con campagna, motivo e rimedio (AC39). La ripresa li chiude.
  - Motore fermo: se ne occupa già il controllo dell'orologio della fase 1.
  - Il dettaglio della campagna spiega perché non invia (AC43): fuori fascia, limite giornaliero, limite di Meta, o
    motore fermo, letto dall'ultimo giro del lavoro `campaigns`.
- **CD17. Spostamento da GHL (AC28).** Una funzione Postgres, in una transazione:
  - verifica che la campagna GHL sia dell'utente e in pausa;
  - copia i contatti `queued` come destinatari, saltando i doppioni;
  - li segna `moved` (nuovo valore ammesso dello stato di `campaign_contacts`).

  Lo scheduler GHL prende solo contatti `queued` di campagne attive, quindi non li tocca più.
- **CD18. Percorso dei messaggi marketing (spec, Assumption 28).** Deviazione motivata: la prima versione invia tutto
  da `/{numero}/messages`, come oggi.
  - L'API dei messaggi marketing richiede una presa in carico dell'account, con termini accettati e stato
    `ONBOARDED`, che non si può verificare senza una prova dal vivo sull'account del cliente.
  - Dal 6 aprile 2026 un account può disattivare il marketing sulla Cloud API: arriva come 131063, che qui mette la
    campagna in pausa con un motivo chiaro.
  - Il passaggio è un solo punto in `send.ts`. Va fatto prima del 13 aprile 2027, data dalla quale gli account nuovi
    non potranno più inviare marketing dalla Cloud API. Il passaggio è annotato nei seguiti.
- **CD19. Interfaccia.**
  - L'elenco `/dashboard/campaigns` mostra anche le campagne dirette, con il segno del canale.
  - La finestra "Nuova campagna" chiede il canale. "WhatsApp diretto" compare solo con un numero collegato: nome e
    numero, poi la pagina della campagna.
  - La pagina `/dashboard/campaigns/diretta/[id]` ha le sezioni Messaggio, Contatti, Tempi, Lancio e
    Andamento/Esiti.
  - Nella campagna GHL in pausa compare "Sposta in una campagna diretta".
  - L'amministratore ha una sezione in più nella pagina WhatsApp esistente.

## Data model notes

Una migrazione additiva, `20261215000000_whatsapp_campaigns.sql`. Funzioni con `search_path = ''`, eseguibili solo da
`service_role` (REVOKE da PUBLIC, anon, authenticated), come nella fase 1.

- `whatsapp_cloud_campaigns`:
  - chiavi: `user_id`, `connection_id`, `name`;
  - `status`: draft, scheduled, active, paused, auto_paused, completed, expired, deleted;
  - template: `template_id` (registro), `template_category`, `variable_map` jsonb;
  - tempi:
    - `send_days` int[] (1 = lunedì), `window_start` e `window_end` (testo `HH:MM`), `timezone`, `daily_limit`;
    - `interval_min_seconds` (≥ 60) e `interval_max_seconds` (≥ min);
    - `start_at`, `end_at`;
  - motore: `next_send_at`, `counting_since`, `last_attempt_at`;
  - pausa: `pause_code`, `pause_reason`, `pause_fix`, `paused_at`, `paused_until`;
  - storia: `launched_at`, `completed_at`, `confirmations` jsonb (avvisi confermati al lancio e chi li ha
    confermati), `source_campaign_id` (GHL d'origine), `created_by`, `created_at`, `updated_at`.

  Indice: (`status`, `next_send_at`).
- `whatsapp_cloud_campaign_imports`:
  - `campaign_id`, `user_id`, `file_name`, `mapping` jsonb;
  - conteggi: righe, importati, senza cellulare, doppioni nel file, già presenti, esclusi;
  - consenso: `consent_text`, `consent_at`, `consent_by`;
  - `created_at`.
- `whatsapp_cloud_campaign_recipients`:
  - chiavi: `campaign_id`, `user_id`, `import_id`;
  - dati: `phone_e164`, `full_name`, `first_name`, `last_name`, `data` jsonb (solo le colonne scelte);
  - collegamenti: `contact_id` (dopo il primo invio), `message_id`;
  - stato: `status`, `claims`, `attempts`, `retry_at`, `marketing_retry_used`;
  - errore: `error_code`, `error_reason`, `excluded_reason`;
  - date: `last_attempt_at`, `sent_at`, `delivered_at`, `read_at`, `failed_at`, `replied_at`, `opted_out_at`,
    `created_at`, `updated_at`.

  Vincoli e indici:
  - unico (`campaign_id`, `phone_e164`);
  - per la presa in carico: (`campaign_id`, `status`, `retry_at`);
  - per le risposte: (`contact_id`, `sent_at`);
  - per gli stati: (`message_id`);
  - (`campaign_id`, `last_attempt_at`).
- `whatsapp_cloud_messages.campaign_id` uuid, nullable, `ON DELETE SET NULL`, con un indice parziale
  (`campaign_id`, `created_at DESC`).
- Funzioni:
  - `whatsapp_cloud_campaign_claim(p_campaign_id, p_now, p_next_send_at)`, vedi CD2;
  - `whatsapp_cloud_campaign_stats(p_campaign_id)`: conteggi per stato, risposte, disiscritti, fallimenti ed
    esclusioni per motivo, messaggi a pagamento per categoria, inviati oggi;
  - `whatsapp_cloud_campaign_move_from_ghl(p_user_id, p_ghl_campaign_id, p_target_id, p_import_id)`, vedi CD17.
- `campaign_contacts.status`: il controllo ammette anche `moved`. È l'unico cambiamento a una tabella GHL;
  scheduler e rotta manuale non sono toccati.

## Phases

### Phase 1 — Dati
- Scope: migrazione delle tre tabelle, della colonna sui messaggi, delle tre funzioni e di `moved`.
- Deliverables: `supabase/migrations/20261215000000_whatsapp_campaigns.sql`.
- Quality gate:
  - migrazione applicata e riletta;
  - lettura e scrittura con la chiave pubblica rifiutate;
  - funzioni non eseguibili da anon e authenticated;
  - advisor senza novità oltre "RLS senza policy", che è voluto.
- Estimated complexity: M

### Phase 2 — Regole (moduli puri)
- Scope: tempi, classi d'errore, valori delle variabili, soglie, prontezza e stime.
- Deliverables: `campaignSchedule.ts`, `campaignErrors.ts`, `campaignValues.ts`, `campaignThresholds.ts`,
  `campaignReadiness.ts`; script `scripts/campaign-rules-check.ts`.
- Quality gate: lo script, lanciato con `npx tsx`, verifica:
  - giorni e fascia in più fusi, compreso il giorno del cambio d'ora;
  - prossima apertura;
  - inizio del giorno locale;
  - pausa casuale entro min e max;
  - stima della fine;
  - la tabella degli esiti di CD6;
  - le tre soglie con i loro bordi (9 contro 10 invii, 29% contro 30%);
  - le voci di prontezza bloccanti e di avviso;
  - i valori con riserva.
- Estimated complexity: M

### Phase 3 — Motore e agganci
- Scope:
  - presa in carico e recupero degli arresti a metà;
  - invio e mappatura degli esiti;
  - pause automatiche e avvisi;
  - avvio delle programmate, scadenza, completamento;
  - stati e risposte dai gestori degli eventi;
  - protezione dei template in uso;
  - cancellazione del contatto.
- Deliverables: `campaigns.ts` (lettura e cambi di stato), `campaignEngine.ts` (lavoro `campaigns`), `send.ts`
  (`campaignId`), `eventHandlers.ts`, `templates.ts` e `templateSync.ts` (CD14), `contacts.ts`, `tick.ts`.
- Quality gate: uno script con Supabase e Meta simulati (come `disconnect-check` della fase 1) verifica:
  - un solo invio per giro;
  - ritentativo con chiave nuova;
  - errore che ferma senza consumare;
  - recupero dell'arresto a metà, con e senza messaggio;
  - 131049 tardivo;
  - risposta e disiscrizione attribuite;
  - completamento.
  
  Inoltre tipi e lint puliti.
- Estimated complexity: L

### Phase 4 — Rotte
- Scope: elenco e creazione; dettaglio con conteggi, esiti a pagine e prontezza; modifica; azioni (lancio, pausa,
  ripresa, eliminazione, riapertura); import con prova e conferma; spostamento da GHL; vista dell'amministratore.
- Deliverables: `api/whatsapp-business/campaigns/route.ts`, `campaigns/[id]/route.ts`,
  `campaigns/[id]/imports/route.ts`, `campaigns/move/route.ts`; rotta admin estesa.
- Quality gate: in locale, senza sessione → 401; con l'id di una campagna altrui → 404, senza dati (AC40); valori di
  tempo non validi rifiutati (AC13).
- Estimated complexity: M

### Phase 5 — Interfaccia, verifica e rilascio
- Scope:
  - elenco unificato e scelta del canale;
  - pagina della campagna diretta;
  - pulsante di spostamento sulla campagna GHL;
  - sezione dell'amministratore;
  - prova nel browser con rotte simulate;
  - migrazione in produzione;
  - rilascio e verifiche.
- Deliverables: pagine e componenti; `live-changes.md` con la tabella dei 43 criteri.
- Quality gate:
  - percorso principale nel browser in locale con rotte simulate, fino al lancio;
  - 390 px senza scorrimento orizzontale;
  - rilascio READY;
  - rotte nuove senza sessione → 401;
  - giro dell'orologio con il lavoro `campaigns` riuscito;
  - nessun messaggio vero inviato.
- Estimated complexity: L

## Risks

- L'unico numero collegato è di un'azienda reale e ha la ricezione eventi spenta. Mitigazione: nessuna campagna
  lanciata dalla sessione di sviluppo. Il controllo di prontezza blocca il lancio finché la ricezione non è attiva
  (A7 della fase 1), come vuole la spec.
- Codice del limite di messaggistica sconosciuto. Mitigazione: guardia preventiva sul livello (CD8) e codice da
  aggiungere al primo caso visto.
- Percorso marketing dopo il 2027 (CD18). Mitigazione: punto unico d'invio, scadenza annotata e 131063 gestito.
- Un giro lento (Meta lenta) supera la scadenza. Mitigazione: scadenza per giro, al massimo 30 campagne; le
  restanti restano dovute e passano al giro dopo, al più con un minuto di ritardo (Assumption 3).
- Nessuna suite di test e build che ignora i tipi. Mitigazione: moduli puri con script di prova, script con stub per
  il motore, controllo dei tipi a parte.
- Pagina della campagna grande. Mitigazione: un componente per sezione, logica nei moduli puri.

## Assumptions

1. I gestori degli eventi della fase 1 girano entro il minuto dell'orologio: il ritardo di AC29 dipende da loro,
   non da questa fase.
2. "Inviati oggi" e il limite giornaliero contano le prese in carico del giorno locale, ritentativi inclusi una
   volta per destinatario.
3. Il conteggio dei destinatari unici nelle 24 ore (CD8) usa i template in uscita non falliti di tutti i numeri
   dello stesso account WhatsApp della dashboard. Gli invii fatti fuori dalla dashboard non si vedono.
4. Il consenso dello spostamento da GHL è una nuova dichiarazione del cliente al momento dello spostamento.
5. I file dell'intestazione si inviano con un collegamento firmato del bucket (TD8 della fase 2): nessun
   identificativo di Meta che scade dopo 30 giorni, quindi niente rinnovo (spec, Edge Cases).

## Quality gates

- Tipi: nessun errore nuovo nei file toccati (controllo a parte, la build li ignora).
- Lint: pulito sui file toccati.
- Build: mai `next build` con il server di sviluppo acceso.
- Migrazione: additiva, applicata, riletta; advisor senza novità impreviste.
- Isolamento: ogni rotta nuova provata con un id altrui (AC40).
- Segreti: nessun token né chiave in risposte, log o file.
- Dal vivo: nessuna campagna lanciata e nessun messaggio inviato dalla sessione di sviluppo; ogni modifica live
  annotata in `live-changes.md`.
- Chiusura: ognuno dei 43 criteri con un esito scritto (verde, da provare dal vivo, scostamento).
