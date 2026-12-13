# Spec: WhatsApp diretto — Studio dei template (fase 2 di 5)
<!-- type: feature -->
<!-- slug: whatsapp-template-studio -->
<!-- created: 2026-12-13 -->

## Summary

Un messaggio che apre una conversazione su WhatsApp deve usare un template approvato da Meta. Oggi il cliente
non ha modo di crearne dalla dashboard: questa fase aggiunge uno studio in cui scrive il template con un'anteprima
fedele a WhatsApp, lo controlla contro le regole di Meta prima di mandarlo, lo invia all'approvazione, ne segue lo
stato (con il motivo di un eventuale rifiuto) e lo prova sul proprio telefono. Lo studio mostra anche i template
già presenti nell'account Meta e creati altrove. È la premessa delle campagne dirette (fase 3) e delle risposte
fuori finestra (fase 4).

Dipende da `specs/features/whatsapp-fondamenta`: valgono le sue Decisions (D1-D8) e i suoi Constraints (V1-V10).

## Actors

- Cliente: crea, modifica, duplica, elimina e prova i template dei propri numeri collegati.
- Amministratore della piattaforma: cura i modelli di partenza e vede i template di tutti i clienti con il loro stato.
- Meta: approva, rifiuta, cambia categoria, mette in pausa o disattiva i template.
- Orologio di sistema: avvia il controllo periodico degli stati (D8).

## User Journeys

### Primary flow
1. Il cliente apre lo studio di un numero collegato e vede l'elenco dei template dell'account con stato, categoria,
   lingua, qualità e il conteggio rispetto al tetto di Meta.
2. Sceglie "Nuovo template": parte da vuoto o da un modello di partenza in italiano.
3. Indica titolo, categoria (marketing o servizio, con una spiegazione della differenza e del costo) e lingua.
4. Compone: intestazione facoltativa (testo, immagine, video o documento), corpo, piè di pagina facoltativo,
   pulsanti facoltativi. Inserisce le variabili scegliendole da un elenco (nome, cognome, azienda, oppure un campo
   con un nome suo), senza scrivere segnaposto a mano. Per ogni variabile dà un esempio e un valore di riserva.
5. Mentre scrive vede l'anteprima come apparirà su WhatsApp, con gli esempi al posto delle variabili, e l'elenco dei
   problemi da correggere.
6. Salva la bozza quando vuole; nessuna chiamata a Meta.
7. Preme "Manda a Meta": i controlli devono essere tutti superati. Il template passa a "in revisione".
8. Quando Meta decide, lo stato si aggiorna da solo: "approvato", oppure "rifiutato" con il motivo in italiano e cosa
   fare.
9. Sul template approvato il cliente fa un invio di prova a un proprio numero personale, vedendo prima il costo.

### Alternative flows
- Pulsante di disiscrizione: il cliente lo aggiunge con un clic; è una risposta rapida con testo predefinito
  ("Non voglio più ricevere messaggi") che la dashboard riconosce come disiscrizione (fase 1).
- Duplicare: crea una bozza con lo stesso contenuto e un nuovo nome, anche partendo da un template creato altrove.
- Modificare una bozza o un template rifiutato: libero, poi nuovo invio a Meta.
- Modificare un template approvato non usato da campagne in corso: consentito entro i limiti di Meta, con l'avviso che
  torna in revisione e che fino alla nuova approvazione non si può usare.
- Modificare un template approvato usato da una campagna attiva, programmata o in pausa: non consentito; lo studio
  propone "Duplica".
- Eliminare una bozza: immediato. Eliminare un template presente su Meta: conferma con le conseguenze (il nome resta
  bloccato 30 giorni); non consentito se una campagna non conclusa lo usa.
- Template creati altrove: compaiono nell'elenco con l'etichetta "creato fuori dalla dashboard", in sola lettura. Se
  approvati e di struttura supportata sono usabili in campagne e risposte; altrimenti sono segnati "non supportato".
- "Aggiorna ora": il cliente forza il controllo dello stato su Meta senza aspettare il giro periodico.
- Meta cambia la categoria (da servizio a marketing) o la preannuncia: lo studio mostra la nuova categoria, la data e
  l'effetto sul costo.
- Meta mette in pausa o disattiva un template per bassa qualità: lo studio mostra stato, durata della pausa quando
  nota, e il consiglio di non riattivare gli invii senza cambiare testo o lista.

### Error flows
- Controlli non superati: "Manda a Meta" è disabilitato e ogni problema è indicato accanto al campo, in italiano.
- Meta rifiuta la richiesta di creazione (nome già usato, formato non valido, troppe variabili rispetto al testo,
  contenuto doppione di un altro template): il template resta bozza e l'errore è tradotto in un'indicazione pratica.
- Tetto di template raggiunto: messaggio che spiega il limite e propone di eliminare template non usati.
- Limite di modifiche di Meta raggiunto: lo studio dice quando sarà possibile la prossima modifica.
- Caricamento del media d'esempio fallito o file non ammesso (formato, dimensione): errore sul campo, bozza salva.
- Connessione non attiva o "da ricollegare": lo studio è in sola lettura e spiega perché.
- Invio di prova bloccato: numero uguale a quello collegato, numero non valido, numero in lista di esclusione, limite
  orario di prove raggiunto. Nessuna chiamata a Meta.
- Invio di prova rifiutato da Meta o fallito dopo l'invio: motivo in italiano nello stesso riquadro della prova.
- Meta non raggiungibile durante il controllo periodico: resta l'ultimo stato noto con l'ora dell'ultimo controllo.

## Acceptance Criteria

Composizione e controlli
- AC1. Dato un cliente con un numero collegato attivo, Quando apre lo studio, Allora vede tutti i template
  dell'account Meta di quel numero, compresi quelli creati altrove, con stato, categoria, lingua e qualità.
- AC2. Dato un template in composizione, Quando il cliente cambia un testo, una variabile o un pulsante, Allora
  l'anteprima si aggiorna senza salvare e mostra intestazione, corpo con grassetto, corsivo e barrato, piè di
  pagina e pulsanti come su WhatsApp, con gli esempi al posto delle variabili.
- AC3. Dato un corpo vuoto, oltre 1.024 caratteri, che inizia o finisce con una variabile, o con due variabili
  attaccate, Quando il cliente prova a mandarlo, Allora l'invio è impedito e il problema è indicato sul corpo.
- AC4. Data un'intestazione di testo oltre 60 caratteri o con più di una variabile, un piè di pagina oltre 60
  caratteri, un'etichetta di pulsante oltre 25 caratteri o due pulsanti con la stessa etichetta, Quando il cliente
  prova a mandarlo, Allora l'invio è impedito e il problema è indicato sul campo.
- AC5. Data una variabile senza esempio o senza valore di riserva, Quando il cliente prova a mandare il template,
  Allora l'invio è impedito.
- AC6. Dato un pulsante con indirizzo web non valido o non https, o un pulsante di chiamata con numero non in
  formato internazionale, Allora l'invio è impedito e il problema è indicato sul pulsante.
- AC7. Dato un template con più pulsanti, Quando il cliente ne aggiunge oltre i limiti (3 in totale, al massimo 2 con
  indirizzo web e 1 di chiamata), Allora l'aggiunta è impedita.
- AC8. Dato un titolo scritto dal cliente, Quando il template viene mandato, Allora il nome tecnico inviato a Meta
  contiene solo lettere minuscole, cifre e trattini bassi ed è unico nell'account per quella lingua.
- AC9. Dato un cliente che aggiunge il pulsante di disiscrizione, Quando un contatto lo preme su un messaggio ricevuto,
  Allora il contatto entra nella lista di esclusione come per la parola STOP.
- AC10. Dato un template di categoria marketing senza pulsante di disiscrizione, Quando il cliente lo manda a Meta,
  Allora vede un avviso che lo consiglia e deve confermare per procedere.

Invio a Meta e stato
- AC11. Dato un template che supera tutti i controlli, Quando il cliente preme "Manda a Meta", Allora il template
  esiste su Meta con lo stesso contenuto e nella dashboard è "in revisione".
- AC12. Dato un template in revisione, Quando Meta lo approva o lo rifiuta, Allora entro 5 minuti la dashboard mostra
  il nuovo stato senza azioni del cliente; per un rifiuto mostra il motivo in italiano e un'indicazione su cosa cambiare.
- AC13. Dato un template approvato, Quando Meta lo mette in pausa, lo disattiva o ne cambia categoria o qualità,
  Allora entro 15 minuti la dashboard mostra il nuovo stato e parte un avviso al cliente.
- AC14. Dato un template, Quando il cliente preme "Aggiorna ora", Allora lo stato mostrato coincide con quello su Meta
  in quel momento.
- AC15. Dato un salvataggio come bozza, Quando avviene, Allora nessuna richiesta parte verso Meta.
- AC16. Dato un template creato fuori dalla dashboard con una struttura non supportata, Quando compare nell'elenco,
  Allora è segnato "non supportato" e non è selezionabile per prove, campagne o risposte.

Modifica, duplicazione, eliminazione
- AC17. Dato un template approvato usato da una campagna attiva, programmata o in pausa, Quando il cliente tenta di
  modificarlo o eliminarlo, Allora l'azione è impedita e viene proposta la duplicazione.
- AC18. Dato un template approvato non usato da campagne, Quando il cliente lo modifica, Allora vede prima l'avviso
  che tornerà in revisione; dopo l'invio lo stato è "in revisione" e il template non è selezionabile finché non è
  di nuovo approvato.
- AC19. Dato un template approvato già modificato nelle ultime 24 ore o 10 volte negli ultimi 30 giorni, Quando il
  cliente tenta un'altra modifica, Allora è impedita e la dashboard indica da quando sarà possibile.
- AC20. Dato un template qualsiasi, Quando il cliente lo duplica, Allora nasce una bozza con lo stesso contenuto e un
  nome diverso, modificabile liberamente.
- AC21. Dato un template presente su Meta e non usato da campagne non concluse, Quando il cliente lo elimina e
  conferma, Allora sparisce da Meta e dall'elenco, e un nuovo template con lo stesso nome viene impedito per 30 giorni
  con un messaggio che lo spiega.

Invio di prova
- AC22. Dato un template approvato, Quando il cliente indica un proprio numero e i valori delle variabili e conferma
  dopo aver visto il costo stimato, Allora il messaggio arriva su quel telefono e il riquadro della prova mostra
  inviato, consegnato, letto oppure fallito con il motivo.
- AC23. Dato un invio di prova verso il numero collegato stesso, Allora è bloccato con la spiegazione che Meta non
  consente di scriversi da soli.
- AC24. Dato un cliente che ha già fatto 10 invii di prova nell'ultima ora sullo stesso numero collegato, Quando ne
  tenta un altro, Allora è bloccato fino allo scadere dell'ora.

Sicurezza
- AC25. Dato il cliente A, Quando tenta di leggere, mandare a Meta, modificare, eliminare o provare un template di una
  connessione del cliente B, Allora riceve un rifiuto e nessun dato di B.
- AC26. Dato un utente autenticato, Quando tenta dal browser di cambiare direttamente lo stato o il contenuto di un
  template, Allora l'operazione è rifiutata: le modifiche passano solo dal server.

Modelli di partenza
- AC27. Dato un cliente che sceglie un modello di partenza, Quando lo apre, Allora ottiene una bozza in italiano già
  valida rispetto ai controlli, con variabili, esempi e valori di riserva compilati, che deve solo adattare.

## Edge Cases

- Meta approva come marketing un template mandato come servizio: lo stato è "approvato" ma la categoria mostrata è
  quella decisa da Meta, con l'effetto sul costo.
- Approvazione che arriva mentre il cliente sta modificando la bozza successiva dello stesso template: le due cose
  restano distinte, nessun contenuto si sovrascrive.
- Template eliminato o modificato direttamente da WhatsApp Manager: il controllo periodico lo rileva; le campagne che
  lo usano vengono fermate dalla fase 3.
- Template con più lingue creato altrove: ogni lingua compare come voce separata.
- Template con messaggi inviati e non ancora consegnati: Meta lo tiene "in eliminazione" fino a 30 giorni; lo studio
  mostra quello stato e non lo propone più.
- Template disattivato: Meta non consente di eliminarlo; lo studio lo spiega.
- Template non usato da 12 mesi: Meta lo archivia e poi lo elimina; lo studio mostra "archiviato".
- Variabile con valore reale che contiene a capo, tabulazioni o più spazi consecutivi: il valore viene ripulito
  prima dell'invio, perché Meta lo rifiuta.
- Variabile con valore reale vuoto: si usa il valore di riserva; mai una variabile vuota.
- Indirizzo web con variabile finale: il valore viene codificato; l'esempio deve essere un indirizzo verosimile.
- Media d'esempio accettato alla creazione ma diverso da quello usato all'invio: consentito da Meta; la scelta del
  media per ogni campagna è della fase 3.
- Due schede aperte sullo stesso template: l'ultima modifica non deve cancellare in silenzio l'altra; il cliente è
  avvisato che il template è cambiato.
- Conteggio vicino al tetto (250 senza verifica dell'azienda): l'elenco lo segnala prima che Meta rifiuti.
- Testo che Meta potrebbe giudicare promozionale in un template di servizio: avviso non bloccante sulla categoria.

## Out of Scope

- Aiuto dell'IA nella scrittura (genera, migliora, suggerisci categoria): valutato e rimandato. Motivi: serve una
  chiave del modello a livello di piattaforma e una regola sui costi (le chiavi per cliente sono oggi in chiaro, V8);
  modelli di partenza e controlli coprono già la causa principale dei rifiuti; si può aggiungere dopo senza cambiare
  nulla di questa fase.
- Template di autenticazione (codici monouso).
- Caroselli, offerte a tempo, catalogo e prodotti, Flow, pulsante "copia codice", intestazione con posizione.
- Più lingue per lo stesso template gestite insieme.
- Ricorso contro un rifiuto o un cambio di categoria: si fa da WhatsApp Manager; lo studio lo indica.
- Scadenza personalizzata dei messaggi marketing.
- Mappatura delle variabili sulle colonne di un import e scelta del media per campagna: fase 3.
- Statistiche di rendimento per template oltre a stato e qualità.

## Assumptions

Scelte di prodotto
1. Categorie offerte: marketing e servizio. Lingua predefinita italiano; altre lingue selezionabili, una per template.
2. Limite di 3 pulsanti per template, per restare leggibili ed evitare il raggruppamento che WhatsApp applica oltre
   i 3. Le risposte rapide stanno insieme, non alternate agli altri tipi.
3. I template creati altrove sono in sola lettura; per cambiarli si duplicano.
4. Un template approvato usato da una campagna non conclusa non si modifica né si elimina: così una campagna non
   resta a metà senza template.
5. Il valore di riserva è obbligatorio per ogni variabile, perché Meta rifiuta le variabili vuote.
6. Limite di 10 invii di prova l'ora per numero collegato: la prova non deve diventare un canale di invio.
7. L'invio di prova rispetta la lista di esclusione e passa dall'invio singolo della fase 1, con gli stessi controlli.
8. I modelli di partenza sono testi fissi curati dall'amministratore, almeno sei: promozione, riattivazione clienti,
   invito a un evento, richiesta di recensione, promemoria, auguri.
9. Stati controllati ogni 2 minuti per i template in revisione e almeno ogni 15 minuti per gli altri delle connessioni
   attive, restando sotto il limite di richieste di gestione di Meta.

Fatti di Meta, letti sulla documentazione ufficiale il 2026-12-13 (non provati su un account reale)
10. Categorie: marketing, servizio, autenticazione. Un template mandato come servizio che Meta giudica marketing viene
    approvato come marketing. Meta ricontrolla i template approvati e può cambiarne la categoria con un giorno di
    preavviso; chi è già stato avvisato non riceve preavviso.
11. Intestazione: una sola; testo fino a 60 caratteri con una variabile, oppure immagine, video o documento. Corpo:
    obbligatorio, fino a 1.024 caratteri; variabili numerate o con nome, tutte con esempio; non può iniziare né finire
    con una variabile; niente variabili attaccate; troppe variabili rispetto al testo sono rifiutate (soglia non
    pubblicata). Piè di pagina: fino a 60 caratteri. Corpo e piè di pagina identici a un altro template: rifiutato.
12. Pulsanti: fino a 10; risposta rapida fino a 10, indirizzo web fino a 2 (una variabile solo in fondo), chiamata 1;
    etichetta fino a 25 caratteri. Non esiste un tipo "disiscrizione": si usa una risposta rapida.
13. Nome: lettere minuscole, cifre, trattino basso; unico per lingua. Italiano = `it`.
14. Stati: in revisione, approvato, rifiutato, in pausa, disattivato, in ricorso, limite raggiunto, in eliminazione,
    archiviato, eliminato. Solo "approvato" si può inviare. Motivi di rifiuto: contenuto abusivo, categoria errata,
    formato non valido, promozionale, truffa, contenuto non coerente con l'etichetta. Revisione: fino a 24 ore.
15. Modifiche: solo su approvato, rifiutato o in pausa; una modifica sostituisce tutti i componenti; la categoria di
    un approvato non si cambia; approvato: 1 modifica ogni 24 ore e 10 in 30 giorni; rifiutato e in pausa: senza limite.
16. Eliminazione: per nome, toglie tutte le lingue; il nome di un approvato eliminato resta bloccato 30 giorni.
17. Qualità: verde, gialla, rossa, sconosciuta. Con qualità rossa: prima pausa 3 ore, seconda 6 ore, poi disattivato.
18. Tetto: 250 template per account se l'azienda non è verificata, 6.000 se verificata; ogni lingua conta.
19. Media d'esempio: caricato a parte e allegato alla creazione; formati immagine JPEG/PNG (5 MB), video MP4 (16 MB),
    documento PDF.
20. Gli eventi di template arrivano solo all'indirizzo dell'app (fase 1, assunzione 16): da qui il controllo periodico.
21. Un invio verso il numero collegato stesso viene rifiutato (osservato in zenith-book).
22. Parametri con a capo o spazi multipli sono rifiutati all'invio (osservato in zenith-book).

Da verificare in `/plan` su un account reale
23. Comportamento esatto di un template approvato mentre una sua modifica è in revisione.
24. Dimensione massima del media d'esempio alla creazione (non dichiarata).

## Open Questions (NEEDS CLARIFICATION)

Nessuna.

---
## Handoff
- Spec owner: Claude
- Plan agent: Claude
- Implementation agent: Claude
- Spec confidence: high
- Blocking questions: none
- Ready for /plan: yes — la realizzazione richiede `whatsapp-fondamenta` rilasciata
