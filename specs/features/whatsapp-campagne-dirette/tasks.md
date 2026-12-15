# Tasks: WhatsApp diretto — Campagne dirette (fase 3 di 5)
<!-- spec: specs/features/whatsapp-campagne-dirette/spec.md -->
<!-- plan: specs/features/whatsapp-campagne-dirette/plan.md -->
<!-- created: 2026-12-15 -->

## Critical path
T01 → T02 → T07 → T08 → T10 → T12 → T14 → T15 → T16

## Tasks

### T01 — Migrazione delle campagne dirette
- Domain: data
- Depends on: —
- Parallel: yes
- Validation: file `20261215000000_whatsapp_campaigns.sql` con tre tabelle, colonna `campaign_id` sui messaggi, tre
  funzioni server-only, `moved` ammesso in `campaign_contacts`.

### T02 — Applicazione della migrazione e verifica
- Domain: data
- Depends on: T01
- Parallel: no
- Validation:
  - tabelle e funzioni presenti;
  - lettura con la chiave pubblica: zero righe; scrittura rifiutata;
  - `has_function_privilege` falso per anon e authenticated;
  - advisor senza novità impreviste.

### T03 — Tempi (`campaignSchedule.ts`)
- Domain: backend
- Depends on: —
- Parallel: yes
- Validation: casi dello script per fasce, fusi, cambio d'ora, prossima apertura, pausa casuale, stima di fine.

### T04 — Classi d'errore (`campaignErrors.ts`)
- Domain: backend
- Depends on: —
- Parallel: yes
- Validation: ogni riga della tabella di CD6 ha un caso nello script.

### T05 — Valori e soglie (`campaignValues.ts`, `campaignThresholds.ts`)
- Domain: backend
- Depends on: —
- Parallel: yes
- Validation:
  - riserva usata quando il dato manca;
  - dati mancanti segnalati;
  - le tre soglie ai bordi.

### T06 — Prontezza (`campaignReadiness.ts`)
- Domain: backend
- Depends on: T03
- Parallel: no
- Validation: script con un caso per ogni voce bloccante e di avviso di Assumption 11; costo e data di fine.

### T07 — Lettura e cambi di stato (`campaigns.ts`)
- Domain: backend
- Depends on: T02, T06
- Parallel: no
- Validation:
  - lancio, pausa, ripresa, eliminazione, riapertura e pausa automatica rispettano gli stati ammessi;
  - avvisi aperti e chiusi.

### T08 — Motore (`campaignEngine.ts`, lavoro `campaigns` in `tick.ts`)
- Domain: backend
- Depends on: T04, T05, T07
- Parallel: no
- Validation: lo script con stub verifica:
  - un invio per giro;
  - recupero degli arresti a metà;
  - ritentativi con chiave nuova;
  - errori che fermano senza consumare;
  - completamento, scadenza, programmata.

### T09 — Agganci agli eventi e protezioni
- Domain: backend
- Depends on: T07
- Parallel: yes
- Validation:
  - stato del destinatario da uno stato di Meta;
  - 131049 tardivo rimesso in coda una volta;
  - risposta e disiscrizione attribuite entro 7 giorni;
  - template in uso non eliminabile;
  - contatto cancellato tolto dalle code.

### T10 — Rotte delle campagne
- Domain: backend
- Depends on: T07
- Parallel: no
- Validation: 401 senza sessione, 404 con id altrui, 400 su tempi non validi, flusso creazione → modifica → prontezza
  in locale.

### T11 — Import e spostamento da GHL
- Domain: backend
- Depends on: T07
- Parallel: yes
- Validation:
  - prova senza inserimento;
  - import con consenso registrato;
  - doppioni su tutta la campagna;
  - esclusi contati;
  - spostamento atomico con `moved`.

### T12 — Interfaccia: elenco e creazione
- Domain: frontend
- Depends on: T10
- Parallel: no
- Validation: elenco con entrambi i canali; "WhatsApp diretto" crea e apre la pagina.

### T13 — Interfaccia: pagina della campagna diretta
- Domain: frontend
- Depends on: T10, T11
- Parallel: no
- Validation: le sezioni messaggio, contatti, tempi, lancio ed esiti nel browser con rotte simulate; 390 px senza
  scorrimento.

### T14 — Spostamento da GHL e vista amministratore (interfaccia)
- Domain: frontend
- Depends on: T11, T13
- Parallel: no
- Validation: pulsante sulla campagna GHL in pausa; tabella admin con stato, ultimo invio, errori e motivo.

### T15 — Migrazione in produzione e rilascio
- Domain: devops
- Depends on: T02, T08, T09, T10, T11, T12, T13, T14
- Parallel: no
- Validation:
  - commit e push;
  - rilascio READY;
  - rotte nuove 401 senza sessione;
  - pagine 200;
  - lavoro `campaigns` riuscito nell'elenco dei lavori.

### T16 — Chiusura
- Domain: testing
- Depends on: T15
- Parallel: no
- Validation: `live-changes.md` con i 43 criteri e il loro esito; memoria aggiornata.
