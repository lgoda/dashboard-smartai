# Modifiche live — WhatsApp diretto, campagne dirette

Qui si annota ogni modifica fatta su una piattaforma live (database, Meta, n8n, Vercel): cosa è cambiato, perché, come
è stato verificato e come si torna indietro. Lanciare campagne che mandano messaggi a telefoni veri spetta a una persona
(la politica di pubblicazione è umana).

## Modifiche applicate

### Migrazione `whatsapp_campaigns` (progetto `rtsflvbigkwgxrballvq`, 2026-12-15 21:08 UTC)
- Il testo è identico al file `20261215000000_whatsapp_campaigns.sql`. Crea:
  - le tabelle `whatsapp_cloud_campaigns`, `whatsapp_cloud_campaign_imports` e `whatsapp_cloud_campaign_recipients`,
    con il vincolo `UNIQUE (campaign_id, phone_e164)` sui destinatari;
  - la colonna `whatsapp_cloud_messages.campaign_id`;
  - lo stato `moved` in `campaign_contacts`;
  - le funzioni `whatsapp_cloud_campaign_claim`, `_stats` e `_move_from_ghl`.
- Verifica in sola lettura, ripetuta dopo il rilascio:
  - RLS è attiva su tutte e tre le tabelle e non c'è nessuna regola;
  - `anon` e `authenticated` non possono eseguire nessuna delle tre funzioni.
- Due prove sul database di produzione, annullate con `RAISE EXCEPTION` (nessuna riga è rimasta):
  - **Presa in carico.**
    - Prende prima il ritentativo scaduto (`claims` 1).
    - Una seconda presa nello stesso istante dà `busy`, perché rispetta la pausa.
    - Dopo la pausa prende il destinatario con `seq` più basso.
    - Su una campagna in pausa dà `busy`.
    - I conteggi tornano giusti.
  - **Spostamento da GHL.**
    - Con la campagna GHL attiva viene rifiutato (`not_paused`).
    - Con la campagna in pausa dà `added 3, moved 4, invalid 1`: i due contatti con lo stesso numero diventano un solo
      destinatario.
    - Il numero fisso resta in coda in GHL, il contatto già inviato al CRM non viene toccato e i dati del contatto
      passano alla nuova campagna.
- Come tornare indietro: le tabelle e le funzioni sono nuove e il codice precedente non le usa, quindi si possono
  lasciare dove sono. La colonna `campaign_id` ammette valori vuoti.

### Rilascio (Vercel, progetto `dashboard-smartai`, 2026-12-15)
- Commit e157814 "campagne dirette senza CRM (fase 3)", rilascio `dpl_3bWDRbPBMHkac7PHQFyMi3x6Netr`, stato READY.
- Prima del rilascio, in sola lettura: 0 campagne dirette e 0 destinatari. L'unica connessione era scollegata (dal
  2026-12-14), quindi il motore non poteva inviare nulla.
- Prove in produzione senza sessione:
  - risposta 401 da tutte queste rotte: `GET`/`POST /api/whatsapp-business/campaigns`, `GET`/`PATCH`/`POST
    .../campaigns/{id}`, `POST .../campaigns/{id}/imports`, `POST .../campaigns/move` e `GET
    /api/admin/whatsapp-business`;
  - `POST /api/whatsapp-business/tick` senza segreto risponde 401;
  - le pagine `/dashboard/campaigns`, `/dashboard/campaigns/diretta/{id}` e `/dashboard/admin/whatsapp-business`
    rispondono 200.
- Primo giro del lavoro `campaigns` alle 22:00:45 UTC: riuscito, con la nota "inviati 0, falliti 0, pause 0, errori 0,
  recuperati 0". Il giro dell'orologio è riuscito senza lavori falliti.
- Nei log del rilascio c'è un solo errore: il noto 401 di Retell in `/api/billing/sync-retell`, che esisteva già e non
  riguarda questa funzione.
- Nessun messaggio inviato e nessun template creato o eliminato su Meta.
- Come tornare indietro: promuovere il rilascio `dpl_DtcmVeznMzN6hfZgchtQ2YsFrxDM` (ca666e4). Le campagne dirette
  restano nel database ma nessuno le invia più.

## Prima di usarlo davvero

1. Ricollegare il numero +39 378 067 2167 dalla pagina WhatsApp Business. È scollegato dal 2026-12-14 19:21 UTC.
2. Attivare la ricezione degli eventi (A7 della fase 1). Il controllo di prontezza blocca il lancio finché la
   ricezione non è attiva, perché senza eventi non arrivano esiti, risposte e disiscrizioni.

## Prove dal vivo che restano a una persona

Queste prove richiedono una conferma esplicita perché mandano messaggi a telefoni veri, e ogni messaggio costa.

1. **Campagna di prova.** Creare una campagna con un template Utilità approvato e 2 o 3 numeri propri, pausa fissa di
   1 minuto, poi lanciarla. Verificare tre cose:
   - i messaggi partono solo dentro giorni e fascia (AC10);
   - tra un invio e l'altro passano 1–3 minuti (AC11);
   - l'esito passa a consegnato e poi letto entro 10 secondi dall'evento (AC29).
2. **Pausa e ripresa.** Mettere in pausa a metà: dopo la conferma non parte più nulla (AC17). Alla ripresa riparte dal
   contatto successivo (AC18).
3. **Risposta e disiscrizione.** Rispondere da uno dei telefoni: il contatto risulta "ha risposto" (AC30). Rispondere
   STOP: il contatto risulta "disiscritto" ed entra nella lista di esclusione (AC31).
4. **Pausa casuale.** Con una pausa tra 1 e 3 minuti, le distanze tra gli invii non sono tutte uguali (AC12).
5. **Separazione tra clienti.** Con due account di prova, il cliente A non legge e non modifica la campagna di B, né con
   l'interfaccia né chiamando la rotta con l'id di B (AC40).
6. **Spostamento di una vera campagna GHL** (per esempio una delle 2 ferme da agosto). Si fa solo se il cliente lo
   vuole: i contatti passano alla nuova campagna e nessuno dei due motori li invia due volte (AC28).

## Scostamenti dalla spec

- **AC38, limite di messaggistica.** Meta non documenta un codice d'errore specifico per il limite di messaggistica.
  Il motore quindi lo previene: conta i template inviati nelle 24 ore da tutti i numeri dello stesso account e li
  confronta con il livello del numero. Al limite, la campagna va in pausa automatica fino all'inizio della fascia del
  giorno di invio successivo, poi riparte da sola, e parte un avviso. Se un invio viene comunque rifiutato con un
  codice non previsto, finisce tra i fallimenti e le soglie d'errore (AC37) fermano la campagna.
- **CD18, percorso dei messaggi Marketing.** Gli invii usano la Cloud API normale e non la Marketing Messages API.
  Scadenza da tenere d'occhio: 2027-04-13.

## Criteri di accettazione

Legenda delle fonti di verifica:
- S = script `scripts/campaign-rules-check.ts`, 158 prove;
- E = prova del motore con un database finto, circa 60 casi, tenuta fuori dal repository perché compila il motore in
  una cartella temporanea;
- B = browser in locale con le rotte intercettate, senza Meta e senza database;
- D = database di produzione, in sola lettura o con prove annullate;
- C = lettura del codice;
- L = produzione.

| AC | Stato | Come |
|---|---|---|
| 1 | verificato (C, B) | numero: `activeOwnConnection`, solo numeri propri e attivi; template: `usableTemplate`, solo approvati e supportati dell'account del numero; nel browser si scelgono solo questi |
| 2 | verificato (C, B) | `importRecipients` scarta numeri non validi, doppioni nel file, già presenti ed esclusi; il riepilogo mostra ogni gruppo |
| 3 | verificato (C, B) | senza dichiarazione l'import vero è rifiutato; testo, data e autore restano sull'import |
| 4 | verificato (S, B) | variabili incomplete: voce bloccante e lancio impedito |
| 5 | verificato (B) | anteprima sui primi 3 contatti, con la riserva dove il dato manca |
| 6 | verificato (S, B) | tutte le voci richieste sono presenti |
| 7 | verificato (C, B) | voce bloccante: 409; ogni avviso va confermato e la conferma resta registrata sulla campagna |
| 8 | verificato (S, B) | costo con la data del listino, fine stimata, capacità giornaliera |
| 9 | verificato (C) | `startScheduled` alla prima ora utile del giro: attiva, oppure pausa automatica col motivo |
| 10 | verificato (S, E) / dal vivo | giorni e fascia nel fuso della campagna, cambio dell'ora legale compreso; prova 1 |
| 11 | verificato (S, E) / dal vivo | prossimo invio fissato alla presa in carico; orologio a 1 minuto; prova 1 |
| 12 | verificato (S) / dal vivo | `pickInterval` tra minimo e massimo; prova 4 |
| 13 | verificato (S, B, D) | rifiutata dalla validazione, segnalata nel browser, vincolo `>= 60` nel database |
| 14 | verificato (S, E) | limite raggiunto: prossimo invio all'inizio della fascia del giorno successivo |
| 15 | verificato (E) | campagna scaduta, coda "non inviati", nessun invio iniziato |
| 16 | verificato (C, E) | al più una presa in carico per campagna a ogni giro, e la successiva rispetta la pausa |
| 17 | verificato (C, D) / dal vivo | la presa in carico richiede una campagna attiva (`busy` se in pausa); prova 2 |
| 18 | verificato (C, B) / dal vivo | la ripresa rifà il controllo; se non passa, la campagna resta in pausa con le voci; prova 2 |
| 19 | verificato (C) | riparte da sola solo con `messaging_limit` |
| 20 | verificato (D) | vincolo unico sul numero; due contatti con lo stesso numero diventano uno nello spostamento |
| 21 | verificato (D, C) | seconda presa in carico `busy`; `SKIP LOCKED`; chiave di idempotenza unica per tentativo |
| 22 | verificato (E) | interrotto prima del messaggio: torna in coda |
| 23 | verificato (E) | esito incerto mai ritentato; lo stato che arriva da Meta lo aggiorna |
| 24 | verificato (E) | ritentativi dopo 5 e 30 minuti, poi fallito |
| 25 | verificato (D, C) | RLS senza regole, funzioni non eseguibili dal browser, nessuna rotta modifica gli esiti |
| 26 | verificato (C, D) | tabelle separate; lo scheduler GHL prende in carico solo `queued` di `campaign_contacts` |
| 27 | verificato (C) | il motore legge solo `whatsapp_cloud_campaigns`; il percorso GHL è invariato (aggiunti solo il segno "Tramite CRM" e la cifra "Spostati") |
| 28 | verificato (D, B) / dal vivo | spostamento atomico, rifiutato se la campagna GHL è attiva, nuova campagna in bozza; prova 6 |
| 29 | verificato (E) / dal vivo | esito copiato dal messaggio, mai all'indietro; tempo da misurare: prova 1 |
| 30 | verificato (E) / dal vivo | "ha risposto" con la data della prima risposta; prova 3 |
| 31 | verificato (E) / dal vivo | STOP: "disiscritto" ed esclusione; prova 3 |
| 32 | verificato (E) | escluso al proprio turno, col motivo |
| 33 | verificato (B) | 10 conteggi, motivi di fallimento e di esclusione, messaggi a pagamento, inviati oggi, prossimo invio, fine stimata |
| 34 | verificato (B, E) | motivo in italiano con il codice di Meta tra parentesi |
| 35 | verificato (E) | template non approvato: pausa automatica al primo tentativo, con motivo, rimedio e avviso |
| 36 | verificato (E) | numero, pagamento (131042), invii disattivati, ricezione: pausa automatica |
| 37 | verificato (S, E) | soglie del 30%, 5 fallimenti consecutivi, 3 esiti incerti consecutivi |
| 38 | verificato con scostamento (E, C) | prevenuto contando i messaggi; vedi Scostamenti |
| 39 | verificato (C, B) | avviso al cliente e all'amministratore; motivo, rimedio e ripresa visibili nella pagina e nella tabella admin |
| 40 | verificato (C, L) / dal vivo | ogni lettura filtrata per utente; senza sessione 401; prova 5 con due account |
| 41 | verificato (L) | `tick` senza segreto: 401 |
| 42 | verificato (B, L) | tabella admin con cliente, numero, stato, ultimo invio, errori nelle 24 ore e motivo; ultimo giro del motore |
| 43 | verificato (S, C) | nota "perché non invia"; motore fermo da oltre 30 minuti: avviso all'amministratore |
