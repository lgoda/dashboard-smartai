# Modifiche live — WhatsApp diretto, studio dei template

Ogni modifica a piattaforme live (database, Meta, n8n, Vercel) si annota qui: cosa, perché, come è stata verificata,
come si torna indietro. Le prove che creano o eliminano template su Meta, o che mandano messaggi a telefoni veri,
spettano a una persona (politica di pubblicazione: umana).

## Modifiche applicate

### Migrazione `whatsapp_templates` (progetto `rtsflvbigkwgxrballvq`, 2026-12-14 13:02 UTC)
- Testo identico al file `20261214000000_whatsapp_templates.sql`: tabelle `whatsapp_cloud_templates` (registro,
  famiglie e versioni) e `whatsapp_cloud_template_accounts` (stato dell'allineamento per account WhatsApp), indici unici
  su nome per account e lingua e su id di Meta, trigger di `updated_at`.
- Verifica in sola lettura: RLS attiva su entrambe, nessuna regola, quindi `anon` e `authenticated` non leggono né
  scrivono righe (AC39); bucket `whatsapp-media` privato e senza regole, quindi i file d'esempio si leggono solo dal
  server con link firmati (AC40). Registro vuoto prima del rilascio.
- Ritorno indietro: le tabelle sono nuove e il codice precedente non le usa; si possono lasciare.

### Rilascio
- Commit e rilascio di produzione: vedi la sezione "Rilascio" più sotto.

### Server di sviluppo locale (non è una piattaforma live)
- Fermato un `next dev` orfano (PID 31720, avviato il 12/12, terminale padre chiuso) che non rispondeva da giorni e
  consumava CPU. Si riavvia con `npm run dev`.

## Prove dal vivo che restano a una persona

Richiedono conferma esplicita perché creano o eliminano template sull'account WhatsApp dell'azienda collegata
(+39 378 067 2167) o mandano messaggi a telefoni veri. Ogni prova costa come un messaggio.

1. Creare un template Utilità da un modello di partenza e premere "Manda a Meta": su WhatsApp Manager compare con lo
   stesso testo ed esempi, nello studio è "In revisione" (AC16); l'esito arriva entro 5 minuti con un avviso (AC17).
2. Se rifiutato: correggerlo e rimandarlo, stesso nome su Meta (AC25).
3. Approvato: "Prova questo template" verso un proprio numero; il riquadro mostra consegnato e letto (AC29); con file
   nell'intestazione e link variabile, il telefono riceve il file e il link completo (AC33).
4. Nuova versione di un approvato: dopo l'approvazione la precedente sparisce da Meta (AC24).
5. Eliminare un template di prova: sparisce da Meta e dall'elenco (AC28).
6. Marketing spento sulla Cloud API dell'account: l'errore 131063 si legge in italiano (AC37). Solo se capita.

## Criteri di accettazione

Legenda: S = script `scripts/template-rules-check.ts` (150 prove), B = browser in locale con le rotte intercettate
(nessuna chiamata a Meta né al database), C = lettura del codice, D = database in sola lettura, L = produzione.

| AC | Stato | Come |
|---|---|---|
| 1 | verificato (B) | elenco per stato con categoria, lingua, qualità, "Creato fuori dalla dashboard", "Non supportato", ultimo controllo; in produzione dopo il primo allineamento (L, sotto) |
| 2 | verificato (C) | registro per `waba_id`; la rotta prende l'account dalla connessione dell'utente |
| 3 | verificato (S, L) | `reconcile`: nuovi adottati, modificati aggiornati, spariti segnati eliminati; giro ogni 15 minuti nell'orologio |
| 4 | verificato (B) | 231/250 evidenziato con l'invito a eliminare |
| 5 | verificato (B) | anteprima aggiornata a ogni tasto, grassetto dalla barra, file e pulsanti |
| 6 | verificato (S, B) | variabile in testa e in coda, rapporto parole/variabili; "Manda a Meta" disattivato |
| 7 | verificato (S) | intestazione e piè di pagina |
| 8 | verificato (S, B) | problemi sul pulsante; aggiunta impedita oltre i limiti; due gruppi in `orderedButtons` |
| 9 | verificato (S, B) | esempio, riserva, nome; i template creati altrove ora hanno nomi di sole lettere (`link_a`) |
| 10 | verificato (S) | `technicalName`, `nextFreeName`, `versionName`; italiano come `it` |
| 11 | verificato (S, C) | tipo e dimensione nel browser e di nuovo sul server dopo il caricamento; file non adatto all'intestazione scelta non vale (`mediaFits`) |
| 12 | verificato (B, C) | conferma con "Aggiungi il pulsante" / "Manda comunque"; il server la chiede di nuovo |
| 13 | verificato (S, B) | avvisi non bloccanti, con il costo delle due categorie |
| 14 | verificato (C, B) | `saveDraft` non chiama Meta; nel browser parte solo il PATCH |
| 15 | verificato (B, C) | avviso con "Ricarica" e "Salva le mie modifiche"; il server salva solo se `updated_at` coincide |
| 16 | da provare dal vivo | prova 1 |
| 17 | verificato (S) / dal vivo | stati e avvisi in `reconcile`; la pagina rilegge ogni 30 s in revisione; prova 1 |
| 18 | verificato (S) | pausa, disattivazione, categoria cambiata o preannunciata, qualità: aggiornamento e avviso |
| 19 | verificato (B) / L | "Aggiorna ora" rilegge da Meta |
| 20 | verificato (C) | `templateErrorText`: sottocodici in italiano, mai il testo di Meta; la riga resta bozza |
| 21 | verificato (C) | su 2388024 cerca per nome e adotta se i componenti coincidono |
| 22 | verificato (C) | tetto controllato prima di chiamare Meta |
| 23 | verificato (B, C) | blocco "Crea una nuova versione"; l'approvata resta inviabile finché la nuova non è approvata |
| 24 | verificato (S) / dal vivo | sostituzione nella famiglia e cancellazione su Meta ritentata a ogni giro; prova 4 |
| 25 | verificato (C) / dal vivo | `POST /{template-id}` con lo stesso nome; prova 2 |
| 26 | verificato (C) | `editBlock` in revisione, con "Duplica" |
| 27 | verificato (C) | nuova famiglia, titolo "(copia)", file copiato |
| 28 | verificato (C) / dal vivo | conferma nel browser, `DELETE` su Meta, disattivati non eliminabili; prova 5 |
| 29 | verificato (B) / dal vivo | costo con la data del listino, corpo della richiesta con chiave di idempotenza, stato aggiornato; prova 3 |
| 30 | verificato (C) | blocco "numero collegato stesso" prima di Meta (fase 1) |
| 31 | verificato (C) | 10 prove all'ora, con l'ora da cui riprovare |
| 32 | verificato (B) | nel registro, a finestra chiusa: solo approvati e supportati, nome precompilato, riserva come segnaposto |
| 33 | verificato (S) / dal vivo | componenti d'invio con file, link codificato, dato "STOP" della disiscrizione; prova 3 |
| 34 | verificato (S) | la scritta del pulsante e "STOP" disiscrivono con origine pulsante |
| 35 | verificato (C) | stato letto da Meta al momento dell'invio |
| 36 | verificato (B) | il registro mostra "Template «nome» · categoria" e il testo inviato |
| 37 | verificato (S) | motivo di 131063 in italiano; prova 6 solo se capita |
| 38 | verificato (C, L) | ogni rotta lega il template all'account della connessione dell'utente; senza sessione 401 |
| 39 | verificato (D) | RLS senza regole |
| 40 | verificato (D, C) | bucket privato; link firmati di 5 minuti per vedere, 24 ore per inviare |
| 41 | verificato (S, B) | i 9 modelli superano tutti i controlli; "Promozione" apre una bozza pronta |
| 42 | verificato (C) | colonna "Template" nella tabella admin: conteggio sul tetto, stati, rifiuti a 30 giorni, ultimo allineamento |
