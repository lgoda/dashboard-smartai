# Spec: WhatsApp diretto — Studio dei template (fase 2 di 5)
<!-- type: feature -->
<!-- slug: whatsapp-template-studio -->
<!-- created: 2026-12-13 -->
<!-- revised: 2026-12-14 — riscritta dopo il rilascio della fase 1, con i fatti di Meta riverificati -->

## Summary

Per scrivere per primi a un contatto, o dopo 24 ore dal suo ultimo messaggio, WhatsApp accetta solo template
approvati da Meta. Oggi il cliente li deve creare in WhatsApp Manager e la dashboard non li mostra. Questa fase
aggiunge lo **studio dei template**:
- l'elenco dei template dell'account WhatsApp, con stato sempre aggiornato;
- la composizione guidata, con anteprima fedele a WhatsApp e controllo delle regole di Meta mentre si scrive;
- l'invio all'approvazione e le versioni, che evitano interruzioni;
- i modelli di partenza;
- la prova sul proprio telefono;
- l'invio di un template a un contatto dal registro.

Estende l'invio della fase 1 a tutte le strutture che lo studio crea. È la premessa delle campagne dirette (fase 3)
e delle risposte fuori finestra (fase 4).

Dipende da `specs/features/whatsapp-fondamenta`, in produzione dal 2026-12-13: valgono le sue Decisions (D1-D8) e i
suoi Constraints (V1-V10).

## Punto di partenza (fase 1 in produzione)

- L'invio singolo accetta un template per nome e lingua. Lo legge da Meta, controlla che sia approvato e riempie solo
  le variabili del corpo. Rifiuta intestazioni con variabile o con file, e pulsanti con indirizzo variabile, copia
  codice o codice monouso.
- Non c'è un'interfaccia per scegliere un template. Il riquadro "Messaggio di prova" del registro manda solo testo
  libero e, a finestra chiusa, dice che serve un template.
- Una risposta rapida il cui testo o dato coincide con una parola di disiscrizione mette il contatto in esclusione,
  con origine "pulsante".
- Gli eventi di Meta sui template non arrivano alla dashboard (D8). L'orologio di sistema chiama la dashboard ogni
  minuto.
- Gli avvisi al cliente sono un elenco nella dashboard con segno di non letto. L'amministratore ha la vista delle
  connessioni.
- Gli esiti di consegna riportano la categoria di prezzo. Un listino dei prezzi non esiste.

## Decisions (prese da Claude su delega dell'utente, 2026-12-14)

- TD1. **Il template appartiene all'account WhatsApp, non al numero.** Meta tiene i template sull'account WhatsApp
  (WABA) e ogni numero di quell'account li può usare. Lo studio si apre da un numero collegato e mostra i template
  del suo account: due numeri dello stesso account vedono gli stessi template. Vede e usa i template solo chi ha una
  connessione attiva su quell'account.
- TD2. **Categorie: Marketing e Utilità**, con i nomi che usa WhatsApp Manager in italiano. "Servizio" indica solo i
  messaggi liberi entro le 24 ore. Le spec delle fasi 3 e 4 e i testi della fase 1 che dicono "template di servizio"
  si allineano a "Utilità". La categoria Autenticazione è esclusa.
- TD3. **Versioni, non modifiche, per un template già approvato.** Cambiare un template approvato, in pausa o
  disattivato crea una nuova versione, che va a Meta con un nome tecnico nuovo.
  - La versione approvata resta usabile finché la nuova non è approvata. Da quel momento la nuova la sostituisce per
    i nuovi invii.
  - La vecchia si toglie da Meta quando nessuna campagna non conclusa la usa. Il controllo sulle campagne arriva con
    la fase 3; fino ad allora si toglie subito.
  - Un template rifiutato si corregge e si rimanda con lo stesso nome, perché Meta lo consente senza limiti.

  Vantaggi: nessuna interruzione negli invii, nessun limite di modifiche di Meta, nessun dubbio su cosa parte durante
  la revisione. Lo schema è già in uso in zenith-book.
- TD4. **Variabili con nome.** I template creati dallo studio usano variabili con nome (`{{nome}}`).
  - Il cliente le inserisce da un elenco: "Nome del contatto", oppure un campo con un nome suo (per esempio
    `codice_sconto`), che la fase 3 collega alle colonne dell'import.
  - Ogni variabile ha un esempio per Meta e un valore di riserva, usato quando il dato reale è vuoto.
  - I template creati altrove con variabili numerate restano usabili: le variabili compaiono come "Variabile 1, 2…".
- TD5. **Strutture supportate**, per creare e per inviare:
  - intestazione: nessuna, testo con al massimo una variabile, immagine, video o documento;
  - corpo e piè di pagina;
  - fino a 3 pulsanti: risposta rapida (compresa la disiscrizione), sito web (fisso o con la parte finale variabile),
    chiamata.

  Ogni altra struttura è "non supportata": si vede nell'elenco ma non si può usare. Rientrano qui caroselli, offerte
  a tempo, catalogo e prodotti, Flow, copia codice, codice monouso, intestazione con posizione, GIF e pulsanti di
  chiamata su WhatsApp. Le intestazioni con file dipendono da una prova su un account reale (Assumption 30).
- TD6. **L'invio della fase 1 si estende** a tutte le strutture supportate: variabile dell'intestazione, file
  dell'intestazione, parte variabile dell'indirizzo, dato del pulsante di disiscrizione. In archivio resta il testo
  effettivamente inviato.
- TD7. **Lo stato arriva da Meta con il controllo periodico** (D8): ogni 2 minuti per i template in revisione, ogni
  15 minuti per gli altri, più il comando "Aggiorna ora". Meta non manda mai gli eventi dei template all'indirizzo
  dedicato dell'account WhatsApp, solo a quello dell'app, oggi di zenith-book (Assumption 24). Se un giorno
  arriveranno alla dashboard, per inoltro o con un'app dedicata (D8), si useranno senza cambiare il comportamento
  descritto qui.
- TD8. **File d'esempio dell'intestazione.** Il cliente lo carica nello studio. La dashboard lo conserva e lo manda a
  Meta come esempio. Lo stesso file serve per la prova e per gli invii, salvo una scelta diversa nella campagna
  (fase 3).
- TD9. **Costo stimato prima di ogni invio di template.** La stima usa la tariffa italiana della categoria del
  template, presa da un listino della piattaforma che riporta la data di validità; la data compare accanto alla
  stima. La dashboard stima e conta, non addebita (D6). Lo stesso listino serve alla fase 3.
- TD10. **Modelli di partenza**: almeno 8 testi curati in italiano, già validi, ognuno con la categoria consigliata.
  Sono testi fissi della piattaforma. La libreria di modelli di Meta, approvati subito, si aggiunge solo se offre
  l'italiano (Assumption 32).
- TD11. **Invio di un template dal registro.** Il riquadro di invio del registro (fase 1) offre anche "Template":
  - si sceglie un template approvato;
  - le variabili sono precompilate dai dati del contatto;
  - si vedono anteprima e costo, poi si conferma.

  È il minimo per usare i template prima della casella delle conversazioni. La fase 4 riprende lo stesso componente.
- TD12. **Aiuto dell'IA nella scrittura: escluso da questa fase**, per tre motivi:
  - serve una chiave del modello a livello di piattaforma e una regola sui costi, mentre le chiavi per cliente sono
    oggi in chiaro (V8);
  - modelli di partenza e controlli coprono già la causa principale dei rifiuti;
  - si può aggiungere dopo senza cambiare nulla di questa fase.
- TD13. **Template Marketing inviati dalla Cloud API, come oggi.** Meta li accetta fino al 13 ottobre 2027, poi
  vogliono la Marketing Messages API (Assumption 26). In questa fase la prova e l'invio dal registro restano sulla
  Cloud API, e l'errore 131063 (Marketing spento sull'account) diventa un messaggio chiaro. Le campagne Marketing della
  fase 3 usano fin dall'inizio la Marketing Messages API (sua Assumption 28), e la prova e l'invio dal registro ci
  passeranno con lei. Va fatto comunque prima del 13 aprile 2027: gli account WhatsApp collegati da quella data non
  potranno inviare Marketing dalla Cloud API.

## Actors

- Cliente: crea, modifica, duplica, elimina e prova i template degli account WhatsApp dei propri numeri collegati, e
  li invia ai propri contatti.
- Amministratore della piattaforma: vede i template di tutti i clienti con stato e conteggi, in sola lettura.
- Meta: approva, rifiuta, cambia categoria, mette in pausa, disattiva, archivia o elimina i template.
- Orologio di sistema: avvia il controllo periodico degli stati (TD7).
- Contatto: riceve la prova o l'invio dal registro; può premere i pulsanti.

## User Journeys

### Primary flow
1. Dalla pagina WhatsApp Business il cliente apre "Template" su un numero collegato. Vede i template del suo account
   WhatsApp con nome, stato, categoria, lingua, qualità e ora dell'ultimo controllo, più il conteggio rispetto al
   tetto di Meta.
2. Sceglie "Nuovo template": parte da vuoto o da un modello di partenza.
3. Indica titolo, categoria (Marketing o Utilità, con la differenza e il costo spiegati) e lingua (italiano
   predefinito).
4. Compone:
   - intestazione facoltativa (testo, immagine, video o documento);
   - corpo;
   - piè di pagina facoltativo;
   - pulsanti facoltativi.

   Inserisce le variabili dall'elenco, senza scrivere segnaposto a mano, e per ognuna dà esempio e valore di riserva.
   Formatta con grassetto, corsivo, barrato ed emoji.
5. Mentre scrive vede l'anteprima come su WhatsApp, con gli esempi al posto delle variabili, e accanto a ogni campo i
   problemi da correggere.
6. Salva la bozza quando vuole: nessuna chiamata a Meta.
7. Preme "Manda a Meta", attivo solo se tutti i controlli sono superati. Il template passa a "In revisione".
8. Quando Meta decide, lo stato si aggiorna da solo: "Approvato", oppure "Rifiutato" con il motivo in italiano e cosa
   cambiare. Parte un avviso.
9. Sul template approvato il cliente fa una prova sul proprio telefono: indica il numero, compila le variabili, vede
   il costo stimato e conferma. Vede l'esito: inviato, consegnato, letto o fallito con il motivo.
10. Dal registro di un contatto con la finestra chiusa sceglie "Template", controlla le variabili precompilate, vede
    anteprima e costo e conferma. Il messaggio compare nel registro con il testo inviato.

### Alternative flows
- Pulsante di disiscrizione: si aggiunge con un clic. È una risposta rapida con testo fisso ("Non voglio più
  messaggi") che la dashboard riconosce come disiscrizione.
- Modificare un template approvato: lo studio avvisa che nasce una nuova versione e che fino alla sua approvazione
  continua a partire quella attuale. L'elenco mostra le due versioni legate.
- Nuova versione approvata: prende il posto della precedente per i nuovi invii; la precedente viene tolta da Meta
  (TD3).
- Nuova versione rifiutata: resta in uso la versione approvata. Il cliente corregge e rimanda.
- Correggere un template rifiutato: libero, poi nuovo invio a Meta con lo stesso nome.
- Duplicare: nasce una bozza con lo stesso contenuto e un titolo nuovo, anche da un template creato altrove. Le
  variabili numerate diventano variabili con nome da assegnare.
- Eliminare una bozza: immediato.
- Eliminare un template presente su Meta: richiede una conferma che spiega le conseguenze (nome bloccato, invii non
  consegnati). Non è consentito se una campagna non conclusa lo usa (fase 3).
- Template creati altrove: compaiono con l'etichetta "Creato fuori dalla dashboard", in sola lettura. Se approvati e
  di struttura supportata si possono usare; altrimenti sono "Non supportato".
- Template creati, modificati o eliminati in WhatsApp Manager: il controllo periodico li riporta nell'elenco.
- "Aggiorna ora": il cliente forza il controllo su Meta senza aspettare il giro periodico.
- Meta cambia la categoria o la preannuncia: lo studio mostra la nuova categoria, la data e l'effetto sul costo, e
  parte un avviso.
- Meta mette in pausa o disattiva un template per la qualità: lo studio mostra stato, durata della pausa quando nota,
  e il consiglio di non riprendere gli invii senza cambiare testo o lista. Parte un avviso.
- Contatto escluso nel registro: un template Marketing è bloccato; uno di Utilità chiede conferma esplicita (regola
  della fase 1).

### Error flows
- Controlli non superati: "Manda a Meta" è disattivato e ogni problema è indicato sul suo campo, in italiano.
- Meta rifiuta la creazione (nome già usato, formato non valido, contenuto uguale a un altro template, troppe
  variabili): il template resta bozza e l'errore diventa un'indicazione pratica.
- Risposta di Meta persa dopo una creazione riuscita: al tentativo successivo il template con lo stesso nome e lo
  stesso contenuto viene ritrovato e adottato, senza doppioni.
- Tetto di template raggiunto: un messaggio spiega il limite e propone di eliminare template non usati.
- File d'esempio non ammesso (formato, dimensione) o caricamento fallito: errore sul campo, la bozza resta salvata.
- Connessione non attiva o "da ricollegare": lo studio è in sola lettura e spiega perché.
- Prova bloccata prima di chiamare Meta: numero uguale a quello collegato, numero non valido, numero in esclusione per
  un template Marketing, limite orario di prove raggiunto, numero che non può inviare.
- Prova o invio rifiutati da Meta o falliti dopo l'invio: motivo in italiano nello stesso riquadro.
- Template diventato non approvato tra la scelta e l'invio: invio bloccato con il motivo.
- Meta non raggiungibile durante il controllo periodico: resta l'ultimo stato noto, con l'ora dell'ultimo controllo
  riuscito.

## Acceptance Criteria

Elenco e allineamento con Meta
- AC1. Dato un cliente con un numero collegato attivo, Quando apre lo studio, Allora vede tutti i template
  dell'account WhatsApp di quel numero, compresi quelli creati altrove. Ogni lingua è una voce, con stato,
  categoria, lingua, qualità e ora dell'ultimo controllo.
- AC2. Dati due numeri collegati dello stesso account WhatsApp, Quando il cliente apre lo studio dall'uno o
  dall'altro, Allora vede gli stessi template.
- AC3. Dato un template creato, modificato o eliminato in WhatsApp Manager, Quando passa il controllo periodico,
  Allora entro 15 minuti lo studio lo mostra com'è su Meta.
- AC4. Dato un account con il conteggio dei template al 90% del tetto di Meta o oltre, Quando il cliente apre lo
  studio, Allora vede il conteggio evidenziato e l'invito a eliminare i template non usati.

Composizione e controlli
- AC5. Dato un template in composizione, Quando il cliente cambia un testo, una variabile, un file o un pulsante,
  Allora l'anteprima si aggiorna subito, senza salvare. Mostra intestazione (testo o file), corpo con grassetto,
  corsivo, barrato e monospazio, piè di pagina e pulsanti come su WhatsApp, con gli esempi al posto delle variabili.
- AC6. Dato un corpo vuoto, oltre 1.024 caratteri, che inizia o finisce con una variabile, o con più variabili di
  quante la soglia prudente ne ammetta per la sua lunghezza (Assumption 11), Quando il cliente compone, Allora il
  problema è indicato sul corpo e "Manda a Meta" è disattivato.
- AC7. Data un'intestazione di testo oltre 60 caratteri, con più di una variabile, con a capo, emoji o formattazione,
  o un piè di pagina oltre 60 caratteri, su più righe o con una variabile, Quando il cliente compone, Allora il
  problema è indicato sul campo e "Manda a Meta" è disattivato.
- AC8. Dati i pulsanti di un template:
  - una scritta vuota, oltre 25 caratteri o uguale a un'altra, un indirizzo non https o oltre 2.000 caratteri, una
    variabile non in fondo all'indirizzo, o un numero di chiamata senza prefisso internazionale o oltre 20 caratteri:
    il problema è indicato sul pulsante;
  - oltre 3 pulsanti, oltre 2 con indirizzo o oltre 1 di chiamata: l'aggiunta è impedita;
  - risposte rapide e altri pulsanti: lo studio li tiene in due gruppi separati, mai alternati.
- AC9. Data una variabile senza esempio o senza valore di riserva, o con un nome diverso da lettere minuscole e
  trattini bassi, Quando il cliente compone, Allora il problema è indicato sulla variabile e "Manda a Meta" è
  disattivato.
- AC10. Dato un titolo scritto dal cliente, Quando il template va a Meta, Allora il nome tecnico contiene solo
  lettere minuscole, cifre e trattini bassi, è lungo al massimo 512 caratteri, è unico nell'account per quella lingua
  e resta visibile nello studio. La lingua italiana va a Meta come `it`.
- AC11. Data un'intestazione con file, Quando il cliente carica un file diverso da JPEG o PNG per un'immagine (oltre
  5 MB), da MP4 per un video (oltre 16 MB) o da PDF per un documento (oltre 16 MB), Allora il caricamento è
  rifiutato sul campo, con i limiti scritti, e la bozza resta salvata. Il limite dei documenti è più basso di quello
  di Meta (100 MB) perché il file passa da una funzione del server.
- AC12. Dato un template Marketing senza pulsante di disiscrizione, Quando il cliente lo manda a Meta, Allora vede un
  avviso che glielo consiglia e deve confermare per procedere.
- AC13. Dato un template di Utilità, Quando il cliente compone, Allora vede un avviso non bloccante in due casi:
  - con parole tipiche di una promozione (sconto, offerta, promo, gratis, percentuali), che Meta probabilmente lo
    approverà come Marketing, con il costo relativo;
  - con parole tipiche di un codice di accesso (codice di verifica, OTP, password), che Meta rifiuta i template che
    dovrebbero essere di autenticazione.
- AC14. Dato un salvataggio come bozza, Quando avviene, Allora nessuna richiesta parte verso Meta. La bozza si riapre
  identica.
- AC15. Data la stessa bozza aperta in due schede, Quando una salva dopo l'altra, Allora la seconda non sovrascrive in
  silenzio: il cliente è avvisato che la bozza è cambiata e sceglie se ricaricarla.

Invio a Meta e stato
- AC16. Dato un template che supera tutti i controlli, Quando il cliente preme "Manda a Meta", Allora su Meta esiste un
  template con lo stesso contenuto, esempi compresi, e nello studio è "In revisione".
- AC17. Dato un template in revisione, Quando Meta lo approva o lo rifiuta, Allora entro 5 minuti lo studio mostra il
  nuovo stato senza azioni del cliente e parte un avviso. Per un rifiuto mostra il motivo in italiano e cosa cambiare.
- AC18. Dato un template approvato, Quando Meta lo mette in pausa, lo disattiva, ne cambia o ne preannuncia la
  categoria, o ne cambia la qualità, Allora entro 15 minuti lo studio lo mostra e parte un avviso al cliente.
- AC19. Dato un template, Quando il cliente preme "Aggiorna ora", Allora lo stato mostrato coincide con quello su Meta
  in quel momento.
- AC20. Data una creazione che Meta rifiuta, Quando arriva la risposta, Allora il template resta bozza e l'errore è
  un'indicazione pratica in italiano, mai il testo grezzo di Meta.
- AC21. Data una creazione riuscita su Meta la cui risposta si è persa, Quando il cliente ripete "Manda a Meta",
  Allora il template viene adottato con lo stato di Meta e non ne nasce un secondo.
- AC22. Dato un account al tetto di template, Quando il cliente prova a mandarne un altro, Allora l'invio è impedito
  prima di chiamare Meta, con la spiegazione.

Versioni, duplicazione, eliminazione
- AC23. Dato un template approvato, Quando il cliente lo modifica e lo manda a Meta, Allora nasce una nuova versione
  "In revisione" e quella approvata resta selezionabile e continua a partire.
- AC24. Data una nuova versione, Quando Meta la approva, Allora i nuovi invii usano la nuova e la precedente viene
  tolta da Meta. Se Meta la rifiuta, la precedente resta in uso.
- AC25. Dato un template rifiutato, Quando il cliente lo corregge e lo rimanda, Allora su Meta il template con lo
  stesso nome ha il nuovo contenuto ed è "In revisione".
- AC26. Dato un template "In revisione", Quando il cliente tenta di modificarlo, Allora la modifica è impedita perché
  Meta non la accetta: lo studio propone di attendere l'esito o di duplicarlo.
- AC27. Dato un template qualsiasi, Quando il cliente lo duplica, Allora nasce una bozza con lo stesso contenuto e un
  titolo diverso, modificabile liberamente.
- AC28. Dato un template presente su Meta e non usato da campagne non concluse, Quando il cliente lo elimina e
  conferma, Allora la sua lingua sparisce da Meta e dall'elenco, e un nuovo template con lo stesso nome è impedito
  finché Meta non lo consente, con un messaggio che lo spiega.

Prova e invio dal registro
- AC29. Dato un template approvato, Quando il cliente indica un proprio numero e i valori delle variabili e conferma
  dopo aver visto il costo stimato, Allora il messaggio arriva su quel telefono. Il riquadro della prova mostra
  inviato, consegnato, letto oppure fallito con il motivo.
- AC30. Data una prova verso il numero collegato stesso, Allora è bloccata prima di chiamare Meta, con la spiegazione.
- AC31. Dato un numero collegato con già 10 prove nell'ultima ora, Quando il cliente ne tenta un'altra, Allora è
  bloccata e il messaggio dice da quando potrà riprovare.
- AC32. Dato un contatto con la finestra chiusa, Quando il cliente apre il registro, Allora può scegliere solo
  template approvati e supportati dell'account del numero. Le variabili "Nome del contatto" sono precompilate. Una
  variabile senza dato usa il valore di riserva, e l'invio parte solo con tutte le variabili piene.
- AC33. Dato un template con file nell'intestazione, parte finale variabile dell'indirizzo o pulsante di
  disiscrizione, Quando parte una prova o un invio dal registro, Allora il contatto riceve il file, il pulsante apre
  l'indirizzo completo e il pulsante di disiscrizione funziona.
- AC34. Dato un contatto che preme il pulsante di disiscrizione su un messaggio ricevuto, Quando l'evento arriva,
  Allora il contatto entra nella lista di esclusione con origine "pulsante", come per la parola STOP.
- AC35. Dato un template che smette di essere approvato tra la scelta e la conferma, Quando il cliente conferma,
  Allora l'invio è bloccato prima di chiamare Meta, con il motivo.
- AC36. Dato un invio di template, Quando è registrato, Allora il registro mostra il testo effettivamente inviato, il
  nome del template e la categoria.
- AC37. Dato un template Marketing, Quando Meta ne rifiuta l'invio perché il Marketing è spento sulla Cloud API
  dell'account (131063), Allora il cliente legge il motivo in italiano e cosa fare in WhatsApp Manager.

Sicurezza
- AC38. Dato il cliente A, Quando tenta di leggere, mandare a Meta, modificare, eliminare, provare o inviare un
  template di un account WhatsApp su cui non ha una connessione attiva, Allora riceve un rifiuto e nessun dato.
- AC39. Dato un utente autenticato, Quando tenta dal browser di scrivere direttamente su template, versioni, bozze o
  file d'esempio, Allora l'operazione è rifiutata: le modifiche passano solo dal server.
- AC40. Dato un file d'esempio, Quando un utente diverso dal proprietario lo chiede, Allora riceve un rifiuto.

Modelli di partenza e amministratore
- AC41. Dato un cliente che sceglie un modello di partenza, Quando lo apre, Allora ottiene una bozza in italiano che
  supera già tutti i controlli, con categoria consigliata, variabili, esempi e valori di riserva compilati.
- AC42. Dato l'amministratore, Quando apre la vista WhatsApp Business, Allora vede per ogni cliente e account il
  numero di template per stato, i rifiuti degli ultimi 30 giorni e l'ora dell'ultimo controllo.

## Edge Cases

- Template mandato come Utilità che Meta giudica Marketing: lo studio mostra la categoria decisa da Meta, con
  l'effetto sul costo.
- Approvazione che arriva mentre il cliente modifica la versione successiva: le due restano distinte e nessun
  contenuto si sovrascrive.
- Template modificato in WhatsApp Manager mentre una sua versione è in revisione nella dashboard: lo studio mostra il
  contenuto di Meta per la versione approvata e non tocca la bozza.
- Template con più lingue creato altrove: ogni lingua è una voce. Eliminarne una non tocca le altre.
- Template "in eliminazione" (messaggi inviati e non ancora consegnati): lo studio lo mostra così e non lo propone
  più.
- Template disattivato: non si può più inviare. Per riprenderlo si crea una nuova versione (TD3) o si duplica. Meta
  non consente di eliminarlo: lo studio non offre l'eliminazione e lo spiega, e una versione disattivata sostituita
  da una nuova resta su Meta.
- Template archiviato da Meta dopo 12 mesi senza invii: lo studio lo mostra "Archiviato", non usabile, e avvisa che
  Meta lo eliminerà dopo 28 giorni.
- Nome di una versione eliminata: resta bloccato per 30 giorni. Le versioni hanno sempre un nome nuovo, quindi non
  serve riusarlo.
- Valore reale di una variabile con a capo, tabulazioni o più spazi consecutivi: ripulito prima dell'invio, perché
  Meta lo rifiuta.
- Valore reale vuoto: si usa il valore di riserva. Una variabile non parte mai vuota.
- Parte variabile dell'indirizzo: il valore viene codificato. L'esempio dev'essere un indirizzo verosimile, perché chi
  rivede il template rifiuta indirizzi palesemente finti.
- Contenuto uguale a un altro template dell'account (corpo e piè di pagina): segnalato prima dell'invio a Meta.
- Nome tecnico già usato da un template creato altrove: lo studio sceglie il primo nome libero.
- Account WhatsApp collegato da due utenti della dashboard: entrambi vedono gli stessi template. Eliminare o
  modificare tocca anche l'altro, e la conferma lo dice.
- Connessione che passa a "da ricollegare" mentre il cliente compone: la bozza resta salvabile, "Manda a Meta" e le
  prove si bloccano.
- Orologio di sistema fermo: lo studio mostra l'ora dell'ultimo controllo riuscito, e "Aggiorna ora" funziona
  comunque.
- File d'esempio che scade su Meta: non conta per l'approvazione già data. Per gli invii vale il file conservato
  dalla dashboard.
- Numero collegato limitato o bloccato da Meta: valgono i blocchi d'invio della fase 1.
- Contatto senza nome: "Nome del contatto" prende il valore di riserva.

## Out of Scope

- Aiuto dell'IA nella scrittura (TD12).
- Template di autenticazione.
- Caroselli, offerte a tempo, catalogo e prodotti, Flow, pulsante "copia codice", intestazione con posizione,
  pulsanti di chiamata su WhatsApp.
- Più lingue dello stesso template gestite insieme; traduzione.
- Ricorso contro un rifiuto o un cambio di categoria: si fa da WhatsApp Manager, e lo studio lo indica.
- Libreria di modelli di Meta, salvo che offra l'italiano (Assumption 32).
- Passaggio dei template Marketing alla Marketing Messages API: da pianificare con la fase 3, prima del 13 aprile
  2027 (TD13).
- Ricezione in tempo reale degli eventi dei template (TD7).
- Scadenza personalizzata dei messaggi.
- Collegamento delle variabili alle colonne di un import e scelta del file per campagna: fase 3.
- Casella delle conversazioni: fase 4. Qui c'è solo l'invio dal registro (TD11).
- Statistiche di rendimento per template, oltre a stato e qualità.
- Addebito dei costi (D6).

## Assumptions

Scelte di prodotto
1. Categorie offerte: Marketing e Utilità (TD2). Lingua predefinita italiano; altre lingue selezionabili, una per
   template.
2. Al massimo 3 pulsanti per template, per restare leggibili. Le risposte rapide stanno insieme, non alternate agli
   altri tipi.
3. I template creati altrove sono in sola lettura; per cambiarli si duplicano.
4. Il valore di riserva è obbligatorio per ogni variabile, perché Meta rifiuta le variabili vuote.
5. Limite di 10 prove l'ora per numero collegato, perché la prova non diventi un canale di invio.
6. Prova e invio dal registro passano dall'invio singolo della fase 1, con gli stessi controlli: esclusioni,
   finestra, numero, invii disattivati, idempotenza, esito incerto mai ritentato.
7. I modelli di partenza coprono almeno: promozione, riattivazione dei clienti, invito a un evento, richiesta di
   recensione, auguri (Marketing); promemoria di appuntamento, aggiornamento su una richiesta, conferma di un ordine
   (Utilità).
8. Il listino parte dalle tariffe italiane di Marketing e Utilità lette su Meta (25) e si aggiorna quando Meta le
   cambia. La data di validità si mostra accanto a ogni stima.
9. Il testo fisso del pulsante di disiscrizione si aggiunge alle parole di disiscrizione riconosciute.
10. Una variabile può avere un nome fatto solo di lettere minuscole e trattini bassi (14).
11. La soglia "troppe variabili per la lunghezza del testo" non è pubblicata da Meta: la dashboard ne usa una
    prudente, che `/plan` fissa con esempi.

Fatti di Meta, verificati sulla documentazione ufficiale il 2026-12-14
(`D` = `https://developers.facebook.com/documentation/business-messaging/whatsapp/`)
12. Componenti (D/templates/components):
    - intestazione di testo: fino a 60 caratteri, una variabile, niente formattazione;
    - intestazione con file: immagine, video o documento;
    - corpo: fino a 1.024 caratteri;
    - piè di pagina: fino a 60 caratteri, solo testo;
    - pulsanti: fino a 10 in tutto, con al massimo 10 risposte rapide, 2 con indirizzo e 1 di chiamata. Etichetta fino
      a 25 caratteri. Indirizzo fino a 2.000 caratteri, con una sola variabile in fondo e un esempio obbligatorio.
      Numero di chiamata fino a 20 caratteri, con prefisso internazionale;
    - le risposte rapide formano un gruppo e gli altri pulsanti un altro: "risposta, sito, risposta" non è valido.

    La GIF esiste solo con la Marketing Messages API. La posizione è esclusa da questa fase.
13. Revisione (D/templates/template-review):
    - il corpo non può iniziare né finire con una variabile (errore 2388299);
    - troppe variabili rispetto alle parole vengono rifiutate (errore 2388293);
    - corpo e piè di pagina uguali a un altro template vengono rifiutati;
    - il numero di emoji può essere limitato;
    - ogni variabile vuole un esempio.
14. Variabili con nome (D/templates/overview): formato "NAMED", con gli esempi in `body_text_named_params` e
    `header_text_named_params`. I nomi ammettono solo lettere minuscole e trattini bassi. Nell'indirizzo di un
    pulsante la documentazione mostra solo `{{1}}`, anche nei template con nome (vedi 31).
15. Nome tecnico (D/templates/template-management): `^[a-z0-9_]+$`, fino a 512 caratteri. È unico per account
    WhatsApp e lingua (errore 2388024). L'italiano è `it`.
16. Categorie (D/templates/template-categorization):
    - dal 9 aprile 2025 un template mandato come Utilità che Meta giudica Marketing viene approvato come Marketing;
      il rifiuto per categoria errata esiste ancora;
    - un cambio di categoria dopo l'approvazione arriva con un giorno di preavviso, salvo per chi è già stato
      avvisato;
    - dal 1° dicembre 2026 un template che dovrebbe essere di autenticazione viene rifiutato un giorno dopo
      l'avviso;
    - contro un cambio di categoria si può fare ricorso entro 60 giorni, da WhatsApp Manager.
17. Stati letti via API: APPROVED, PENDING, REJECTED, PAUSED, DISABLED, IN_APPEAL, LIMIT_EXCEEDED, PENDING_DELETION,
    DELETED, ARCHIVED. Si può inviare solo un template APPROVED.
    - Motivi di rifiuto: ABUSIVE_CONTENT, INCORRECT_CATEGORY, INVALID_FORMAT, PROMOTIONAL, SCAM,
      TAG_CONTENT_MISMATCH, NONE.
    - Revisione e ricorso: fino a 24 ore ciascuno.
    - Un template non usato per 12 mesi viene archiviato, poi eliminato dopo 28 giorni.

    Riferimento: D/reference/whatsapp-business-account/message-template-api.
18. Modifiche (D/templates/template-management):
    - un template approvato si modifica al massimo 1 volta in 24 ore e 10 volte in 30 giorni;
    - un rifiutato o in pausa, senza limiti;
    - una modifica sostituisce tutti i componenti;
    - la categoria di un approvato non cambia;
    - un template in revisione non si può modificare (errore 2388039).

    Cosa parte durante la revisione di una modifica non è documentato: è il motivo di TD3.
19. Eliminazione (D/templates/template-management):
    - per nome si tolgono tutte le lingue; per identificativo e nome, una sola;
    - il nome di un approvato eliminato resta bloccato 30 giorni;
    - un template disattivato non si può eliminare;
    - un template in eliminazione resta in consegna fino a 30 giorni.
20. Tetto: 250 template per account WhatsApp, ogni lingua conta. Diventano 6.000 se l'azienda è verificata e almeno
    un numero ha il nome visualizzato approvato (D/templates/overview). Il numero collegato oggi resta a 250: verifica
    dell'azienda non superata e nome non approvato.
21. Qualità: verde, gialla, rossa, sconosciuta. Con la qualità rossa il template va in pausa 3 ore la prima volta,
    6 ore la seconda, e alla terza viene disattivato (D/templates/template-pausing, errori 132015 e 132016).
22. Lettura (`GET /{waba}/message_templates`): oltre a stato, categoria e componenti dà `correct_category` (categoria
    preannunciata), `previous_category`, `rejected_reason`, `quality_score`, `last_updated_time` e `health_status`.
    Paginazione con `limit` e `after`.
23. Limiti delle richieste (D/templates/overview): 100 creazioni di template l'ora per account WhatsApp. Le chiamate
    di gestione sono 200 l'ora per account, 5.000 l'ora con un numero registrato. Il controllo periodico (TD7) ne usa
    poche decine l'ora.
24. Eventi dei template (D/webhooks/override): `message_template_status_update`, `message_template_quality_update`,
    `message_template_components_update` e `template_category_update` non vanno mai all'indirizzo dedicato
    dell'account WhatsApp, solo a quello dell'app, oggi di zenith-book. Questo conferma D8 e TD7.
25. Prezzi in Italia, in euro, dal 1° ottobre 2026, invariati nel listino del 1° gennaio 2027: Marketing 0,0658 €,
    Utilità 0,0248 €. Dal 1° ottobre 2026 anche un template di Utilità inviato dentro le 24 ore si paga
    (D/pricing). Per i template la stima è quindi sempre "tariffa per numero di messaggi".
26. Marketing Messages API (D/marketing-messages/overview):
    - la Cloud API accetta template Marketing fino al 13 ottobre 2027;
    - gli account WhatsApp creati dal 13 aprile 2027 non possono inviare Marketing dalla Cloud API;
    - se il titolare ha spento il Marketing sulla Cloud API, l'invio è rifiutato con l'errore 131063.

    Vedi TD13.
27. File d'esempio (developers.facebook.com/docs/graph-api/guides/upload):
    - si carica con la Resumable Upload API (`POST /{app-id}/uploads`, poi il file), che restituisce un riferimento da
      mettere nell'esempio;
    - formati: JPEG, PNG, MP4, PDF;
    - la documentazione cita solo un token di accesso utente.

    Che basti il token dell'account del cliente, o serva un token della piattaforma, va provato (30).
28. Libreria di modelli di Meta (D/templates/template-library): `GET /message_template_library`, creazione con
    `library_template_name`. Tramite API solo Utilità; i modelli non personalizzati risultano approvati subito. Che
    esistano modelli in italiano non è documentato.
29. Invio al numero collegato stesso: Meta lo rifiuta con l'errore 131021 (D/support/error-codes).

Da verificare in `/plan` su un account reale, con letture o con la prima creazione vera
30. Quale token accetta il caricamento del file d'esempio: quello dell'account del cliente o uno della piattaforma.
    Se nessuno dei due funziona, le intestazioni con file escono da questa fase e restano solo quelle di testo.
31. La variabile in fondo all'indirizzo di un pulsante in un template con variabili con nome (`{{1}}`).
32. Se la libreria di Meta offre modelli in italiano. Se sì, `/plan` valuta di proporli come modelli di partenza di
    Utilità, che non richiedono attesa. Se no, restano fuori.
33. Il testo e il dato che arrivano quando il contatto preme una risposta rapida di un template inviato senza un dato
    esplicito.

## Open Questions (NEEDS CLARIFICATION)

Nessuna. Le scelte aperte sono state prese come Decisions (TD1-TD13) su delega dell'utente. I quattro punti da
provare su un account reale (30-33) non bloccano il piano: ognuno ha già la sua via d'uscita.

---
## Handoff
- Spec owner: Claude
- Plan agent: Claude
- Implementation agent: Claude
- Spec confidence: high
- Blocking questions: none
- Ready for /plan: yes — `whatsapp-fondamenta` è in produzione
