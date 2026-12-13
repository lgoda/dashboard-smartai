# Spec: WhatsApp diretto — Risposte dell'IA (fase 5 di 5)
<!-- type: feature -->
<!-- slug: whatsapp-risposte-ia -->
<!-- created: 2026-12-13 -->

## Summary

Oggi le risposte automatiche esistono solo sul WhatsApp non ufficiale (OpenWA), con un workflow n8n agganciato al
numero e un unico interruttore. Questa fase le porta sul numero WhatsApp Business ufficiale: il cliente accende e
spegne l'IA per numero e per singola conversazione; quando risponde una persona, dalla dashboard o dal telefono,
l'IA si ferma su quella conversazione e riparte dopo un tempo stabilito o a comando. n8n resta il cervello: riceve
dalla dashboard un evento già normalizzato, con il contesto della campagna, e risponde chiamando una rotta
autenticata della dashboard, che applica tutti i controlli (interruttori, finestra di 24 ore, cicli) prima di inviare.
n8n non vede mai il token di Meta. Se l'agente sbaglia o non risponde, al contatto non parte nulla e il cliente
riceve un avviso.

Dipende da `specs/features/whatsapp-fondamenta` (Decisions D1-D8, Constraints V1-V10, ricezione, invio singolo,
messaggi dal telefono, esclusioni, avvisi) e da `specs/features/whatsapp-conversazioni` (casella, chi ha scritto
ogni messaggio). Il contesto di campagna richiede `specs/features/whatsapp-campagne-dirette`.

## Actors

- Cliente: accende e spegne l'IA sui propri numeri e sulle singole conversazioni; sceglie quanto dura la
  sospensione dopo un intervento umano; scrive le note per l'assistente di una campagna.
- Amministratore della piattaforma: collega un agente a un numero (indirizzo dell'agente e segreto), lo scollega,
  rigenera il segreto, vede errori e sospensioni.
- Agente (workflow n8n): riceve gli eventi, decide la risposta, chiama la dashboard. Non parla con Meta.
- Contatto: scrive al numero e riceve le risposte.
- Titolare al telefono e operatore in dashboard: le persone il cui intervento ferma l'IA.
- Meta: consegna messaggi e stati.

## User Journeys

### Primary flow
1. L'amministratore collega un agente a un numero del cliente: indica l'indirizzo del workflow e ottiene un segreto
   da mettere nel workflow. Il numero mostra "agente collegato".
2. Il cliente accende l'IA su quel numero.
3. Un contatto scrive un testo. La dashboard archivia il messaggio, verifica che l'IA possa rispondere su quella
   conversazione e manda all'agente l'evento: messaggio, contatto, ultimi messaggi della conversazione, scadenza
   della finestra, contesto dell'eventuale campagna.
4. L'agente elabora e chiama la dashboard con il testo della risposta, indicando a quale evento risponde.
5. La dashboard ricontrolla tutto (interruttori, sospensioni, finestra, che la risposta riguardi ancora l'ultimo
   messaggio del contatto) e invia. Il messaggio compare nella conversazione con l'etichetta "IA".
6. Il cliente legge lo scambio nella casella e vede sulla conversazione "IA attiva".

### Alternative flows
- Interruttore del numero spento: l'IA non risponde in nessuna conversazione di quel numero; gli eventi non vanno
  all'agente.
- Interruttore della conversazione spento: l'IA tace solo lì, finché il cliente non lo riaccende.
- Intervento umano: una persona risponde dalla dashboard o dal telefono. Su quella conversazione l'IA si sospende per
  la durata scelta (predefinita 4 ore); ogni nuovo messaggio umano fa ripartire il conto. La conversazione mostra
  "IA sospesa fino alle HH:MM".
- Ripresa: allo scadere, l'IA risponde di nuovo a partire dal prossimo messaggio del contatto (non recupera quelli
  rimasti senza risposta, ma li riceve come contesto). Il cliente può riprendere prima con "Riattiva IA".
- Prima risposta dell'IA in una conversazione: la dashboard antepone una frase fissa che dichiara l'assistente
  virtuale.
- Risposta a una campagna: l'evento porta nome della campagna, testo inviato, pulsante premuto e le note per
  l'assistente scritte dal cliente.
- Campagna con risposte riservate alle persone: il cliente lo sceglie sulla campagna; nelle conversazioni nate da
  quella campagna l'IA resta spenta.
- L'agente chiede il passaggio a una persona: la conversazione diventa "richiede un operatore", l'IA si spegne lì e
  parte un avviso.
- L'agente segnala che il contatto non vuole più essere contattato: il contatto entra nella lista di esclusione con
  origine "IA"; il cliente può annullare.
- Messaggio non testuale (vocale, immagine, documento, posizione): non va all'agente; il contatto riceve al più una
  volta ogni 24 ore una frase fissa che chiede di scrivere, e la conversazione è segnata "da vedere".
- Più messaggi ravvicinati dello stesso contatto: l'agente li raggruppa; la dashboard accetta solo la risposta che
  riguarda l'ultimo.
- Scollegamento dell'agente o rigenerazione del segreto da parte dell'amministratore: il vecchio segreto smette
  subito di valere.

### Error flows
- Agente non raggiungibile, in errore o che non risponde entro il tempo limite: al contatto non parte nulla; la
  conversazione è segnata "l'IA non ha risposto" e parte un avviso al cliente.
- Errori ripetuti dell'agente su un numero: la dashboard smette di inoltrare per alcuni minuti, avvisa cliente e
  amministratore, poi riprova da sola con il messaggio successivo.
- Risposta dell'agente che arriva tardi, o dopo un nuovo messaggio del contatto, o dopo un intervento umano: scartata
  e registrata come "superata"; nulla viene inviato.
- Risposta dell'agente a finestra chiusa, a IA spenta o sospesa, su una conversazione di un altro numero, con testo
  vuoto o troppo lungo: rifiutata con un errore che dice il motivo; nulla viene inviato.
- Chiamata alla rotta di risposta con segreto assente o sbagliato: rifiutata; al terzo tentativo sbagliato di fila
  parte un avviso all'amministratore.
- Stessa risposta inviata due volte dall'agente (ritentativo): il contatto riceve un solo messaggio.
- Sospetto ciclo (risposte automatiche dall'altra parte, o troppe risposte dell'IA): l'IA si spegne su quella
  conversazione e parte un avviso.
- Messaggio del contatto consegnato da Meta in forte ritardo: non va all'agente; la conversazione è segnata "da
  vedere".
- Meta rifiuta l'invio della risposta: il messaggio è "fallito" nella conversazione; l'agente riceve l'esito
  negativo e non ritenta da sé.

## Acceptance Criteria

Interruttori
- AC1. Dato un numero senza agente collegato, Quando il cliente apre le impostazioni dell'IA, Allora l'interruttore è
  disattivato e spiega che serve un agente collegato dall'amministratore.
- AC2. Dato un numero con agente collegato e IA accesa, Quando un contatto invia un testo in una conversazione senza
  sospensioni, Allora l'agente riceve un evento entro 5 secondi e la risposta dell'agente arriva al contatto e
  compare nella conversazione con l'etichetta "IA".
- AC3. Dato l'interruttore del numero spento, Quando un contatto scrive, Allora nessun evento va all'agente e nessuna
  risposta dell'agente viene accettata per quel numero.
- AC4. Dato l'interruttore di una conversazione spento, Quando quel contatto scrive, Allora l'IA non risponde lì,
  mentre continua nelle altre conversazioni del numero.
- AC5. Dato un cambio di interruttore, Quando il cliente lo conferma, Allora vale dal messaggio successivo e una
  risposta dell'agente già in elaborazione viene scartata.

Intervento umano
- AC6. Data una conversazione con IA attiva, Quando una persona risponde dalla dashboard, Allora l'IA è sospesa lì
  per la durata scelta e la conversazione mostra fino a quando.
- AC7. Data una conversazione con IA attiva, Quando il titolare risponde dall'app sul telefono, Allora vale lo stesso
  comportamento di AC6 entro 10 secondi dall'arrivo del messaggio alla dashboard.
- AC8. Data una conversazione sospesa, Quando una persona scrive di nuovo, Allora il conto della sospensione riparte
  da quel messaggio.
- AC9. Data una sospensione scaduta, Quando il contatto scrive un nuovo messaggio, Allora l'IA risponde; i messaggi
  arrivati durante la sospensione non ricevono risposte automatiche a posteriori.
- AC10. Data una conversazione sospesa, Quando il cliente preme "Riattiva IA", Allora l'IA risponde dal messaggio
  successivo del contatto.
- AC11. Dato un messaggio di campagna o un invio di prova partiti dalla dashboard, Quando vengono inviati, Allora non
  contano come intervento umano e non sospendono l'IA.

Contratto con l'agente
- AC12. Dato un evento inviato all'agente, Quando lo si ispeziona, Allora contiene: identificativo dell'evento,
  numero collegato, conversazione, contatto (nome, numero o identificativo, tag, stato di disiscrizione), messaggio
  o messaggi nuovi, gli ultimi messaggi della conversazione con autore e ora, scadenza della finestra; e non contiene
  il token di Meta né altri segreti.
- AC13. Data una conversazione il cui ultimo messaggio di campagna risale a meno di 7 giorni, Quando parte l'evento,
  Allora contiene nome della campagna, testo inviato, pulsante premuto e note per l'assistente; altrimenti quel
  blocco è assente.
- AC14. Dato un evento inviato all'agente, Quando l'agente ne verifica la firma con il segreto del numero, Allora la
  verifica riesce; un evento alterato non la supera.
- AC15. Data una risposta dell'agente con segreto corretto, riferita all'ultimo messaggio del contatto e ricevuta
  entro 5 minuti da quel messaggio, Quando arriva, Allora la dashboard la invia e risponde all'agente con l'esito.
- AC16. Data una chiamata alla rotta di risposta senza segreto, con segreto sbagliato o con il segreto di un altro
  numero, Quando arriva, Allora è rifiutata e nulla viene inviato.
- AC17. Data la stessa risposta inviata due volte con la stessa chiave, Quando arriva la seconda, Allora il contatto
  non riceve un secondo messaggio e l'agente riceve lo stesso esito della prima, segnato come replica.
- AC18. Data una risposta riferita a un messaggio che non è più l'ultimo del contatto, o arrivata dopo un intervento
  umano o dopo 5 minuti, Quando arriva, Allora è scartata come "superata" e nulla viene inviato.
- AC19. Data una risposta a finestra chiusa o nei suoi ultimi 30 minuti, Quando arriva, Allora è rifiutata: l'IA non
  può inviare template.
- AC20. Data la richiesta dell'agente di passare a una persona, Quando arriva, Allora la conversazione è "richiede un
  operatore", l'IA è spenta lì e il cliente trova un avviso.
- AC21. Data la segnalazione dell'agente che il contatto non vuole più messaggi, Quando arriva, Allora il contatto
  entra nella lista di esclusione con origine "IA" e il cliente può annullare con una conferma.

Protezioni
- AC22. Dato un messaggio che coincide con una parola di disiscrizione o la pressione del pulsante di disiscrizione,
  Quando arriva, Allora non va all'agente: vale solo la conferma fissa della fase 1.
- AC23. Dato un messaggio inviato dall'azienda (dashboard, IA, campagna o telefono), Quando viene registrato, Allora
  non genera mai un evento verso l'agente.
- AC24. Dato un messaggio non testuale, Quando arriva con IA attiva, Allora l'agente non lo riceve, il contatto riceve
  la frase fissa al più una volta ogni 24 ore e la conversazione è "da vedere".
- AC25. Data una conversazione in cui l'IA ha già inviato 30 messaggi nelle ultime 24 ore, oppure in cui il contatto
  ha risposto 3 volte di fila entro 3 secondi o con lo stesso identico testo, Quando arriva un altro messaggio,
  Allora l'IA si spegne su quella conversazione e parte un avviso "possibile ciclo".
- AC26. Dato un messaggio del contatto che la dashboard riceve più di 10 minuti dopo l'ora in cui è stato scritto,
  Quando arriva, Allora non va all'agente e la conversazione è "da vedere".
- AC27. Data la prima risposta dell'IA in una conversazione, o la prima dopo 24 ore senza risposte dell'IA, Quando
  viene inviata, Allora inizia con la frase fissa che dichiara l'assistente virtuale.

Errori dell'agente
- AC28. Dato un agente che non accetta l'evento (irraggiungibile, errore, tempo scaduto) anche dopo un secondo
  tentativo, oppure che lo accetta ma non risponde entro 5 minuti, Allora al contatto non parte nulla, la
  conversazione è "l'IA non ha risposto" e il cliente trova un avviso.
- AC29. Dati 5 eventi consecutivi falliti su un numero, Quando arriva il successivo, Allora la dashboard non lo
  inoltra, segna le conversazioni "da vedere", avvisa cliente e amministratore e riprova da sola con un nuovo
  messaggio dopo 5 minuti; al primo successo tutto torna normale.
- AC30. Dato l'inoltro all'agente, Quando l'agente è lento o fermo, Allora la ricezione dei messaggi da Meta e la loro
  comparsa nella casella non rallentano.

Sicurezza e gestione
- AC31. Dato un utente che non è amministratore, Quando tenta di collegare o cambiare l'agente di un numero, Allora è
  rifiutato; il cliente può solo accendere e spegnere.
- AC32. Dato un indirizzo dell'agente non https o fuori dall'elenco degli host ammessi, Quando l'amministratore lo
  salva, Allora è rifiutato.
- AC33. Dato il segreto di un agente, Quando viene generato, Allora è mostrato una sola volta; dopo non è più
  leggibile, e rigenerandolo il precedente smette di valere subito.
- AC34. Dato l'agente del numero del cliente A, Quando chiama la rotta di risposta indicando una conversazione del
  cliente B, Allora è rifiutato e nulla viene inviato.
- AC35. Dato l'amministratore, Quando apre la vista degli agenti, Allora vede per ogni numero: agente collegato, IA
  accesa o spenta, eventi inoltrati, risposte inviate, scartate e fallite nelle ultime 24 ore, sospensioni in corso.
- AC36. Dato il numero con IA attiva, Quando il cliente apre la casella, Allora vede quanti messaggi liberi sono
  partiti nel mese, con quelli dell'IA distinti, rispetto ai 1.000 gratuiti.

## Edge Cases

- Risposta dell'agente e risposta di una persona nello stesso istante: vince la persona; la risposta dell'IA è
  scartata se non è già partita. Se è già partita, resta nella conversazione e l'IA si sospende comunque.
- Contatto che scrive mentre l'agente sta elaborando: la risposta in arrivo è superata; l'agente riceve un nuovo
  evento con tutti i messaggi.
- Sospensione che scade mentre il contatto sta aspettando: l'IA non riprende da sola una conversazione ferma; serve
  un nuovo messaggio del contatto o "Riattiva IA".
- Durata della sospensione "fino a riattivazione manuale": l'IA resta ferma finché il cliente non la riattiva.
- Interruttore del numero spento e riacceso: gli interruttori delle singole conversazioni e le sospensioni in corso
  restano come erano.
- Contatto disiscritto dalle campagne che scrive: l'IA può rispondere (ha scritto lui); non partono campagne.
- Vocali e adesivi inviati dal telefono: Meta potrebbe non notificarli (fase 1); in quel caso l'intervento umano non
  viene rilevato. Il cliente può spegnere l'IA sulla conversazione.
- Messaggio modificato dal contatto dopo che l'IA ha risposto: nessuna nuova risposta automatica.
- Reazione con emoji o pressione di un pulsante non di disiscrizione: il pulsante va all'agente come testo con
  l'etichetta; la sola reazione non genera eventi.
- Risposta dell'agente divisa in più messaggi: al più 3 per evento, inviati in ordine.
- Evento per una conversazione importata dalla cronologia: la cronologia non genera eventi.
- n8n riavviato: gli eventi in elaborazione vanno persi lì; per la dashboard sono "l'IA non ha risposto" allo scadere
  dei 5 minuti.
- Meta ritenta la consegna di un messaggio già inoltrato: l'agente non riceve un secondo evento.
- Superamento dei 1.000 messaggi liberi gratuiti del mese: le risposte dell'IA costano; il contatore lo mostra. Senza
  metodo di pagamento Meta le rifiuta: dopo 3 rifiuti di fila l'IA si spegne sul numero con un avviso.
- Numero scollegato o "da ricollegare": l'IA è di fatto ferma; gli interruttori tornano utilizzabili al ricollegamento.
- Lo stesso numero ha anche una sessione OpenWA: la coesistenza la fa cadere; i due sistemi di IA non convivono
  sullo stesso numero.

## Out of Scope

- Il contenuto degli agenti: prompt, strumenti, basi di conoscenza e modelli dei singoli clienti. In ambito c'è solo
  un agente di prova che rispetta il contratto, per verificare i criteri.
- Agenti Python o altri ambienti al posto di n8n (fase 1, Rejected Alternatives).
- Risposte dell'IA con template, media, pulsanti; risposte fuori dalla finestra di 24 ore.
- Trascrizione dei vocali e lettura delle immagini.
- L'IA che scrive per prima o che fa promemoria a chi non risponde (D7).
- Tetto mensile di spesa per le risposte dell'IA: c'è solo il contatore.
- L'IA sul canale OpenWA: resta com'è, con il suo interruttore.
- Aiuto dell'IA all'operatore (bozze di risposta, riassunti).
- Valutazione automatica della qualità delle risposte.
- Collegamento dell'agente fatto dal cliente in autonomia.

## Assumptions

Scelte di prodotto
1. L'interruttore del numero comanda: se è spento l'IA tace ovunque. L'interruttore della conversazione serve a
   spegnerla in un punto solo.
2. Sospensione dopo un intervento umano: 4 ore predefinite; il cliente sceglie per numero tra 1, 4, 12, 24 ore o
   "fino a riattivazione manuale".
3. Contano come intervento umano i messaggi scritti da una persona dalla dashboard (testo o template) e quelli
   scritti dall'app sul telefono. Non contano campagne, invii di prova, conferme di disiscrizione e messaggi dell'IA.
4. Il raggruppamento dei messaggi ravvicinati resta nell'agente; la dashboard garantisce la correttezza accettando
   solo la risposta riferita all'ultimo messaggio del contatto.
5. Tempi: 10 secondi perché l'agente accetti l'evento, un solo nuovo tentativo, 5 minuti perché arrivi la risposta.
6. Limiti: 3 messaggi dell'IA per evento, 30 per conversazione in 24 ore. Regolabili solo dall'amministratore.
7. La frase per i messaggi non testuali e quella che dichiara l'assistente virtuale sono testi fissi, modificabili
   dal cliente, mai generati dal modello. Valori predefiniti: "Al momento posso leggere solo messaggi di testo. Può
   scrivermi la sua richiesta?" e "Sono l'assistente virtuale di {nome dell'attività}."
8. L'evento porta gli ultimi 20 messaggi della conversazione.
9. Solo l'amministratore collega gli agenti, e solo verso gli host n8n della piattaforma: evita che dati di
   conversazione finiscano a indirizzi arbitrari.
10. Il segreto è per numero collegato, viaggia in un'intestazione (mai nell'indirizzo) e non è conservato in chiaro.
11. In caso di errore dell'agente il contatto non riceve nulla, nemmeno un messaggio di scuse: decide una persona.
12. Il contenuto delle conversazioni passa dall'agente a un fornitore di modelli linguistici: si assume coperto dai
    termini e dall'informativa della piattaforma, da confermare dal titolare.
13. Le note per l'assistente sono un campo di testo libero sulla campagna, facoltativo.

Stato attuale rilevante (verificato il 2026-12-13)
14. Per OpenWA l'agente è un indirizzo n8n salvato sull'istanza e la pausa disattiva l'inoltro dei messaggi; l'utente
    può impostare l'indirizzo da sé. Per il canale ufficiale il campo dell'indirizzo dell'agente esiste sulla
    connessione ma nessun codice lo usa.
15. In zenith-book il ponte verso l'IA per i messaggi in arrivo è scritto ma non collegato: non c'è un riferimento
    funzionante da copiare per questa fase.

Fatti di Meta, letti sulla documentazione ufficiale il 2026-12-13 (non provati su un account reale)
16. I messaggi scritti dall'app sul telefono arrivano alla dashboard come eventi distinti da quelli inviati via API:
    l'intervento dal telefono si riconosce direttamente, senza confronti sul testo.
17. Le risposte dell'IA sono messaggi liberi: valgono la finestra di 24 ore e i 1.000 messaggi gratuiti al mese per
    numero, poi il costo per messaggio (fase 4, assunzione 12).

Norme (dalle regole del progetto, non rilette oggi sul testo di legge)
18. Il regolamento europeo sull'IA chiede che chi interagisce con un sistema di IA ne sia informato (art. 50); da
    qui la frase fissa di AC27 (vedi Open Questions 1).

Da verificare in `/plan`
19. Che un riavvio o un rallentamento di n8n non faccia perdere eventi in modo silenzioso oltre quanto previsto da
    AC28.

## Open Questions (NEEDS CLARIFICATION)

1. Frase che dichiara l'assistente virtuale: va bene che la aggiunga sempre la dashboard alla prima risposta, con il
   testo predefinito indicato? Non blocca: in mancanza di risposta, sì.

---
## Handoff
- Spec owner: Claude
- Plan agent: Claude
- Implementation agent: Claude (dashboard), persona per l'agente di prova su n8n (politica di pubblicazione: umana)
- Spec confidence: medium — il contratto va provato con un agente reale e con il raggruppamento dei messaggi
- Blocking questions: none
- Ready for /plan: yes — la realizzazione richiede `whatsapp-fondamenta` e `whatsapp-conversazioni` rilasciate
