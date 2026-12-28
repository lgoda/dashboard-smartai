# Modifiche live — WhatsApp diretto, casella delle conversazioni

Qui si annota ogni modifica fatta su una piattaforma live (database, Meta, n8n, Vercel): cosa è cambiato, perché, come
è stato verificato e come si torna indietro. Mandare messaggi a telefoni veri spetta a una persona.

## Modifiche applicate

### Migrazione `whatsapp_conversations` (progetto `rtsflvbigkwgxrballvq`)
- Stato: applicata il 2026-12-28 alle 22:42 UTC con il connettore Supabase (versione registrata `20261228224240`),
  prima del rilascio del codice.
- Prima di applicarla: 2 messaggi in archivio, 1 coppia numero e contatto, nessuna tabella delle conversazioni; tutte
  le colonne usate da trigger e funzione presenti in produzione.
- Verifica dopo:
  - RLS attiva e nessuna regola sulla nuova tabella;
  - i tre trigger presenti su `whatsapp_cloud_messages`;
  - la funzione eseguibile da `service_role`, non da `anon` né da `authenticated`;
  - 1 conversazione per 1 coppia, con l'ultimo messaggio giusto e 0 non letti;
  - gli avvisi di sicurezza di Supabase sulla nuova tabella sono gli stessi delle altre `whatsapp_cloud_*` (RLS senza
    regole, visibile nello schema GraphQL); nessun avviso sulle nuove funzioni.
- Il testo è quello del file `20261228000000_whatsapp_conversations.sql`. Crea:
  - la tabella `whatsapp_cloud_conversations` (una riga per numero e contatto), con RLS attiva e nessuna regola;
  - l'indice `whatsapp_cloud_messages_conversation_idx`;
  - tre trigger su `whatsapp_cloud_messages` che tengono allineata la conversazione a ogni inserimento, modifica e
    cancellazione;
  - il riempimento iniziale dai messaggi già presenti, con i non letti a zero;
  - la funzione `whatsapp_cloud_conversation_list`, eseguibile solo da `service_role`.
- Come tornare indietro: il codice precedente non usa né la tabella né la funzione. I trigger invece girano a ogni
  messaggio; per toglierli, uno per istruzione:
  ```sql
  DROP TRIGGER whatsapp_cloud_conversation_insert ON whatsapp_cloud_messages;
  DROP TRIGGER whatsapp_cloud_conversation_update ON whatsapp_cloud_messages;
  DROP TRIGGER whatsapp_cloud_conversation_delete ON whatsapp_cloud_messages;
  ```

### Rilascio del codice su Vercel
- Commit 81d96a9 pushato su `main` dopo la migrazione. Rilascio di produzione `dpl_6jB3mNK8yERpUANXpvJz8NEjasfh`,
  pronto e associato a `dashboard.digital-smartservice.com`.
- Verifica dopo, senza sessione:
  - `GET` e `POST /api/whatsapp-business/conversations`, `GET .../conversations?countOnly=1`,
    `GET .../conversations/messages` e `GET .../conversations/sync` rispondono 401, anche con un token falso;
  - la pagina `/dashboard/whatsapp-business/conversazioni` risponde 200.
- Log del nuovo rilascio: nessun errore delle rotte nuove. Gli unici errori sono di `/api/billing/sync-retell`
  ("Retell API 401: Invalid API Key"), già presenti sul rilascio precedente (356 nelle 6 ore prima) e estranei a
  questa fase.
- Come tornare indietro: promuovere di nuovo il rilascio precedente `dpl_6gGHFuErzAEKd7WyfHG9WQC13KvH` (commit
  d258811). La migrazione può restare: il codice precedente non la usa.

## Prove fatte prima del rilascio

- **Database locale** (Postgres 18 in Docker, con le migrazioni del progetto e piccoli sostituti di `auth` e
  `storage`): 30 controlli superati su trigger, elenco, filtri, ricerca, paginazione, cancellazione, riempimento
  iniziale, separazione tra clienti e permessi.
- **Tempi** con 2.000 conversazioni e 200.000 messaggi:
  - prima pagina 6 ms, filtro "non lette" 4 ms, cambiamenti 22 ms;
  - ricerca di una parola comune 2 ms, di una rara 231 ms, di una assente 194 ms, di un numero 275 ms.
- **Regole pure**: `npx tsx scripts/conversation-rules-check.ts`, 60 prove (allegati, tipo vero del file, conteggio
  del mese, cursore, evidenza della ricerca, reazioni, etichette, ordine).
- **Browser in locale** con una sessione finta e le rotte intercettate, senza Meta e senza database. Verificati:
  - elenco, ordine, filtri e ricerca con evidenza;
  - apertura con conferma di lettura e contatore del menu;
  - messaggi precedenti e arrivo di messaggi e stati entro 3 secondi;
  - risposta, allegati rifiutati e accettati, finestra chiusa con template;
  - scheda del contatto: nome, tag, disiscrizione;
  - "Segna non letta", eliminazione, nuova conversazione;
  - filtro per campagna, avviso di aggiornamento interrotto;
  - pagina a 390 e a 1280 pixel, senza scorrimento orizzontale.
- **Difetti trovati nel browser e corretti prima del commit**:
  - la sincronizzazione cancellava il testo trovato dalla ricerca;
  - "Segna non letta" poteva essere annullata da una sincronizzazione arrivata mentre la conversazione si chiudeva;
  - su telefono il nome del contatto spariva dall'intestazione;
  - il pulsante fisso dell'assistente copriva il contatore dei caratteri.

## Prove dal vivo che restano a una persona

Servono un numero collegato (oggi l'unico è scollegato) e una conferma esplicita, perché mandano messaggi veri.

1. **Messaggio in arrivo e risposta.** Dal proprio telefono scrivere al numero. Verificare:
   - la conversazione compare entro 5 secondi (AC5);
   - la risposta dalla dashboard arriva sul telefono e il suo stato passa a consegnato e letto (AC4, AC13);
   - sul telefono compaiono le spunte blu sul messaggio letto dalla dashboard (AC22).
2. **Messaggio scritto dal telefono del numero** (coesistenza): compare con l'etichetta "Dal telefono" e non cambia il
   tempo residuo (AC7, AC12).
3. **Allegati.** Inviare una foto JPEG e un PDF: arrivano al telefono (AC16).
4. **Template a finestra chiusa.** Su un contatto fuori finestra, mandare un template approvato (AC14).
5. **Separazione tra clienti.** Con due account di prova, A non legge le conversazioni di B, neanche chiamando le rotte
   con gli identificativi di B (AC23).

## Limiti noti

- I file caricati per un allegato e poi non inviati restano nella cartella `{utente}/out/` del bucket: nessuno li
  pulisce.
- Per togliere una disiscrizione si passa dalla lista di esclusione, che chiede le conferme della fase 1.
- L'eliminazione di una conversazione resta registrata come riga di log, come la cancellazione di un contatto.

## Scostamenti dalla spec

- **AC24, aggiornamento in tempo reale.** Niente Supabase Realtime: la pagina chiede i cambiamenti ogni 3 secondi
  mentre è visibile (decisione CV2). Ogni richiesta passa dal server, che legge solo i numeri del cliente.
- **AC2, oltre 1.000 conversazioni.** Misurato sul database locale, non in produzione.

## Criteri di accettazione

Legenda: S = script delle regole; D = database locale; B = browser con le rotte intercettate; C = lettura del codice;
L = produzione.

| AC | Stato | Come |
|---|---|---|
| 1 | verificato (D, B) | ordine per ultimo messaggio; nome o numero, anteprima, ora, non letti |
| 2 | verificato (D, B) | prima pagina in 6 ms su 2.000 conversazioni; le altre scorrendo |
| 3 | verificato (B) | lettura all'apertura, elenco e contatore del menu azzerati |
| 4 | verificato (B) / dal vivo | lo stato cambia alla sincronizzazione successiva; prova 1 |
| 5 | verificato (B) / dal vivo | conversazione aperta: messaggio entro 3 secondi e letto; chiusa: sale in cima con il non letto; prova 1 |
| 6 | verificato (D, S, B) | testo, nome e numero; `%` e `_` letterali; punto trovato in evidenza |
| 7 | verificato (B) / dal vivo | etichetta "Dal telefono"; prova 2 |
| 8 | verificato (D, B) | segno "Cronologia" e separatore; non conta tra i non letti |
| 9 | verificato (B) | tempo che resta e testo libero |
| 10 | verificato (B) | testo libero disattivato e template proposto, anche per chi non ha mai scritto |
| 11 | verificato (C) | il tempo si ricalcola ogni 15 secondi; allo scadere il campo diventa la scelta del template |
| 12 | verificato (D) / dal vivo | solo un messaggio del contatto aggiorna `last_inbound_at`; prova 2 |
| 13 | verificato (B) / dal vivo | compare subito, campo svuotato, stato aggiornato; prova 1 |
| 14 | verificato (B, C) / dal vivo | riquadro dei template della fase 2, con anteprima e costo; prova 4 |
| 15 | verificato (C, B) | stessa chiave di idempotenza e stesso file a ogni ripetizione del tentativo |
| 16 | verificato (S, B) / dal vivo | tipo e dimensione controllati nel browser e di nuovo sul server dai primi byte; prova 3 |
| 17 | verificato (C) | motivo in italiano di `metaErrors`; per l'esito incerto, il consiglio di controllare prima di riprovare |
| 18 | verificato (B) | nome della campagna sul messaggio con il collegamento; filtro per campagna |
| 19 | verificato (D, B) | "Vedi le risposte" apre la casella con le sole risposte a quella campagna |
| 20 | verificato (B) | nome e tag salvati e visibili nell'elenco; disiscrizione con conferma |
| 21 | verificato (B) | messaggi liberi del mese su 1.000; oltre la soglia, avviso con il costo |
| 22 | verificato (C) / dal vivo | `status: read` a Meta sull'ultimo messaggio ricevuto; prova 1 |
| 23 | verificato (D, C, L) / dal vivo | ogni rotta controlla utente e numero; la funzione filtra per utente; in produzione 401 senza sessione; prova 5 |
| 24 | verificato con scostamento (C) | nessun canale in tempo reale; vedi Scostamenti |
| 25 | verificato (C) | indirizzi firmati di 10 minuti, creati dal server solo per i media del cliente |
| 26 | verificato (C) | nessuna vista per l'amministratore legge il testo delle conversazioni |
| 27 | verificato (D, B) | messaggi, file ed eventi grezzi del contatto cancellati; riga di log; WhatsApp non toccato |
| 28 | verificato (B) | avviso dopo 2 errori; al ritorno rilegge i cambiamenti dal cursore, senza doppioni |
