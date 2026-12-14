# Tasks: WhatsApp diretto — Studio dei template (fase 2 di 5)
<!-- spec: specs/features/whatsapp-template-studio/spec.md -->
<!-- plan: specs/features/whatsapp-template-studio/plan.md -->
<!-- created: 2026-12-14 -->

## Critical path
T01 → T02 → T05 → T06 → T07 → T08 → T12 → T13 → T15 → T16

## Tasks

### T01 — Migrazione dei template
- Domain: data
- Depends on: —
- Parallel: yes
- Validation:
  - `supabase/migrations/20261214000000_whatsapp_templates.sql` crea `whatsapp_cloud_templates` e
    `whatsapp_cloud_template_accounts` con vincoli e indici del piano, RLS attiva e nessuna policy;
  - la migrazione si può rieseguire senza errori.

### T02 — Migrazione applicata e verificata
- Domain: data
- Depends on: T01
- Parallel: no
- Validation:
  - migrazione applicata in produzione con testo identico al file;
  - tabelle rilette con colonne e vincoli;
  - con la chiave pubblica lettura e scrittura rifiutate;
  - advisor di sicurezza senza novità oltre "RLS senza policy".

### T03 — Listino dei prezzi
- Domain: backend
- Depends on: —
- Parallel: yes
- Validation: `pricing.ts` dà la tariffa italiana per categoria e la data di validità; la stima per 1 messaggio
  Marketing vale 0,0658 € e per Utilità 0,0248 €.

### T04 — Regole dei template (modulo puro)
- Domain: backend
- Skills: messaging
- Depends on: —
- Parallel: yes
- Validation: lo script `scripts/template-rules-check.ts` ha un caso giusto e uno sbagliato per ogni controllo di
  AC6-AC13: corpo, intestazione, piè di pagina, pulsanti con gruppi e limiti, variabili, nome, file, avvisi
  Marketing e Utilità. Tutti passano.

### T05 — Modello del contenuto e nome tecnico (modulo puro)
- Domain: backend
- Skills: messaging, integrations
- Depends on: T04
- Parallel: no
- Validation: lo script di prova verifica:
  - richiesta di creazione con formato a variabili con nome, esempi, gruppi di pulsanti e `{{1}}` nell'indirizzo;
  - andata e ritorno contenuto → componenti → contenuto senza perdite;
  - componenti di Meta non supportati segnati con il motivo;
  - nomi tecnici da titoli con accenti e simboli, versioni `_v2`;
  - testo dell'anteprima con gli esempi.

### T06 — Modelli di partenza
- Domain: backend
- Depends on: T04
- Parallel: yes
- Validation: `templateStarters.ts` ha almeno 8 modelli in italiano (5 Marketing, 3 Utilità). Lo script di prova li
  fa passare tutti dai controlli senza problemi (AC41).

### T07 — Registro e allineamento con Meta
- Domain: backend
- Skills: integrations
- Depends on: T02, T05
- Parallel: no
- Validation: con Meta simulata nello script di prova:
  - lettura a pagine;
  - adozione dei creati altrove;
  - aggiornamento degli stati con la nota in italiano;
  - spariti segnati come eliminati;
  - avvisi a ogni utente con una connessione sull'account, ripetuti una volta sola;
  - versione approvata che sostituisce la precedente, con eliminazione da Meta salvo le disattivate.

  Verificati anche il lavoro `templates` in `tick.ts`, con le scadenze di 2 e 15 minuti, e l'allineamento di un solo
  account ("Aggiorna ora").

### T08 — Invio a Meta, versioni, eliminazione, file d'esempio
- Domain: backend
- Skills: integrations
- Depends on: T07
- Parallel: no
- Validation: con Meta simulata:
  - creazione;
  - modifica di un rifiutato con `POST /{id}`;
  - nuova versione da un approvato;
  - nome già usato con lo stesso contenuto → adozione, con un altro contenuto → nome successivo;
  - tetto raggiunto bloccato prima di chiamare Meta;
  - template in revisione non modificabile;
  - eliminazione per identificativo e nome, rifiutata per i disattivati;
  - caricamento del file d'esempio con riferimento nella richiesta;
  - errori di Meta tradotti in italiano.

### T09 — Rotte dello studio
- Domain: backend
- Depends on: T08
- Parallel: no
- Validation: `api/whatsapp-business/templates` e `templates/[id]`, chiamate in locale:
  - elenco, bozza nuova (vuota, da modello, duplicato), salvataggio con controllo della versione, nuova versione,
    invio a Meta, eliminazione, indirizzi firmati per caricare e vedere il file, "Aggiorna ora";
  - senza sessione 401; con un altro account 404 (AC38).

### T10 — Invio dei template esteso
- Domain: backend
- Skills: messaging
- Depends on: T05
- Parallel: yes
- Validation: lo script di prova costruisce i componenti d'invio:
  - intestazione di testo con variabile, con nome e numerata;
  - intestazione con file tramite collegamento;
  - corpo;
  - parte finale dell'indirizzo;
  - dato `STOP` sul pulsante di disiscrizione.

  Verificati anche: variabile vuota → valore di riserva, valori ripuliti, testo archiviato uguale a quello inviato.

### T11 — Controlli d'invio e testi della fase 1
- Domain: backend
- Depends on: T10
- Parallel: no
- Validation:
  - `send.ts` blocca l'undicesima prova di template nell'ora per numero (AC31);
  - 131063 e 131021 hanno un messaggio in italiano;
  - i testi "di servizio" diventano "di Utilità";
  - il testo del pulsante di disiscrizione è tra le parole riconosciute;
  - la rotta `messages` accetta l'identificativo del template del registro.

### T12 — Pagina dello studio: elenco
- Domain: frontend
- Depends on: T09
- Parallel: no
- Validation: `dashboard/whatsapp-business/[id]/template` mostra:
  - elenco per stato con categoria, lingua, qualità, etichetta "Creato fuori dalla dashboard" e "Non supportato";
  - conteggio rispetto al tetto, evidenziato dal 90%;
  - ora dell'ultimo controllo e "Aggiorna ora".

  È raggiungibile dalla scheda del numero e dal registro. In sola lettura se la connessione non è attiva.

### T13 — Editor con anteprima
- Domain: frontend
- Depends on: T12, T06
- Parallel: no
- Validation:
  - modifica di titolo, categoria, lingua, intestazione (testo o file con caricamento diretto), corpo con
    formattazione ed emoji, piè di pagina e pulsanti (con la disiscrizione in un clic);
  - variabili dal catalogo, con esempio e riserva;
  - anteprima come su WhatsApp aggiornata a ogni tasto (AC5);
  - problemi accanto ai campi e "Manda a Meta" disattivato finché ce ne sono;
  - conferma per Marketing senza disiscrizione (AC12) e avvisi di categoria (AC13);
  - bozza salvata con avviso se cambiata in un'altra scheda (AC15);
  - nuova versione, duplica ed elimina con le conferme della spec.

### T14 — Prova e invio dal registro
- Domain: frontend
- Depends on: T11, T12
- Parallel: yes
- Validation: `TemplateSendBox` funziona in due punti:
  - nello studio (prova verso un numero);
  - nel registro (contatto con finestra chiusa).

  Offre solo template approvati e supportati, precompila "Nome del contatto", applica la riserva, mostra anteprima,
  costo stimato con la data del listino ed esito. Chiede un file se il template ne ha bisogno e non ce l'ha. Ogni
  tentativo ha la sua chiave di idempotenza.

### T15 — Conteggi per l'amministratore
- Domain: backend
- Depends on: T07
- Parallel: yes
- Validation: la rotta admin e la tabella delle connessioni mostrano, per account, i template per stato, i rifiuti
  degli ultimi 30 giorni e l'ultimo allineamento (AC42).

### T16 — Verifica finale e rilascio
- Domain: devops
- Depends on: T13, T14, T15
- Parallel: no
- Validation:
  - tipi e lint puliti sui file toccati;
  - percorso dal browser in locale fino a "Manda a Meta" escluso;
  - rilascio in produzione READY, rotte nuove senza sessione → 401, pagina → 200;
  - lavoro `templates` nel giro dell'orologio senza errori;
  - `live-changes.md` con la tabella dei 42 criteri e le prove dal vivo che restano a una persona.
