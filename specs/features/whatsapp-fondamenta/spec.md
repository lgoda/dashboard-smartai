# Spec: WhatsApp diretto — Fondamenta (fase 1 di 5)
<!-- type: feature -->
<!-- slug: whatsapp-fondamenta -->
<!-- created: 2026-12-13 -->

## Summary

Oggi la dashboard sa collegare un numero WhatsApp Business ufficiale (Embedded Signup in coesistenza), ma non
riceve nulla da Meta e non invia nulla: campagne e conversazioni passano da GoHighLevel. Questa fase costruisce
la base su cui poggiano le quattro fasi successive: ricezione verificata e idempotente degli eventi di Meta,
archivio dei messaggi e dei loro stati, anagrafica minima dei contatti, lista di esclusione per cliente, invio di
un singolo messaggio con i controlli fatti in un solo punto, e controllo periodico dello stato di numeri e account.
Da sola è rilasciabile: il cliente vede che il numero riceve, legge il registro dei messaggi, manda un messaggio
di prova e gestisce contatti ed esclusioni.

Il programma completo è diviso in cinque spec, ognuna rilasciabile da sola:

| Fase | Spec | Dipende da |
|---|---|---|
| 1 | `specs/features/whatsapp-fondamenta` (questa) | — |
| 2 | `specs/features/whatsapp-template-studio` | 1 |
| 3 | `specs/features/whatsapp-campagne-dirette` | 1, 2 |
| 4 | `specs/features/whatsapp-conversazioni` | 1 (2 per i template fuori finestra) |
| 5 | `specs/features/whatsapp-risposte-ia` | 1, 4 |

## Decisions (confermate dall'utente il 2026-12-13)

- D1. Una spec per fase.
- D2. Le conversazioni del numero collegato vivono solo nella dashboard. Nessun allineamento con GHL.
- D3. Volume atteso: fino a 250 messaggi di campagna al giorno per cliente.
- D4. Intervallo minimo tra due messaggi di una campagna: 1 minuto.
- D5. Tempi di campagna scelti dal cliente: giorni e fascia oraria (già esistenti), pausa tra i messaggi, data e
  ora di inizio, data di fine.
- D6. Costi di Meta: la dashboard stima e conta, non addebita. Il modulo di fatturazione non si tocca.
- D7. Fuori dalla prima versione: sequenze di più messaggi, OpenWA come canale di campagna, altri canali.
- D8. Gli eventi che Meta non consegna all'indirizzo dedicato (template, account, disiscrizioni dal menu di
  WhatsApp, qualità) si ottengono con un controllo periodico. Inoltro da zenith-book e app Meta dedicata restano
  possibili più avanti come acceleratori, senza cambiare il comportamento descritto qui.

## Constraints (valgono per tutte e cinque le fasi)

- V1. La dashboard è l'unico sistema che parla con Meta: invio, ricezione, template. Il token di Meta non esce mai
  dal server della dashboard: non va al browser, non va a n8n, non va nei log.
- V2. Tutte le scritture su messaggi, stati, contatti, esclusioni, template ed esiti di campagna avvengono dal
  server. Il browser legge solo i dati del proprio utente.
- V3. L'autorizzazione di ogni operazione deriva dal possesso, verificato dal server, di una connessione attiva.
  I flag di `user_services` decidono solo cosa mostrare: oggi ogni utente può modificarli da sé.
- V4. La verità sullo stato è su Meta. Gli eventi aggiornano in fretta; un controllo periodico riallinea ciò che
  gli eventi non portano o che si è perso.
- V5. Un "2xx" non è una consegna: un messaggio è consegnato solo quando arriva lo stato di consegna.
- V6. La coda resta in Postgres. Il lavoro a tempo parte da un orologio esterno che chiama rotte protette da un
  segreto passato in un'intestazione (mai nell'indirizzo). Le rotte tollerano chiamate doppie, mancate o in ritardo.
  Candidati per l'orologio, in ordine: Vercel Cron (da verificare in `/plan` che il piano consenta un giro al
  minuto), n8n come puro orologio (schema già usato da `/api/billing/sync-retell`), `pg_cron` con `pg_net`
  (disponibili ma non installati).
- V7. n8n resta solo il cervello dell'IA (fase 5) e, se scelto, l'orologio. Le nuove funzioni non usano mai la chiave
  `service_role` fuori dalla dashboard.
- V8. Nessuna nuova funzione si appoggia a chiavi salvate in chiaro (GHL, Retell, OpenAI) né allo scheduler n8n
  esistente. Quei problemi restano in attesa per decisione dell'utente.
- V9. Il percorso GHL esistente (campagne e pagina conversazioni GHL) continua a funzionare senza modifiche di
  comportamento.
- V10. Interfaccia e messaggi d'errore in italiano, registro formale. Gli errori di Meta non si mostrano grezzi.

## Rejected Alternatives

- Workflow n8n generico che invia a Meta: il token dovrebbe uscire dalla dashboard (la chiave di cifratura sta solo
  lì), i controlli (finestra, esclusioni, pausa, IA) si spargerebbero in più posti e gli stati non sarebbero unificati.
- Agenti Python su un server: secondo ambiente da distribuire e sorvegliare, segreti duplicati, nessun requisito
  che il resto non copra.
- Processo sempre acceso sul server di n8n: non serve con 250 messaggi al giorno e intervallo di almeno 1 minuto
  (D3, D4). Da riconsiderare se l'intervallo scende sotto i 10 secondi o se un giro non basta più (fase 3, A2).
- Attese dentro la funzione per distanziare i messaggi: fragili col limite di 60 secondi di Vercel.
- Inoltro degli eventi da zenith-book: rende i due prodotti dipendenti e chiede una modifica a zenith-book (D8).
- App Meta dedicata: nuova revisione di Meta e ricollegamento del numero già attivo (D8).
- Risposta "errore" a Meta quando l'elaborazione interna fallisce: provoca ritentativi per 7 giorni dell'intero
  lotto. Si registra l'evento, si risponde 200 e si rielabora all'interno.

## Actors

- Cliente: utente della dashboard con almeno un numero collegato. Vede e gestisce solo i propri numeri, messaggi,
  contatti ed esclusioni.
- Amministratore della piattaforma (ruolo `admin`): vede lo stato di tutte le connessioni, gli eventi da
  rielaborare e può disattivare gli invii di una connessione.
- Contatto: la persona che scrive o riceve su WhatsApp. Non usa la dashboard.
- Meta: invia gli eventi, accetta o rifiuta gli invii, decide stato e qualità di numeri e account.
- Orologio di sistema: chiamante automatico che avvia controllo periodico, pulizie e ritentativi interni.
- Operatore delle modifiche live: la persona che cambia la configurazione dell'app Meta condivisa (politica di
  pubblicazione: umana).

## User Journeys

### Primary flow
1. Il cliente collega un numero col flusso esistente. Al termine la dashboard registra su Meta il proprio indirizzo
   di ricezione per quell'account WhatsApp, lo rilegge per conferma e, se il titolare ha accettato nell'app di
   condividerla, chiede la cronologia.
2. Nella sezione WhatsApp Business il cliente vede, per ogni numero: collegamento, ricezione degli eventi (attiva o
   no, ora dell'ultimo evento), possibilità di inviare, qualità, limite di messaggistica, ora dell'ultimo controllo.
3. Un contatto scrive al numero. Entro pochi secondi il messaggio compare nel registro attività del numero e il
   contatto è in anagrafica.
4. Il cliente manda dal registro un messaggio di prova in testo libero a quel contatto e vede lo stato passare a
   inviato, consegnato, letto.
5. Il contatto risponde STOP. Entra nella lista di esclusione, riceve una sola conferma e il cliente lo vede come
   disiscritto.
6. Il cliente corregge nome e tag di un contatto, aggiunge o toglie numeri dalla lista di esclusione, importa un
   elenco di numeri da escludere.

### Alternative flows
- Connessione creata prima del rilascio: la ricezione si attiva senza che il cliente ricolleghi il numero. La
  cronologia precedente non è disponibile (vedi Edge Cases).
- Ricollegamento dello stesso numero: la ricezione viene riattivata e messaggi, contatti ed esclusioni già
  presenti restano.
- Messaggio scritto dall'app sul telefono: entra in archivio come messaggio in uscita "dal telefono".
- Messaggio con media: il file viene scaricato e conservato; il registro lo rende apribile.
- Evento firmato per un numero che la dashboard non conosce: risposta 200, nessuna elaborazione, contatore per
  l'amministratore.
- Il controllo periodico trova un cambiamento (numero scollegato, token non valido, qualità o limite cambiati,
  indirizzo dedicato sparito): lo stato si aggiorna e, se serve, parte un avviso.
- Contatto senza numero visibile (solo identificativo utente di Meta): viene archiviato e gli si può rispondere.
- Il cliente chiede la cancellazione dei dati di un contatto.
- L'amministratore disattiva gli invii di una connessione: da quel momento ogni invio è rifiutato con un motivo
  chiaro, la ricezione continua.

### Error flows
- Firma assente o non valida: richiesta rifiutata, nulla viene scritto, riga di log senza contenuti.
- Segreto dell'app o token di verifica non configurati sul server: errore 500, nessuna elaborazione.
- Registrazione dell'indirizzo dedicato non riuscita al collegamento: la connessione si salva, mostra "ricezione
  non attiva", parte un avviso e il controllo periodico riprova.
- Evento duplicato o fuori ordine: nessun doppio effetto, lo stato non torna indietro.
- Errore interno nell'elaborazione di un evento già registrato: Meta riceve comunque 200, l'evento resta in un
  elenco "da rielaborare" visibile all'amministratore e viene riprovato.
- Invio bloccato dai controlli (finestra chiusa, contatto escluso, numero non attivo, invii disattivati,
  destinatario uguale al numero collegato, testo vuoto): messaggio chiaro in italiano, nessuna chiamata a Meta.
- Meta rifiuta l'invio: il messaggio resta in archivio come fallito, col motivo in italiano e il codice di Meta.
- Meta non risponde entro il tempo limite: il messaggio è "esito incerto" e non viene ritentato da solo.
- Media scaduto, troppo grande o non scaricabile: segnaposto col motivo.
- Token non più valido: connessione "da ricollegare", invii bloccati, avviso al cliente e all'amministratore.
- Il titolare ha rifiutato di condividere la cronologia, o sono passate 24 ore dal collegamento: nota sulla
  connessione, nessun errore per il cliente.

## Acceptance Criteria

Ricezione
- AC1. Dato l'indirizzo di ricezione della dashboard, Quando Meta invia la verifica con il token corretto, Allora la
  risposta contiene la sfida ricevuta; con un token diverso la richiesta è rifiutata.
- AC2. Dato un evento con firma assente o non valida, Quando arriva, Allora è rifiutato con 401, nessun dato è
  scritto e il log non contiene il corpo dell'evento.
- AC3. Dato il server senza segreto dell'app o senza token di verifica, Quando arriva una richiesta di Meta, Allora
  risponde 500 e non elabora nulla.
- AC4. Dato un numero con ricezione attiva, Quando un contatto invia un testo, Allora entro 10 secondi il messaggio è
  in archivio, legato al numero e al contatto (creato se nuovo), e compare nel registro del solo cliente proprietario.
- AC5. Dato un evento già elaborato, Quando Meta lo rimanda, Allora non nasce un secondo messaggio né un secondo
  effetto (nessuna seconda conferma di disiscrizione, nessun secondo avviso).
- AC6. Dato un messaggio in stato "letto", Quando arriva in ritardo "inviato" o "consegnato", Allora lo stato resta
  "letto" e l'orario mancante viene completato.
- AC7. Dato un messaggio inviato, Quando arriva lo stato "fallito" con un codice d'errore, Allora il messaggio mostra
  "fallito" con il motivo in italiano e conserva il codice di Meta.
- AC8. Dato un evento firmato per un numero o un account non collegato alla dashboard, Quando arriva, Allora la
  risposta è 200, nessun messaggio è scritto e il contatore degli eventi ignorati visibile all'amministratore aumenta.
- AC9. Dato un evento con più messaggi e stati, Quando uno di essi non si riesce a elaborare, Allora gli altri sono
  elaborati e quello fallito compare nell'elenco "da rielaborare".
- AC10. Dato un evento firmato valido, Quando la dashboard risponde 200, Allora l'evento è già registrato in modo
  durevole; se la registrazione non riesce la risposta non è 200.

Indirizzo dedicato e controllo periodico
- AC11. Dato un collegamento appena completato, Quando la connessione è salvata, Allora l'indirizzo dedicato risulta
  registrato su Meta (riletto) e la connessione mostra "ricezione attiva"; se la registrazione fallisce mostra
  "ricezione non attiva" e il cliente vede un avviso.
- AC12. Data la connessione attiva creata prima del rilascio, Quando viene eseguita l'attivazione della ricezione,
  Allora passa a "ricezione attiva" senza azioni del cliente e un messaggio in arrivo di prova finisce in archivio.
- AC13. Data una connessione il cui indirizzo dedicato è stato rimosso su Meta, Quando passa il controllo periodico,
  Allora entro 15 minuti è ripristinato; se non si riesce, la connessione mostra "ricezione non attiva" e parte un avviso.
- AC14. Dato un numero il cui stato, qualità o limite cambia su Meta, o che viene scollegato dall'app sul telefono,
  Quando passa il controllo periodico, Allora entro 15 minuti la dashboard mostra il nuovo stato; se il numero non
  può più inviare, gli invii sono bloccati e parte un avviso.
- AC15. Dato un invio o un controllo a cui Meta risponde "token non valido", Allora la connessione diventa "da
  ricollegare", ogni invio successivo è rifiutato senza chiamare Meta e parte un avviso.
- AC16. Dato l'orologio di sistema fermo da più di 30 minuti, Quando l'amministratore apre la vista delle connessioni,
  Allora vede "controlli fermi dalle HH:MM" e ha ricevuto un avviso sul canale degli avvisi di piattaforma.

Coesistenza e media
- AC17. Dato un numero in coesistenza, Quando il titolare risponde dall'app sul telefono, Allora il messaggio compare
  in archivio come uscita "dal telefono" e la finestra di 24 ore del contatto non cambia.
- AC18. Dato un messaggio in arrivo con immagine, audio, video o documento entro 16 MB, Quando arriva, Allora entro
  1 ora il file è conservato e apribile dal solo cliente proprietario; oltre il limite o se il download fallisce
  compare un segnaposto col motivo.
- AC19. Dato un nuovo collegamento in cui il titolare ha accettato di condividere la cronologia, Quando il
  collegamento è salvato, Allora la cronologia è chiesta entro la scadenza di Meta e i messaggi ricevuti sono in
  archivio marcati "cronologia", senza generare avvisi, conferme di disiscrizione o aperture di finestra.
- AC20. Dato un messaggio in arrivo che porta solo l'identificativo utente di Meta e nessun numero, Quando arriva,
  Allora è archiviato, legato a un contatto, e il cliente può rispondergli.

Invio singolo
- AC21. Dato un contatto che ha scritto da meno di 23 ore e 30 minuti, Quando il cliente invia un testo libero, Allora
  Meta lo riceve, il messaggio è in archivio con l'identificativo di Meta e il suo stato segue gli eventi.
- AC22. Dato un contatto che non ha mai scritto o il cui ultimo messaggio è più vecchio di 23 ore e 30 minuti, Quando
  il cliente tenta un testo libero, Allora l'invio è bloccato prima di chiamare Meta e il messaggio spiega che serve
  un template.
- AC23. Dato un invio a cui Meta non risponde entro il tempo limite, Allora il messaggio è "esito incerto" e non viene
  ritentato; se poi arriva un evento di stato con il suo riferimento, passa allo stato reale.
- AC24. Dato un invio di template con una variabile vuota, Quando parte, Allora è bloccato prima di chiamare Meta.

Contatti ed esclusioni
- AC25. Dato un contatto non escluso, Quando invia un messaggio che coincide per intero con una parola di
  disiscrizione, Allora entra nella lista di esclusione con origine "parola chiave" e data, riceve una sola
  conferma e appare come disiscritto.
- AC26. Dato un invio marketing fallito con il codice di Meta "l'utente ha bloccato i messaggi marketing", Allora il
  contatto entra nella lista di esclusione con origine "Meta".
- AC27. Dato un contatto nella lista di esclusione, Quando parte un invio di template di categoria marketing, Allora è
  bloccato; per un template di servizio il cliente deve confermare in modo esplicito.
- AC28. Dato un numero nella lista di esclusione, Quando il cliente lo toglie, Allora deve confermare di avere un nuovo
  consenso e la rimozione è registrata con data e autore.
- AC29. Dato un elenco di numeri caricato dal cliente, Quando lo importa nelle esclusioni, Allora i numeri validi sono
  aggiunti con origine "importazione", quelli già presenti non sono duplicati e il riepilogo mostra i conteggi.

Sicurezza e privacy
- AC30. Dato il cliente A, Quando tenta di leggere o usare una connessione, un contatto, un messaggio o un media del
  cliente B, anche manipolando gli identificativi, Allora riceve un rifiuto e nessun dato di B.
- AC31. Dato un utente autenticato, Quando tenta dal browser di creare o modificare direttamente messaggi, stati,
  contatti, esclusioni o connessioni, Allora l'operazione è rifiutata.
- AC32. Dato un utente che ha attivato da sé il flag della sezione ma non possiede una connessione attiva, Quando
  chiama le funzioni di invio o lettura, Allora è rifiutato; se collega un numero, l'amministratore lo vede nella sua
  vista e può disattivarne gli invii.
- AC33. Data qualunque risposta al browser, riga di log o chiamata verso sistemi esterni diversi da Meta, Quando la si
  ispeziona, Allora non contiene il token di Meta né il segreto dell'app.
- AC34. Dato un contatto, Quando il cliente ne chiede la cancellazione, Allora messaggi, media e anagrafica sono
  eliminati; se era escluso resta solo il dato minimo per continuare a escluderlo.
- AC35. Dato un messaggio più vecchio del periodo di conservazione, Quando passa la pulizia giornaliera, Allora è
  eliminato insieme ai suoi media.
- AC36. Dato l'amministratore, Quando apre la vista delle connessioni, Allora vede per ognuna cliente, numero, stato,
  ricezione, ultimo evento, ultimo controllo, errori delle ultime 24 ore ed eventi da rielaborare.

## Edge Cases

- Connessione del 12 dicembre 2026: Meta concede la cronologia una sola volta ed entro 24 ore dal collegamento
  (scadenza 13 dicembre 2026, 23:44 UTC). Questa fase non sarà rilasciata in tempo: per quel numero la cronologia
  precedente si ottiene solo scollegandolo e ricollegandolo dopo il rilascio.
- Ricollegamento o nuova iscrizione dell'app senza indirizzo: Meta azzera l'indirizzo dedicato. Ogni iscrizione deve
  riportarlo e il controllo periodico deve accorgersi se manca.
- Senza indirizzo dedicato gli eventi vanno a zenith-book, che risponde 200 e li scarta: per Meta sono consegnati e
  non tornano. Il periodo scoperto va mostrato sulla connessione.
- Lo stesso numero collegato sia a zenith-book sia alla dashboard: non supportato. Lo scollegamento da zenith-book
  toglie l'app dall'account WhatsApp e spegne anche la dashboard: il controllo periodico lo rileva.
- Stato che arriva prima che l'invio sia registrato, o per un messaggio che la dashboard non conosce: nessun errore;
  il primo caso si riallinea, il secondo si ignora.
- Messaggio modificato o eliminato dal contatto o dal telefono: l'archivio segna la modifica o l'eliminazione, senza
  perdere il riferimento al messaggio.
- Parola di disiscrizione dentro una frase più lunga ("non fare stop alla consegna"): non è una disiscrizione.
- Contatto già escluso che riscrive STOP: nessuna seconda conferma.
- Conferma di disiscrizione che fallisce: l'esclusione resta valida.
- Disiscrizione fatta dal menu di WhatsApp: la dashboard la scopre solo al primo invio marketing rifiutato (AC26).
- Stesso contatto noto prima per numero (import) e poi per identificativo utente: va riconosciuto come uno solo
  usando l'associazione che Meta riporta negli stati di consegna.
- Numero in formato non valido o fisso: l'invio è bloccato prima di chiamare Meta.
- Lotto molto grande (fino a 1.000 aggiornamenti, 3 MB): va registrato e riconosciuto entro i tempi di risposta.
- Vocali, adesivi o posizione inviati dal telefono: Meta potrebbe non notificarli; nessun errore se mancano.
- Messaggio di tipo non supportato da Meta: archiviato come "non supportato" con il tipo dichiarato.
- Cambio di numero del contatto notificato da Meta: annotato sul contatto, senza fondere le anagrafiche.
- Cliente con più numeri: la lista di esclusione vale per tutti i suoi numeri (A7).
- Rotazione del segreto dell'app condivisa: interrompe la verifica della firma di entrambi i prodotti finché non è
  aggiornato in tutti e due.
- Connessione eliminata o account del cliente cancellato: messaggi, media, contatti ed esclusioni vengono eliminati.

## Out of Scope

- Creazione e gestione dei template (fase 2), campagne (fase 3), casella delle conversazioni (fase 4), IA (fase 5).
- Ricezione in tempo reale degli eventi di template, account e disiscrizioni dal menu di WhatsApp (D8).
- Modifiche a zenith-book.
- Sincronizzazione della rubrica del telefono: i nomi arrivano dal profilo WhatsApp, dagli import e dalle modifiche
  del cliente.
- Media della cronologia importata (restano segnaposto).
- Chat di gruppo, chiamate, catalogo, stato, etichette dell'app.
- Avvisi via email, SMS o WhatsApp al cliente (in questa fase gli avvisi sono dentro la dashboard).
- Correzione dei problemi noti: flag modificabili, chiavi in chiaro, chiave `service_role` nello scheduler n8n.
- Addebito dei messaggi (D6).
- Segmenti, campi personalizzati liberi, note e assegnazioni sui contatti: non si ricostruisce un CRM.

## Assumptions

Scelte di prodotto
1. Margine di sicurezza sulla finestra: il testo libero è consentito fino a 23 ore e 30 minuti dall'ultimo messaggio
   del contatto.
2. Parole di disiscrizione predefinite, confrontate sull'intero messaggio senza distinzione di maiuscole e
   punteggiatura: STOP, BASTA, CANCELLAMI, DISISCRIVIMI, NON SCRIVETEMI, UNSUBSCRIBE. Il cliente può aggiungerne.
3. La conferma di disiscrizione è un testo fisso, modificabile dal cliente, mai generato da un modello.
4. Conservazione predefinita: messaggi 12 mesi, media 90 giorni (vedi Open Questions 1).
5. Si conservano i media in arrivo fino a 16 MB; la cronologia importata non scarica media.
6. Dei messaggi in uscita si conserva il testo effettivamente inviato, con le variabili già sostituite.
7. La lista di esclusione è per cliente e vale su tutti i suoi numeri: è la scelta più prudente sul consenso.
8. Un'esclusione blocca le campagne e i template marketing; non impedisce di rispondere a chi scrive per primo.
9. Gli avvisi al cliente sono un elenco dentro la dashboard con segno di non letto; l'amministratore riceve gli
   avvisi di piattaforma anche su un canale esterno configurabile, separato dal traffico dei clienti.
10. Un invio dall'esito incerto non si ritenta in automatico: meglio un messaggio in meno che due.
11. Il controllo periodico gira almeno ogni 15 minuti per le connessioni attive e resta sotto il limite di richieste
    di gestione di Meta.
12. Finché i flag restano modificabili, un utente registrato può attivarsi la sezione e collegare un numero. Il danno
    è contenuto (Meta fattura il titolare del numero, i dati restano isolati) e l'amministratore vede e disattiva.

Prerequisiti operativi (modifiche live, fatte da una persona)
13. Sull'app Meta condivisa vanno iscritti a livello di app i campi per messaggi scritti dal telefono e cronologia.
    Prima va verificato cosa fa zenith-book quando li riceve per i propri account (oggi registra nei log i campi che
    non gestisce: il contenuto dei messaggi non deve finire nei log).
14. In produzione sono presenti segreto dell'app, token di verifica e chiave di cifratura del token.

Fatti di Meta, letti sulla documentazione ufficiale il 2026-12-13 (non provati su un account reale)
15. L'indirizzo dedicato si imposta per account WhatsApp al momento dell'iscrizione dell'app; precedenza: numero,
    account, app; una nuova iscrizione senza indirizzo lo rimuove; si rilegge dall'elenco delle app iscritte.
16. L'indirizzo dedicato riceve solo messaggi con i loro stati, messaggi scritti dal telefono, cronologia,
    sincronizzazione contatti e pochi altri campi. Template, account, qualità, limiti e preferenze marketing
    dell'utente vanno sempre all'indirizzo dell'app.
17. La firma è un HMAC-SHA256 del corpo grezzo col segreto dell'app. Che valga lo stesso segreto per l'indirizzo
    dedicato è dedotto, non scritto.
18. Meta ritenta per 7 giorni con frequenza decrescente; duplicati e fuori ordine sono possibili; un lotto arriva
    fino a 1.000 aggiornamenti e 3 MB.
19. Stati possibili: inviato, consegnato, letto, fallito, ascoltato (solo vocali). Lo stato riporta i dati di prezzo
    (categoria e tipo) e un riferimento libero scelto da chi invia.
20. Da aprile 2026 Meta usa identificativi utente per azienda: numero e `wa_id` possono mancare per chi ha un nome
    utente; lo stato di consegna riporta l'identificativo del destinatario.
21. Media in arrivo: indirizzo valido 5 minuti, identificativo scaricabile per 7 giorni. Limiti: immagine 5 MB, audio
    e video 16 MB, documento 100 MB. I media caricati durano 30 giorni.
22. Coesistenza: 20 messaggi al secondo, non aumentabili. I messaggi dall'app sono gratuiti e non aprono né
    allungano la finestra. Notificati con certezza: testo, immagine, video, documento, modifica, revoca.
23. Cronologia: una sola richiesta, entro 24 ore dal collegamento; copre 180 giorni di chat singole; i media solo
    per gli ultimi 14 giorni e a parte; il rifiuto del titolare arriva come errore dedicato.
24. Scollegamento: Meta lo notifica solo all'indirizzo dell'app. Motivi tipici: app non aperta per circa 14 giorni,
    cambio numero, scollegamento dall'app. Il token non scade da solo; si invalida se il cliente rimuove l'app.
25. Salute leggibile via API su account, numero e template (può inviare: sì, limitato, bloccato), più stato, qualità
    e limite di messaggistica del numero. Limite delle richieste di gestione: 200 l'ora per account (5.000 a regime).
26. Finestra di 24 ore dall'ultimo messaggio del contatto. Dal 1° ottobre 2026 i messaggi liberi sono gratuiti solo
    per i primi 1.000 al mese per numero, poi costano (Italia 0,0248 €); senza metodo di pagamento si fermano.
27. Un invio verso il numero collegato stesso viene rifiutato da Meta (osservato in zenith-book).

Da verificare in `/plan` su un account reale
28. Che l'indirizzo dedicato riceva solo i campi iscritti a livello di app.
29. Che la lettura della salute riveli un metodo di pagamento mancante.
30. Che i messaggi inviati via API compaiano nell'app sul telefono e che la lettura dal telefono non generi eventi.

## Open Questions (NEEDS CLARIFICATION)

1. Conservazione: vanno bene 12 mesi per i messaggi e 90 giorni per i media, uguali per tutti i clienti? Non blocca:
   in mancanza di risposta valgono questi valori.
2. Numero collegato il 12 dicembre: si accetta di partire senza cronologia, o il cliente lo ricollega dopo il
   rilascio per importarla? Non blocca.

---
## Handoff
- Spec owner: Claude
- Plan agent: Claude
- Implementation agent: Claude (codice), persona per le modifiche live sull'app Meta (assunzione 13)
- Spec confidence: high
- Blocking questions: none
- Ready for /plan: yes
