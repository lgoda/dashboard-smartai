# Modifiche live — WhatsApp diretto, fondamenta

Ogni modifica a piattaforme live (database, app Meta, n8n, variabili su Vercel) si annota qui: cosa, perché, come è
stata verificata, come si torna indietro. Le azioni "da fare" spettano a una persona (politica di pubblicazione:
umana).

## Modifiche applicate (2026-12-13, autorizzate dall'utente: "puoi fare tutto")

### A0 — `profiles.role` protetto (progetto `rtsflvbigkwgxrballvq`)
- Prima: un solo amministratore (l'utente titolare); `anon` e `authenticated` con UPDATE su tutte le colonne.
- Applicata la migrazione `protect_profiles_role`. Dopo: `authenticated` aggiorna solo `company`, `full_name`,
  `phone`; prova in transazione annullata come utente collegato: nome aggiornabile, `role` rifiutato.
- Ritorno indietro: `grant update on public.profiles to authenticated;`.

### A3 — Migrazione WhatsApp (progetto `rtsflvbigkwgxrballvq`)
- Applicata `whatsapp_cloud_foundations` (testo identico al file `20261213000000`).
- Verifica: 9 tabelle nuove più `whatsapp_cloud_connections`, tutte con RLS; 6 funzioni eseguibili solo da
  `service_role` (e `postgres`); bucket `whatsapp-media` privato; la connessione del cliente risulta
  `receiving = off`, `status = active`. Advisor di sicurezza sulle tabelle nuove: solo "RLS senza policy" (voluto) e
  visibilità nello schema GraphQL (righe comunque negate dalla RLS), come per tutte le altre tabelle.

### A2 — Variabile su Vercel (progetto `dashboard-smartai`, team `lgodas-projects`)
- Aggiunta `WHATSAPP_WEBHOOK_URL` = `https://dashboard.digital-smartservice.com/api/whatsapp-business/webhook`,
  solo Production, tramite CLI (il connettore Vercel non ha il permesso sulle variabili). Vale dal rilascio successivo.
- Le altre variabili richieste risultano già presenti. `PLATFORM_ALERT_WEBHOOK_URL` non impostata (facoltativa).
- Ritorno indietro: `vercel env remove WHATSAPP_WEBHOOK_URL production`.

### A6 (prima parte) — Rilascio
- Commit `6a2fc37` su `main` (solo i file di questo lavoro), rilascio di produzione `dpl_E4uyaLcMttGfZnusTuoggvBVhagS`
  in stato READY.
- Prove su `https://dashboard.digital-smartservice.com` senza segreti: verifica del webhook con token sbagliato 403,
  firma errata 401; `tick` e `health` senza segreto 401; `messages`, `media/[id]`, `contacts`, API admin e API
  collegamento senza sessione 401; pagine `whatsapp-business`, `whatsapp-business/[id]`, `contatti`,
  `admin/whatsapp-business` e `/dashboard` 200 (il 500 delle rotte con id era solo del server di sviluppo).
- Ritorno indietro: "Promote" del rilascio precedente `dpl_iKxL35AYLFbERPa8KinCXBLLozYs` su Vercel (le tabelle nuove
  non disturbano il codice precedente).

### A4 — Orologio n8n (istanza `automation-webwisesolutions-eu`)
- Credenziale Header Auth `Dashboard SmartAI - CRON_SECRET (Authorization Bearer)` (`g39pz1Dy8YqvATR0`).
- Workflow `WhatsApp dashboard - orologio (tick ogni minuto)` (`2XH7wH8OMeggBFhl`), creato da `n8n-orologio.json` con
  il dominio di produzione, attivato dopo le prove del rilascio. Esecuzioni riuscite non salvate.
- Ritorno indietro: disattivare il workflow.
- Primo giro alle 21:28:34 UTC, completo in 9 secondi: invii fermi 0, eventi 0, media 0, salute "controllate 1",
  pulizia "messaggi 0, media 0", nessun lavoro fallito.

### Fuori spec — Funzioni di fatturazione eseguibili da chiunque (approvato dall'utente)
- Trovato dagli advisor di sicurezza: `credit_minutes`, `increment_outstanding`, `deduct_outstanding`,
  `next_invoice_number` sono SECURITY DEFINER, senza controllo del chiamante, con EXECUTE a PUBLIC/anon/authenticated:
  con la sola chiave pubblica si potevano accreditare minuti o azzerare il debito di un cliente.
- Tutti i chiamanti della dashboard usano la service_role (`billingApi.ts`). Applicata la migrazione
  `20261213000200_billing_functions_server_only.sql`: EXECUTE solo a `postgres` e `service_role`. Prova: RPC
  `next_invoice_number` con la chiave pubblica ora risponde 401.
- Ritorno indietro: `grant execute on function ... to anon, authenticated` sulle quattro funzioni.

### Fuori spec — Rotazione di CRON_SECRET (approvata dall'utente, 2026-12-14)
- Prima: `CRON_SECRET` di produzione era `test-secret-123`, scritto in chiaro nei nodi dei workflow n8n
  `Billing — Sync Retell` (`ctSdXh5mHlnBH7PK`) e `Billing — Genera Fatture Postpaid (daily)` (`fEfRM6SeKeu97LgS`).
  Rotte protette: `billing/sync-retell`, `billing/admin/invoices/generate-monthly`, `campaigns/process`,
  `whatsapp-business/tick`, `whatsapp-business/health`. Nei log degli ultimi 3 giorni le chiamava solo n8n.
- Nuovo valore casuale di 64 caratteri esadecimali, generato in un file temporaneo poi cancellato: aggiornato su
  Vercel (Production e Preview) con la CLI, entrato in uso col rilascio `dpl_J6aRzc55XACWm5r7iMEPEJ5nwp2A`.
- n8n (`automation-webwisesolutions-eu`): credenziale `g39pz1Dy8YqvATR0` (Authorization Bearer, orologio) aggiornata;
  nuova credenziale `3SX0ggbEHxhSHHr5` (`x-cron-secret`) usata dai due workflow di fatturazione al posto del valore
  scritto nel nodo. Nei due workflow i nodi non avevano `typeVersion`: impostate le versioni coerenti coi parametri
  (Schedule 1.2, HTTP 4.2, IF 2, NoOp 1).
- Verifica: il vecchio segreto riceve 401 su `tick` e `health`; giri successivi di orologio e `sync-retell` riusciti
  col nuovo. Il workflow delle fatture usa la stessa credenziale e la stessa intestazione di `sync-retell`.
- Ritorno indietro: ripristinare il valore precedente su Vercel e nelle credenziali, poi ridistribuire.

### Prove in produzione dopo il rilascio
- Simulatore `verify` col token giusto: 200 con la sfida (AC1). Simulatore `unknown` firmato col segreto dell'app:
  200 `received`, contatore `phone:NOT_CONNECTED` = 1, nessuna riga in eventi, messaggi o contatti (AC2, AC8).
- Controllo di salute sulla connessione del cliente (sola lettura su Meta, ricezione ancora `off`): `can_send`
  LIMITED, qualità GREEN, limite TIER_250, numero CONNECTED, account APPROVED. Motivi di Meta: nome visualizzato non
  ancora approvato, verifica dell'azienda non superata (141010); 138024 riguarda le chiamate SIP, non i messaggi.
  Avviso aperto per il cliente: "Meta ha limitato gli invii del numero ...".

## Controlli fatti

### 2026-12-13 — Cosa registra zenith-book per i campi che non gestisce (T01, spec assunzione 13)
- Fonte: `zenith-book/src/lib/whatsapp-cloud/webhook-handlers.ts`, `handleWebhookChange`.
- Evento per un numero o account sconosciuto a zenith-book (tutti quelli della dashboard): ignorato, risposta 200,
  nessuna riga di log.
- Evento per un salone di zenith-book con un campo non gestito (`smb_message_echoes`, `history`,
  `smb_app_state_sync`): una riga `[whatsapp.cloud] <campo> per il salone <tenant_id>`. Nel log non finisce il
  contenuto, solo il nome del campo.
- Decisione: si può procedere con l'iscrizione dei campi a livello di app (vedi sotto) senza correggere prima
  zenith-book.

### 2026-12-13 — Migrazione provata fuori dalla produzione (T05)
- `supabase/migrations/20261213000000_whatsapp_cloud_foundations.sql` provata su PGlite (Postgres 17 in Node, con
  `auth.users`, `storage.buckets` e ruoli finti): 32 controlli verdi, tra cui applicazione ripetibile, stati che
  avanzano soltanto (AC6), esito incerto risolto dal riferimento (AC23), presa in carico, rilascio senza consumare
  un tentativo e ripresa degli elementi, chiave di deduplicazione, contatore degli ignorati (AC8), un'esclusione
  attiva per numero, conteggi per la vista admin, letture e scritture rifiutate ai ruoli `anon` e `authenticated`
  (AC31), cancellazione del contatto che lascia l'esclusione (AC34).
- In produzione NON è applicata: `apply_migration` chiede una conferma a una persona e la conferma è scaduta.

### 2026-12-13 — Vulnerabilità preesistente: un utente può darsi il ruolo admin (fuori dalla spec, A0)
- Controllo in sola lettura sul DB live: la policy `profiles_update_own` lascia aggiornare la propria riga e i
  permessi di colonna di `authenticated` coprono anche `role` e `is_active`. Nessun trigger lo impedisce.
- Effetto: qualunque utente con sessione può impostarsi `role = 'admin'` dal browser (client Supabase con la
  chiave pubblica) e usare le rotte admin esistenti (`/api/admin/users`, `invite`, `whatsapp/connect-link`,
  fatturazione) e la nuova vista admin WhatsApp. Il commento della migrazione `20260505000000` dice già che
  `role` e `is_active` sono riservati alla service_role, ma niente lo imponeva.
- Il frontend aggiorna solo `full_name`, `phone`, `company` (`AuthProvider.updateProfile`); la rotta admin che
  cambia `role`/`is_active` usa la service_role.
- Correzione pronta, non applicata: `supabase/migrations/20261213000100_protect_profiles_role.sql` (UPDATE di
  tabella tolto ad `anon`/`authenticated`, UPDATE solo su `full_name`, `phone`, `company` ad `authenticated`).
  Provata su PGlite: difetto riprodotto prima, poi `role` e `is_active` rifiutati, dati personali e trigger
  `updated_at` funzionanti, service_role invariata (7 controlli verdi).

### 2026-12-13 — Correzioni dopo la revisione del codice
Una revisione indipendente del backend ha segnalato 20 difetti; tutti verificati sul codice e corretti, salvo il
primo che è la vulnerabilità sopra (A0).
- Esclusione per 131050 e avviso di pagamento per 131042 decisi sullo stato finale del messaggio, non sulla
  transizione: un elemento ripreso dopo un errore a metà li completa.
- Coda dei media: solo connessioni attive (filtro nel database), media in attesa da oltre 7 giorni scaduti,
  scritture solo se il media è ancora in attesa (webhook e orologio sullo stesso file), download che parte solo se
  c'è il tempo per finirlo.
- Collegamento: con l'indirizzo dedicato configurato un'iscrizione non riuscita non ferma più il salvataggio; la
  ricezione risulta "non attiva" e si riprova ai controlli. Il ricollegamento chiude l'avviso del token.
- Esclusioni estese all'altro identificativo (numero o BSUID) quando Meta li riporta insieme.
- Orologio: battito registrato all'inizio del giro; scadenza controllata per ogni elemento; gli elementi presi e
  non elaborati tornano in attesa senza consumare un tentativo (`whatsapp_cloud_release_events`).
- Salute: un rifiuto di Meta diverso da 190 apre un avviso all'amministratore; un controllo non riuscito non torna
  in testa a ogni giro; una lettura dell'account non riuscita non cancella il dato precedente.
- Cronologia: una richiesta fallita per rete o 5xx si ritenta; il blocco finale vuoto chiude comunque la
  cronologia.
- Avviso di pagamento chiuso dal primo template accettato; blocco "campagna verso escluso" anche sul testo.
- `receiving_error` in italiano per il cliente; il testo di Meta solo nel log e nell'avviso all'amministratore.
- Cancellazione del contatto: file dei media paginati (oltre 1000) ed eventi grezzi d'ingresso del contatto
  eliminati (AC34).
- Modifica o revoca arrivata prima dell'originale: ripresa per 10 minuti, poi ignorata.
- Registro attività paginato su ora più id (nessun messaggio saltato a parità di ora).
- Id malformati: 404 invece di 500; variabili dei template non testuali convertite in testo.
- Conteggi della vista admin raggruppati nel database (`whatsapp_cloud_admin_counts`), non più tagliati a 1000.
- Pulizia a blocchi di 100 id (indirizzo della richiesta sotto i 4 KB).
- `maxDuration = 60` su collegamento, invio e importazione delle esclusioni; confronto dell'indirizzo dedicato
  senza la barra finale.

### 2026-12-13 — Rotte provate sul server di sviluppo (senza migrazione)
- Verifica con token giusto: 200 con la sfida; con token sbagliato: 403 (AC1).
- Firma errata: 401, nel log solo la dimensione del corpo (AC2).
- Evento firmato con la tabella d'ingresso assente: 500 `not_recorded`, quindi Meta lo rimanderebbe (AC10).
- `tick` senza segreto o con segreto errato: 401. `messages` senza sessione: 401. Vista admin senza sessione: 401.
- Pagine `/dashboard/whatsapp-business`, `/contatti` e `/dashboard/admin/whatsapp-business`: 200.
- Rotte e pagine con un segmento dinamico (`/dashboard/whatsapp-business/[id]`, `/api/whatsapp-business/media/[id]`)
  rispondono 500 sul server di sviluppo con "Jest worker encountered 2 child process exceptions": lo fa anche la
  pagina esistente `/dashboard/campaigns/[id]`, quindi è il server di sviluppo in esecuzione, non il codice.
  Da riprovare dopo un riavvio del server di sviluppo.

## Verifica dei criteri (T33)

Legenda: **Verificato** = provato con esito atteso; **Codice** = implementato e rivisto, non ancora eseguito su dati
reali; **Da provare** = richiede la migrazione applicata (A3) o il numero di prova (A1, A6).

| AC | Esito | Prova |
|---|---|---|
| AC1 | Verificato | Simulatore `verify` (200 con la sfida) e `verify-bad` (403) sul server di sviluppo |
| AC2 | Verificato | Simulatore `bad-signature`: 401, nel log solo la dimensione del corpo |
| AC3 | Codice | `readMetaEnv` nullo -> 500 su GET e POST; non provato per non togliere variabili all'ambiente |
| AC4 | Da provare | Simulatore `text`, poi messaggio vero dal telefono personale al numero di prova |
| AC5 | Verificato (DB) + da provare | Chiave unica d'ingresso (PGlite); simulatore: stesso corpo due volte |
| AC6 | Verificato (DB) | PGlite: "letto" resta, l'orario di consegna arrivato dopo si completa |
| AC7 | Verificato (DB) | PGlite: codice salvato; motivo in italiano da `metaErrors.ts` (prova pura) |
| AC8 | Verificato (DB) + da provare | Contatore per numero (PGlite); simulatore `unknown` dopo A3 |
| AC9 | Codice + da provare | Elaborazione per elemento con `failed` isolato; simulatore `broken-batch` dopo A3 |
| AC10 | Verificato | Tabella d'ingresso assente: 500 `not_recorded`, mai 200 |
| AC11 | Da provare | Collegamento del numero di prova con `WHATSAPP_WEBHOOK_URL` impostata |
| AC12 | Da provare | Pagina admin, "Attiva ricezione" sul numero di prova, poi A7 |
| AC13 | Da provare | Rimuovere a mano l'indirizzo su Meta (POST `subscribed_apps` senza corpo) e attendere il controllo |
| AC14 | Codice + da provare | `healthCheck.ts`: stato, qualità, limite, can_send; invio bloccato con BLOCKED o numero scollegato |
| AC15 | Codice | 190 da invio, controllo, media o iscrizione -> `markReauth`; invio successivo rifiutato senza Meta |
| AC16 | Codice + da provare | `checkClock` da webhook, cron giornaliero e vista admin; avviso unico finché l'orologio è fermo |
| AC17 | Da provare | Dopo A5: risposta dall'app sul telefono di prova |
| AC18 | Da provare | Immagine, vocale e PDF dal telefono personale; file oltre 16 MB |
| AC19 | Da provare | Ricollegamento del numero di prova accettando la cronologia; simulatore `history` |
| AC20 | Codice + da provare | Simulatore `only-user-id`; invio con `recipient` |
| AC21 | Da provare | Messaggio di prova dal registro attività |
| AC22 | Verificato (logica) | Finestra 23 h 30 min (prova pura); blocco prima di Meta in `send.ts` |
| AC23 | Verificato (DB) | PGlite: messaggio incerto risolto dallo stato col riferimento |
| AC24 | Codice | `templateSend.ts`: variabile vuota bloccata prima di Meta |
| AC25 | Verificato (logica) + da provare | Parole intere (prova pura); STOP dal telefono di prova |
| AC26 | Codice + da provare | 131050 da risposta d'invio o da stato (deciso sullo stato finale, ripetibile) -> esclusione "Meta"; esclusione estesa all'altro identificativo; simulatore `status --code 131050` |
| AC27 | Codice | Marketing verso escluso bloccato; servizio solo con `confirmExcluded` |
| AC28 | Codice | DELETE esclusioni richiede `consentConfirmed`, registra data, autore e nota |
| AC29 | Codice | Importazione con conteggi: aggiunti, già presenti, non validi, doppioni nel file |
| AC30 | Codice + da provare | Ogni lettura filtra per utente; prova con due account dopo A3 |
| AC31 | Verificato (DB) | PGlite: `anon` e `authenticated` leggono zero righe, scritture e funzioni rifiutate |
| AC32 | Codice | Rotte basate sul possesso della connessione, non sul flag; l'admin vede tutte le connessioni |
| AC33 | Codice | Colonne pubbliche senza token; log senza corpo, token o segreto |
| AC34 | Verificato (DB) + da provare | PGlite: cascata dei messaggi, esclusione intatta; `eraseContact` toglie anche i file del bucket (paginati) e gli eventi grezzi d'ingresso del contatto |
| AC35 | Codice + da provare | Pulizia giornaliera dopo le 3 (ora italiana), a blocchi, file compresi |
| AC36 | Codice + da provare | Rotta e pagina admin WhatsApp Business |

## Da fare (persona)

### A0 — Chiudere la scrittura di `profiles.role` (subito, indipendente da WhatsApp)
1. Applicare `supabase/migrations/20261213000100_protect_profiles_role.sql` sul progetto `rtsflvbigkwgxrballvq`.
2. Verifica: `select column_name from information_schema.column_privileges where table_name = 'profiles' and
   grantee = 'authenticated' and privilege_type = 'UPDATE'` restituisce solo `full_name`, `phone`, `company`;
   dalla pagina Impostazioni la modifica del nome funziona ancora; nella pagina admin il cambio di ruolo funziona.
3. Controllare che oggi nessun utente si sia già dato il ruolo: `select id, role, updated_at from profiles where
   role = 'admin'` deve elencare solo gli amministratori noti.
4. Ritorno indietro: `grant update on public.profiles to authenticated;`.

### A3 — Applicare la migrazione in produzione (prima di tutto il resto)
1. Applicare `supabase/migrations/20261213000000_whatsapp_cloud_foundations.sql` sul progetto `rtsflvbigkwgxrballvq`.
   Aggiunge e basta: nessuna tabella o colonna esistente cambia significato; la connessione esistente parte con
   ricezione `off`.
2. Verifica: `select receiving from whatsapp_cloud_connections` restituisce `off`; il bucket `whatsapp-media`
   esiste ed è privato; gli advisor di sicurezza mostrano solo "RLS senza policy" sulle tabelle nuove (voluto).
3. Ritorno indietro: `drop table` delle 9 tabelle nuove, `drop function` delle 6 funzioni, `alter table
   whatsapp_cloud_connections drop column` delle colonne nuove, eliminazione del bucket vuoto.

### A4 — Orologio n8n
1. Importare `n8n-orologio.json` sull'istanza `automation-webwisesolutions-eu` (la stessa che chiama `sync-retell`).
2. Sostituire `DOMINIO-DASHBOARD` con il dominio di produzione; creare una credenziale Header Auth con
   `Authorization` = `Bearer <CRON_SECRET>`.
3. Attivare il workflow. Verifica: nella vista admin "WhatsApp Business" l'ultimo giro dell'orologio si aggiorna ogni
   minuto; le esecuzioni riuscite non vengono salvate.
4. Il cron giornaliero di Vercel sul battito (`/api/whatsapp-business/health`, ore 7 UTC) è già in `vercel.json` e
   parte col prossimo rilascio.

### A5 — Iscrizione dei campi a livello di app (pannello dell'app Meta condivisa)
1. App Meta, Webhooks, oggetto "WhatsApp Business Account": iscrivere anche `smb_message_echoes` e `history`
   (lasciando `messages` e i campi già iscritti per zenith-book).
2. Effetto su zenith-book: per i suoi saloni in coesistenza registra una riga di log col solo nome del campo (vedi
   controllo T01). Nessun contenuto nei log.
3. Ritorno indietro: togliere i due campi.

### A6 — Rilascio e prove sul numero di prova (dopo A1-A5)
1. Rilascio del codice (commit e push su `main`). Mai prima di A3: la pagina WhatsApp Business legge le colonne
   nuove di `whatsapp_cloud_connections` e senza migrazione risponde 500 (succede già in sviluppo locale).
2. Nella pagina admin WhatsApp Business, sul numero di prova: "Attiva ricezione". Atteso: ricezione attiva e, se il
   collegamento ha meno di 23 ore, cronologia richiesta.
3. Prove del piano (Phase 3-6) col simulatore e col telefono di prova: `node --env-file=.env.local
   scripts/whatsapp-webhook-sim.mjs <scenario> --url <dominio> --phone-id <id del numero di prova>`.

### A7 — Attivazione sul numero del cliente collegato il 12 dicembre (dopo A6, con conferma del cliente)
1. Pagina admin, "Attiva ricezione" sulla connessione del cliente.
2. La cronologia non sarà disponibile (scaduta il 2026-12-13 alle 23:44 UTC): per averla il cliente dovrebbe
   ricollegare il numero (domanda aperta 2 della spec).

### A1 — Numero di prova (prerequisito di tutte le prove dal vivo)
1. Collegare alla dashboard, con un account di prova che abbia `has_whatsapp_business`, un numero WhatsApp Business
   della piattaforma (non di un cliente), dall'app WhatsApp Business sul telefono, accettando la condivisione della
   cronologia.
2. Annotare qui il numero e l'id della connessione.

### A2 — Variabili d'ambiente in produzione (Vercel)
- `WHATSAPP_WEBHOOK_URL`: indirizzo pubblico della rotta di ricezione, per esempio
  `https://<dominio-dashboard>/api/whatsapp-business/webhook`. Senza questa variabile la dashboard non registra mai
  l'indirizzo dedicato su Meta (sviluppo locale e anteprime restano spenti).
- `PLATFORM_ALERT_WEBHOOK_URL` (facoltativa): indirizzo che riceve gli avvisi di piattaforma con un POST JSON
  `{ text }`, per esempio un webhook n8n che inoltra su Telegram.
- `PLATFORM_ALERT_WEBHOOK_SECRET` (facoltativa): inviato nell'intestazione `x-alert-secret`.
- Già presenti e richieste: `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_TOKEN_ENC_KEY`, `CRON_SECRET`,
  `NEXT_PUBLIC_META_APP_ID`, `NEXT_PUBLIC_META_ES_CONFIG_ID`.
