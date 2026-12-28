# Plan: WhatsApp diretto — Conversazioni (fase 4 di 5)
<!-- spec: specs/features/whatsapp-conversazioni/spec.md -->
<!-- created: 2026-12-28 -->

## Architecture notes

La casella si appoggia all'archivio della fase 1 (`whatsapp_cloud_messages`, contatti, media, invio unico in
`send.ts`). Non cambia chi parla con Meta: invii, conferme di lettura e caricamento dei file passano dal server.

Decisioni:
- CV1. Una conversazione è (numero, contatto), come da spec. Una tabella `whatsapp_cloud_conversations` tenuta
  allineata da trigger sui messaggi (inserimento, modifica, cancellazione): ultimo messaggio, ultimo messaggio vero
  del contatto (finestra), non letti, ultima campagna, `changed_at`. Così l'elenco con più di 1.000 conversazioni è una
  lettura su indice, non un raggruppamento dei messaggi.
- CV2. Aggiornamento "in tempo reale" con interrogazioni ogni 3 secondi a pagina visibile, sospese a scheda nascosta e
  riallineate al ritorno. Scartato Realtime di Supabase: chiederebbe policy di lettura e la pubblicazione su tabelle
  che per scelta della fase 1 legge solo il server; ai volumi attuali (un operatore per account) 3 secondi bastano
  per AC4/AC5 (entro 5 s) e una richiesta leggera costa poco.
- CV3. Riallineamento senza perdite: il cursore è l'ora dell'ultimo cambiamento visto meno 10 secondi; il browser fonde
  per id. Una transazione che si chiude in ritardo rientra nella sovrapposizione, un doppione si fonde (AC28).
- CV4. Elenco, filtri (non letti, finestra aperta, campagna, risposte a una campagna, disiscritti) e ricerca (nome,
  numero, testo) in una sola funzione SQL, a pagine per (ultimo messaggio, id).
- CV5. Allegati in uscita: il browser carica il file nel bucket privato con un indirizzo firmato di caricamento
  (Vercel non accetta corpi oltre 4,5 MB, il PDF arriva a 16 MB), il server lo controlla (tipo dai primi byte,
  dimensione), lo carica su Meta e invia. Il file resta nel bucket come media del messaggio.
- CV6. Aprire una conversazione con messaggi non letti segna letti nella dashboard e manda a Meta la conferma di
  lettura dell'ultimo messaggio del contatto (spec, domanda aperta 1: in mancanza di risposta, sì). Un errore di Meta
  non blocca la lettura.
- CV7. Non letti: contano solo i messaggi veri del contatto (non cronologia, non reazioni). "Segna come non letta"
  porta il contatore ad almeno 1.
- CV8. Messaggi liberi del mese: messaggi in uscita non template inviati dalla dashboard (dashboard, sistema, prova,
  IA) nel mese UTC sul numero, contro i 1.000 gratuiti; oltre, avviso col costo prima dell'invio.
- CV9. Eliminare una conversazione: file del bucket, messaggi (i media seguono in cascata), riga della conversazione;
  traccia nel log come la cancellazione di un contatto della fase 1.
- CV10. Pagina `/dashboard/whatsapp-business/conversazioni`, stato nell'indirizzo (`n` numero, `c` contatto,
  `campagna`, `risposte`). Voce "Conversazioni" nel menu WhatsApp con i non letti. Il registro attività resta.

## Data model notes

- `whatsapp_cloud_conversations`: id, user_id, connection_id, contact_id (UNIQUE con connection_id), last_message_id,
  last_message_at, last_inbound_at, unread_count, last_read_at, campaign_id, changed_at, created_at. RLS attiva,
  nessuna policy. Indici: (connection_id, last_message_at DESC, id DESC), (connection_id, changed_at), user_id.
- Trigger su `whatsapp_cloud_messages`: AFTER INSERT (crea o aggiorna), AFTER UPDATE (tocca `changed_at`),
  AFTER DELETE (ricalcola l'ultimo messaggio o elimina la conversazione rimasta vuota).
- Riempimento iniziale dai messaggi esistenti nella migrazione.
- Funzione `whatsapp_cloud_conversation_list(...)` solo per il ruolo di servizio.

## Phases

### Phase 1 — Dati
- Scope: tabella, trigger, riempimento, funzione dell'elenco.
- Deliverables: `supabase/migrations/20261228000000_whatsapp_conversations.sql`.
- Quality gate: prove SQL in transazione annullata (trigger, non letti, finestra, ricerca, filtri, cancellazione).
- Estimated complexity: M

### Phase 2 — Server
- Scope: libreria `conversations.ts` (elenco, sincronizzazione, lettura con conferma a Meta, non letta, eliminazione,
  avvio, contatori), allegati in uscita in `send.ts`, rotte.
- Deliverables: `src/app/lib/whatsappCloud/conversations*.ts`, `outgoingMedia.ts`, rotte sotto
  `/api/whatsapp-business/conversations`.
- Quality gate: tsc senza errori nuovi, prove delle funzioni pure, rotte rifiutano senza sessione e su numeri altrui.
- Estimated complexity: L

### Phase 3 — Interfaccia
- Scope: casella (elenco, filtri, ricerca, conversazione, risposta, template, allegati, media, scheda contatto),
  voce di menu, "Vedi le risposte" sulla campagna.
- Deliverables: pagina e componenti in `src/app/dashboard/whatsapp-business/conversazioni/`.
- Quality gate: prova nel browser con risposte simulate, a 1280 e 390 px.
- Estimated complexity: L

### Phase 4 — Rilascio
- Scope: migrazione in produzione, rilascio, verifiche senza messaggi veri.
- Deliverables: `live-changes.md`.
- Quality gate: rilascio READY, rotte 401 senza sessione, lavori dell'orologio regolari.
- Estimated complexity: S

## Risks
- Trigger su ogni modifica dei messaggi: un errore nel trigger blocca l'archivio. Mitigazione: trigger semplici, prove
  in transazione annullata prima dell'applicazione.
- Conferma di lettura e telefono (spec, assunzione 18): non provabile senza un numero vero; resta tra le prove dal vivo.
- Ricerca sul testo senza indice dedicato: scansione dei messaggi del numero; sotto i 2 secondi fino a centinaia di
  migliaia di messaggi. Se non bastasse, indice trigrammi.

## Assumptions
1. Un operatore per account (spec): nessun blocco tra due operatori.
2. Prezzo dei messaggi liberi oltre i 1.000 gratuiti: 0,0248 € (spec, assunzione 12).
3. Meta accetta il caricamento dei media su `/{phone_number_id}/media` con il token della connessione.

## Quality gates
- Prove SQL: tutte superate in transazione annullata.
- Tipi: `npx tsc --noEmit` senza errori nuovi.
- Lint: nessun errore nei file nuovi.
- Browser: flussi principali con risposte simulate, nessuno scorrimento orizzontale a 390 px.
- Produzione: rotte nuove 401 senza sessione, nessun errore nuovo nei log.
