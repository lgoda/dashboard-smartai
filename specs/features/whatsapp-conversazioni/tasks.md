# Tasks: WhatsApp diretto — Conversazioni (fase 4 di 5)
<!-- spec: specs/features/whatsapp-conversazioni/spec.md -->
<!-- plan: specs/features/whatsapp-conversazioni/plan.md -->
<!-- created: 2026-12-28 -->

## Critical path
T01 → T02 → T03 → T05 → T06 → T08 → T09

## Tasks

### T01 — Migrazione conversazioni
- Domain: data
- Depends on: —
- Parallel: no
- Validation: prove in transazione annullata: inserimento crea la conversazione, i non letti contano solo i messaggi
  veri del contatto, finestra, cancellazione ricalcola o elimina, elenco con filtri e ricerca.

### T02 — Libreria delle conversazioni
- Domain: backend
- Depends on: T01
- Parallel: no
- Validation: elenco, sincronizzazione con sovrapposizione, lettura con conferma a Meta, non letta, eliminazione,
  avvio, contatori; tsc pulito.

### T03 — Rotte delle conversazioni
- Domain: backend
- Depends on: T02
- Parallel: no
- Validation: 401 senza sessione, 404 su numero o contatto altrui.

### T04 — Allegati in uscita
- Domain: backend
- Depends on: T02
- Parallel: yes
- Validation: tipo e dimensione rifiutati prima del caricamento, percorso altrui rifiutato, invio solo a finestra aperta.

### T05 — Casella: elenco e conversazione
- Domain: frontend
- Depends on: T03
- Parallel: no
- Validation: elenco, filtri, ricerca, conversazione con stati, aggiornamento ogni 3 s, avviso di interruzione.

### T06 — Casella: risposta, template, allegati, scheda contatto
- Domain: frontend
- Depends on: T04, T05
- Parallel: no
- Validation: tempo residuo che scade da solo, template a finestra chiusa, allegato, contatto modificabile.

### T07 — Menu e collegamenti
- Domain: frontend
- Depends on: T05
- Parallel: yes
- Validation: voce "Conversazioni" con non letti, "Vedi le risposte" dalla campagna, collegamento dal numero.

### T08 — Prove
- Domain: testing
- Depends on: T06, T07
- Parallel: no
- Validation: funzioni pure, browser con risposte simulate a 1280 e 390 px, tsc e lint.

### T09 — Rilascio
- Domain: devops
- Depends on: T08
- Parallel: no
- Validation: migrazione applicata, rilascio READY, rotte 401 senza sessione, `live-changes.md`.
