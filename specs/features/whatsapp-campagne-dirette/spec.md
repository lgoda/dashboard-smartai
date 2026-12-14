# Spec: WhatsApp diretto — Campagne dirette (fase 3 di 5)
<!-- type: feature -->
<!-- slug: whatsapp-campagne-dirette -->
<!-- created: 2026-12-13 -->

## Summary

Oggi una campagna WhatsApp richiede GoHighLevel: la dashboard tiene la coda, un workflow di GHL manda il messaggio
e la dashboard non sa se è arrivato. Questa fase aggiunge un secondo tipo di campagna, "WhatsApp diretto": il
cliente sceglie il numero collegato, un template approvato e come riempirne le variabili, decide giorni, fascia
oraria, pausa tra i messaggi, inizio e fine, e la dashboard invia da sola. Il cliente può mettere in pausa e
riprendere, vede l'esito di ogni contatto (in coda, inviato, consegnato, letto, fallito, risposto, disiscritto) e
la campagna si ferma da sola, con un avviso, quando qualcosa non va su Meta. Le campagne GHL restano come sono.

Dipende da `specs/features/whatsapp-fondamenta` (Decisions D1-D8, Constraints V1-V10, invio singolo, esclusioni,
stati dei messaggi, controllo periodico) e da `specs/features/whatsapp-template-studio` (template approvati,
variabili con esempio e valore di riserva).

## Actors

- Cliente: crea, lancia, mette in pausa, riprende ed elimina le proprie campagne; importa le liste.
- Amministratore della piattaforma: vede tutte le campagne dirette, lo stato del motore di invio, le pause
  automatiche; aggiorna il listino usato per le stime; regola le soglie d'errore.
- Contatto: riceve il messaggio, può rispondere o disiscriversi.
- Meta: accetta o rifiuta gli invii, comunica gli stati, applica limiti e pause.
- Orologio di sistema: fa partire il motore di invio una volta al minuto.
- Motore GHL esistente (scheduler n8n e rotta manuale): continua a servire le sole campagne GHL.

## User Journeys

### Primary flow
1. Il cliente crea una campagna e sceglie il canale: "WhatsApp diretto" oppure "GHL" (come oggi).
2. Per il canale diretto sceglie un numero collegato attivo e un template approvato di quel numero. Se il template
   ha un'intestazione con immagine, video o documento, sceglie il file da usare.
3. Importa i contatti da file: indica le colonne (telefono, nome, e qualunque altra colonna voglia usare nel
   messaggio), poi legge il riepilogo: validi, senza cellulare, doppioni, già presenti nella campagna, esclusi
   perché nella lista di esclusione. Accetta la dichiarazione sul consenso.
4. Collega ogni variabile del template a un campo del contatto, a una colonna dell'import o a un testo fisso, con il
   valore di riserva. Vede l'anteprima del messaggio su tre contatti reali della lista.
5. Imposta i tempi: giorni, fascia oraria, fuso, limite giornaliero, pausa tra i messaggi (fissa, oppure casuale tra
   un minimo e un massimo; mai meno di 1 minuto), data e ora di inizio e data di fine, entrambe facoltative.
6. Apre il controllo di prontezza: un elenco di voci con esito, il costo stimato e la data prevista di fine.
7. Lancia. La campagna diventa "attiva" (o "programmata" se l'inizio è nel futuro).
8. Mentre gira vede avanzamento, ora del prossimo invio, esito per contatto e metriche. Può mettere in pausa e
   riprendere.
9. Quando non restano contatti da inviare la campagna diventa "completata" e mostra il riepilogo finale con il
   conteggio dei messaggi a pagamento.

### Alternative flows
- Pausa manuale: da subito non parte più nulla; l'eventuale messaggio già in invio si conclude e il suo esito è
  registrato. La campagna è "in pausa".
- Ripresa: il controllo di prontezza viene rifatto; se passa, l'invio riparte dal contatto successivo e la pausa tra
  i messaggi ricomincia dal momento della ripresa.
- Modifica dei tempi con la campagna attiva o in pausa: vale dal prossimo invio.
- Cambio di template con la campagna in pausa: consentito; richiede di ricollegare le variabili e di ripassare il
  controllo di prontezza. Vale solo per i contatti non ancora inviati. Il numero non si cambia dopo il primo invio.
- Nuovo import su una campagna esistente: i contatti già presenti nella campagna non vengono aggiunti una seconda volta.
- Passaggio da GHL al diretto: da una campagna GHL in pausa il cliente sposta i contatti ancora in coda in una nuova
  campagna diretta. Nella campagna d'origine quei contatti risultano "spostati" e non verranno più inviati da GHL.
- Campagna programmata: all'ora di inizio il controllo di prontezza viene rifatto in automatico; se passa parte, se
  non passa va in pausa automatica con il motivo.
- Pausa automatica: la campagna si ferma da sola, mostra motivo e rimedio, parte un avviso. Riparte solo quando il
  cliente la riprende.
- Limite di messaggistica di Meta raggiunto: unica pausa automatica temporanea. Gli invii si fermano fino al
  giorno di invio successivo e ripartono da soli; il contatto rifiutato torna in coda; parte un avviso che consiglia
  di abbassare il limite giornaliero.
- Data di fine raggiunta con contatti ancora in coda: la campagna diventa "scaduta" e quei contatti "non inviati".
  Il cliente può riaprirla indicando una nuova data di fine.
- Eliminazione: la campagna sparisce dall'elenco, i contatti in coda non vengono più inviati, dati e registro restano
  per il periodo di conservazione.
- Campagne GHL: creazione, import e invio restano come oggi.

### Error flows
- Controllo di prontezza non superato su una voce bloccante: il lancio è impedito e ogni voce spiega cosa fare.
- Meta rifiuta un invio con un errore passeggero: il contatto viene riprovato più tardi, fino al numero massimo di
  tentativi.
- Meta rifiuta un invio con un errore definitivo: il contatto è "fallito" con il motivo in italiano.
- Meta non risponde: il contatto è "esito incerto", non viene riprovato; se arriva poi uno stato, passa a quello.
- Troppi errori: pausa automatica "troppi errori", con il dettaglio dei motivi.
- Template messo in pausa, disattivato, eliminato o non più approvato; numero scollegato o bloccato; token non
  valido; problema di pagamento; account limitato; ricezione degli eventi non attiva: pausa automatica col motivo.
- Variabile senza valore né riserva al momento dell'invio: il contatto è "fallito" per dati mancanti, senza chiamare
  Meta.
- Motore di invio fermo (l'orologio non chiama): l'amministratore riceve un avviso; il cliente vede sulla campagna
  "nessun invio dalle HH:MM" con la spiegazione.
- File di import non leggibile o senza colonna del telefono: errore nella procedura, nulla viene importato.

## Acceptance Criteria

Creazione e lancio
- AC1. Dato un cliente con un numero collegato attivo e un template approvato, Quando crea una campagna diretta,
  Allora può scegliere solo numeri propri e template approvati, di struttura supportata, di quel numero.
- AC2. Dato un file con contatti doppi, numeri non cellulari, numeri già presenti nella campagna e numeri in lista di
  esclusione, Quando lo importa, Allora solo i contatti validi e non esclusi entrano in coda e il riepilogo riporta il
  conteggio di ogni gruppo scartato con il motivo.
- AC3. Dato un import, Quando il cliente non accetta la dichiarazione sul consenso, Allora nulla viene importato; se
  accetta, testo, data e autore della dichiarazione restano registrati.
- AC4. Dato un template con variabili, Quando il cliente non ha collegato una variabile o le manca il valore di
  riserva, Allora il lancio è impedito.
- AC5. Data una lista importata, Quando il cliente apre l'anteprima, Allora vede il messaggio come lo riceveranno tre
  contatti reali, con le variabili sostituite e la riserva dove il dato manca.
- AC6. Dato il controllo di prontezza, Quando il cliente lo apre, Allora vede una voce con esito per: numero attivo e
  in grado di inviare, ricezione eventi attiva, template approvato, variabili complete, file dell'intestazione
  disponibile, pagamento su Meta, limite di messaggistica rispetto a limite giornaliero e dimensione della lista,
  consenso, pulsante di disiscrizione, coerenza dei tempi, abilitazione dell'account all'invio marketing.
- AC7. Data una voce bloccante non superata, Quando il cliente tenta il lancio, Allora è impedito; date solo voci di
  avviso, il lancio richiede una conferma esplicita per ciascuna.
- AC8. Dato il controllo di prontezza, Quando è mostrato, Allora riporta il costo stimato (contatti in coda per la
  tariffa della categoria del template, con data del listino) e la data prevista di fine con i tempi scelti.
- AC9. Data una campagna con inizio nel futuro, Quando arriva quell'ora, Allora entro 2 minuti parte se il controllo di
  prontezza passa, oppure va in pausa automatica col motivo se non passa.

Tempi di invio
- AC10. Data una campagna attiva, Quando il motore invia, Allora ogni messaggio parte in un giorno consentito e dentro
  la fascia oraria, calcolati nel fuso della campagna.
- AC11. Data una campagna con pausa fissa di N minuti, Quando partono due messaggi consecutivi, Allora tra i due
  passano almeno N minuti e, in condizioni normali, non più di N più 2 minuti.
- AC12. Data una campagna con pausa casuale tra un minimo e un massimo, Quando partono messaggi consecutivi, Allora
  ogni distanza sta tra il minimo e il massimo più 2 minuti, e le distanze non sono tutte uguali.
- AC13. Dato un cliente che imposta una pausa inferiore a 1 minuto, Allora il valore è rifiutato.
- AC14. Data una campagna che ha già inviato oggi quanto il limite giornaliero, calcolato sul giorno del suo fuso,
  Quando passa il motore, Allora non parte nulla fino al giorno di invio successivo.
- AC15. Data una campagna con data di fine passata e contatti in coda, Quando passa il motore, Allora non parte nulla,
  la campagna è "scaduta" e quei contatti sono "non inviati".
- AC16. Dato il motore fermo per 30 minuti, Quando riparte, Allora ogni campagna invia al più un messaggio per giro
  rispettando la propria pausa: nessuna raffica di recupero.

Pausa e ripresa
- AC17. Data una campagna attiva, Quando il cliente la mette in pausa, Allora nessun nuovo messaggio parte dopo la
  conferma; il messaggio eventualmente già in invio ha il suo esito registrato.
- AC18. Data una campagna in pausa manuale o automatica, Quando il cliente la riprende, Allora il controllo di
  prontezza viene rifatto: se passa l'invio riparte dal contatto successivo, se non passa la campagna resta in pausa
  con il motivo.
- AC19. Data una pausa automatica diversa dal limite di messaggistica, Quando la causa si risolve da sola, Allora la
  campagna resta in pausa finché il cliente non la riprende.

Un solo invio per contatto
- AC20. Dato lo stesso numero presente in due import della stessa campagna, Quando la campagna gira, Allora quel
  numero riceve un solo messaggio.
- AC21. Dati due giri del motore che si sovrappongono o una chiamata doppia dell'orologio, Quando elaborano la stessa
  campagna, Allora nessun contatto riceve due messaggi e la pausa tra i messaggi è rispettata.
- AC22. Dato un contatto preso in carico per cui la richiesta a Meta non è mai partita (arresto a metà), Quando il
  motore riparte, Allora il contatto torna in coda.
- AC23. Dato un contatto per cui la richiesta a Meta è partita ma l'esito non è stato registrato, Allora il contatto è
  "esito incerto", non viene mai riprovato in automatico e, se arriva uno stato da Meta, passa a quello stato.
- AC24. Dato un errore passeggero di Meta, Quando il contatto viene riprovato, Allora i tentativi non superano 3 in
  totale, ognuno dentro giorni e fascia, e dopo l'ultimo il contatto è "fallito".
- AC25. Dato un utente autenticato, Quando tenta dal browser di riportare "in coda" un contatto già inviato o di
  cambiarne l'esito, Allora l'operazione non produce un secondo invio e l'esito registrato non cambia.

Convivenza con GHL
- AC26. Data una campagna diretta attiva di un cliente che ha anche GHL configurato, Quando gira lo scheduler GHL
  esistente (n8n o rotta manuale), Allora non prende in carico nessun contatto di quella campagna e non ne cambia lo
  stato.
- AC27. Data una campagna GHL attiva, Quando gira il motore diretto, Allora non la tocca; creazione, import e invio
  GHL si comportano come prima del rilascio.
- AC28. Data una campagna GHL in pausa con contatti in coda, Quando il cliente li sposta in una nuova campagna
  diretta, Allora compaiono in coda nella nuova, risultano "spostati" nella vecchia e nessuno dei due motori può
  inviarli due volte.

Esiti e metriche
- AC29. Dato un messaggio di campagna, Quando Meta comunica inviato, consegnato, letto o fallito, Allora l'esito del
  contatto si aggiorna entro 10 secondi dall'evento e non torna mai a uno stato precedente.
- AC30. Dato un contatto che scrive entro 7 giorni dal messaggio di campagna, Quando il messaggio arriva, Allora il
  contatto risulta "ha risposto" nella campagna più recente che gli ha scritto.
- AC31. Dato un contatto che risponde con una parola di disiscrizione o preme il pulsante di disiscrizione, Allora
  risulta "disiscritto" (non "ha risposto"), entra nella lista di esclusione e non riceve altre campagne.
- AC32. Dato un contatto in coda che entra nella lista di esclusione dopo l'import, Quando arriva il suo turno, Allora
  non viene inviato e risulta "escluso".
- AC33. Data una campagna, Quando il cliente apre il dettaglio, Allora vede: totale, in coda, inviati, consegnati,
  letti, risposte, disiscritti, falliti per motivo, esclusi per motivo, incerti, messaggi a pagamento per categoria,
  inviati oggi, prossimo invio previsto, data prevista di fine.
- AC34. Dato un contatto fallito, Quando il cliente lo guarda, Allora legge il motivo in italiano; il codice di Meta è
  disponibile nel dettaglio.

Pause automatiche e avvisi
- AC35. Dato il template della campagna messo in pausa, disattivato, eliminato o non più approvato, Quando il motore o
  il controllo periodico lo rileva, Allora la campagna va in pausa automatica entro 15 minuti (subito, se a dirlo è
  un invio rifiutato) con motivo e rimedio, e parte un avviso.
- AC36. Dato il numero scollegato, bloccato o "da ricollegare", un problema di pagamento, un account limitato o la
  ricezione eventi non attiva, Allora vale lo stesso comportamento di AC35 per tutte le campagne di quel numero.
- AC37. Dati almeno 10 invii recenti di cui il 30% o più falliti in modo definitivo sugli ultimi 20, oppure 5
  fallimenti consecutivi, oppure 3 esiti incerti consecutivi, Allora la campagna va in pausa automatica "troppi
  errori" con il dettaglio dei motivi.
- AC38. Dato un invio rifiutato per limite di messaggistica raggiunto, Allora il contatto torna in coda senza consumare
  un tentativo, la campagna non invia fino al giorno di invio successivo, riparte da sola e parte un avviso.
- AC39. Data qualunque pausa automatica, Quando avviene, Allora il cliente trova un avviso nella dashboard con campagna,
  motivo, ora e cosa fare, e l'amministratore la vede nella sua vista.

Sicurezza e controllo
- AC40. Dato il cliente A, Quando tenta di leggere, lanciare, mettere in pausa o modificare una campagna del cliente
  B, o di usare un numero o un template di B, Allora riceve un rifiuto e nessun dato di B.
- AC41. Dato il motore di invio, Quando viene chiamato senza il segreto corretto nell'intestazione, Allora risponde con
  un rifiuto e non invia nulla.
- AC42. Dato l'amministratore, Quando apre la vista delle campagne dirette, Allora vede per ognuna cliente, numero,
  stato, ultimo invio, errori recenti, eventuale motivo di pausa, e l'ora dell'ultimo giro del motore.
- AC43. Data una campagna attiva dentro giorni e fascia che non invia da più di 30 minuti oltre la propria pausa,
  Quando il cliente apre il dettaglio, Allora legge il motivo (limite giornaliero, limite di Meta, motore fermo) e
  l'amministratore ha ricevuto un avviso se il motivo è il motore fermo.

## Edge Cases

- Cambio dell'ora legale: nel giorno del cambio nessun messaggio parte fuori fascia e nessun contatto è inviato due
  volte; il conteggio giornaliero segue il giorno locale. (Il codice GHL attuale conta sul giorno UTC: non va copiato.)
- Fascia che finisce mentre un invio è in corso: quell'invio si conclude, il successivo aspetta la fascia seguente.
- Limite giornaliero superiore a quanto la fascia e la pausa permettono (9 ore con pausa di 1 minuto fanno al massimo
  540 invii): il controllo di prontezza lo segnala e usa il valore reale per la stima.
- Più campagne attive sullo stesso numero o sullo stesso portafoglio Meta: ognuna ha la propria pausa; il limite di
  messaggistica è condiviso, quindi il controllo di prontezza somma i limiti giornalieri.
- Stesso contatto in due campagne attive: consentito, con avviso all'import. Meta può comunque rifiutare il secondo
  messaggio marketing ravvicinato.
- Rifiuto di Meta per troppi messaggi marketing ricevuti da quel destinatario: arriva come stato "fallito" dopo
  l'invio. Un solo nuovo tentativo, non prima di 24 ore; poi "fallito".
- Messaggio trattenuto da Meta per valutare la qualità di un template nuovo: per la dashboard è "inviato"; l'esito
  reale arriva dopo come consegnato o fallito.
- Destinatario non su WhatsApp, numero inesistente, utente che ha bloccato l'azienda: "fallito" definitivo, conta per
  la soglia d'errore.
- Destinatario con prefisso degli Stati Uniti: Meta non consegna messaggi marketing; "fallito" definitivo e avviso
  all'import.
- Numeri non italiani: la stima usa la tariffa italiana e lo dichiara.
- Errore di parametri o di formato del template ripetuto su 3 contatti di fila: pausa automatica "configurazione del
  template", non è un problema dei contatti.
- Template che Meta riclassifica da Utilità a Marketing a campagna avviata: la campagna continua, la stima e il
  conteggio usano la nuova categoria, parte un avviso sul costo.
- File dell'intestazione scaduto su Meta a campagna in corso (dopo 30 giorni): va rinnovato in automatico prima della
  scadenza; se non si riesce, pausa automatica.
- Pausa richiesta nello stesso istante in cui il motore prende un contatto: al più un messaggio parte ancora.
- Campagna eliminata o scaduta con un tentativo in attesa: il tentativo non parte.
- Contatto cancellato su richiesta (fase 1) mentre è in coda: non viene inviato.
- Ricezione eventi che cade a campagna attiva: senza eventi non si vedono risposte né STOP, quindi pausa automatica.
- Campagna completata e risposta che arriva dopo: l'esito "ha risposto" si aggiorna comunque entro i 7 giorni.
- Lista più grande del limite di messaggistica: la campagna dura più giorni; la stima di fine lo mostra.
- Import con più di 1.000 contatti: conteggi e avanzamento restano corretti (le letture sono a pagine da 1.000).
- Le due campagne GHL attive oggi (3.884 contatti in coda, ultimo invio il 27 agosto 2026): restano campagne GHL. Il
  loro fermo non viene né indagato né corretto qui.

## Out of Scope

- Sequenze di più messaggi e promemoria a chi non risponde (D7).
- OpenWA come canale di campagna; SMS ed email (D7).
- Allineamento di contatti, esiti o conversazioni verso GHL (D2).
- Indagine e correzione del fermo delle campagne GHL attive: conviene una spec di tipo bug a parte.
- Modifiche allo scheduler n8n esistente e alla sua chiave `service_role` (V8).
- Addebito dei messaggi al cliente (D6).
- Tetto di frequenza tra campagne diverse dello stesso cliente; prove A/B; segmenti per tag; invio a un'ora diversa
  per ogni contatto.
- Reinvio manuale ai contatti "falliti" o "esito incerto" dentro la stessa campagna.
- Statistiche sui clic dei link.
- Avvisi fuori dalla dashboard (vedi Open Questions 1).

## Assumptions

Scelte di prodotto
1. Il canale (diretto o GHL) si sceglie alla creazione e non si cambia: le campagne esistenti restano GHL.
2. Capacità: un giro del motore al minuto, al più un messaggio per campagna per giro. Con D3 e D4 basta: 250
   messaggi al giorno stanno in una fascia di poco più di 4 ore con pausa di 1 minuto. Il disegno regge fino a
   circa 30 campagne che devono inviare nello stesso minuto; oltre, o con pause sotto i 10 secondi, va rivalutato il
   processo sempre acceso (fase 1, Rejected Alternatives).
3. Precisione dei tempi: lo scarto rispetto all'orario previsto è di al più 2 minuti; l'orologio può avere un
   ritardo di 1 minuto.
4. Stati della campagna: bozza, programmata, attiva, in pausa, in pausa automatica (con motivo), completata, scaduta,
   eliminata.
5. Esito di consegna del contatto: in coda, in invio, inviato, consegnato, letto, fallito (motivo), esito incerto,
   escluso (motivo), non inviato, spostato. In più, separati: "ha risposto", "disiscritto", pulsante premuto.
6. Una risposta è attribuita alla campagna più recente che ha scritto a quel contatto negli ultimi 7 giorni.
7. "Letti" è un minimo: chi ha disattivato le conferme di lettura non risulta.
8. Tentativi: errori passeggeri al più 3 in totale, a distanza crescente (almeno 5 minuti, 30 minuti, 2 ore); limite
   di Meta per destinatario: 1 solo nuovo tentativo dopo almeno 24 ore.
9. Soglia "troppi errori": 30% di fallimenti definitivi sugli ultimi 20 invii con almeno 10 invii, o 5 fallimenti
   di fila, o 3 esiti incerti di fila. Regolabile solo dall'amministratore.
10. Nessuna pausa automatica riparte da sola, tranne quella per limite di messaggistica: riprendere dopo una pausa
    per bassa qualità senza cambiare nulla porta alla disattivazione del template.
11. Voci bloccanti del controllo di prontezza: numero, ricezione eventi, template, variabili, file dell'intestazione,
    lista non vuota, consenso, abilitazione all'invio marketing, tempi non validi. Voci di avviso con conferma:
    pagamento non verificabile, limite di messaggistica, pulsante di disiscrizione assente su un template marketing,
    data di fine troppo vicina, contatti presenti in altre campagne attive.
12. Stima del costo: contatti in coda per la tariffa italiana della categoria del template. Conteggio a consuntivo:
    dai dati di prezzo che Meta allega allo stato di ogni messaggio. Il listino è un dato che l'amministratore
    aggiorna, con la data di validità.
13. Gli avvisi al cliente sono quelli dentro la dashboard definiti nella fase 1.
14. Dichiarazione di consenso: resta il testo attuale dell'import. Se il file ha colonne con data o fonte del
    consenso, si possono indicare e vengono conservate come prova.
15. Conservazione: contatti e dati importati di una campagna conclusa seguono il periodo della fase 1; restano i
    numeri aggregati e la dichiarazione di consenso.
16. La separazione dal motore GHL deve reggere anche se lo scheduler n8n resta com'è oggi.

Stato attuale rilevante (verificato il 2026-12-13)
17. Lo scheduler n8n e la rotta manuale leggono tutte le campagne attive con contatti in coda, senza distinguere il
    canale, e rimettono in coda ogni contatto fermo "in lavorazione" da più di 30 minuti: applicato a una campagna
    diretta, il primo comportamento la corromperebbe e il secondo produrrebbe doppi invii (AC22, AC23, AC26).
18. Il browser oggi può inserire e modificare i propri contatti di campagna: per il canale diretto l'esito degli
    invii non deve dipendere da dati scrivibili dal browser (AC25).
19. L'import toglie i doppioni solo dentro lo stesso file: per il canale diretto il controllo vale sull'intera
    campagna (AC20).

Fatti di Meta, letti sulla documentazione ufficiale il 2026-12-13 (non provati su un account reale)
20. Limite di messaggistica: utenti unici raggiunti fuori finestra in 24 ore mobili, per portafoglio aziendale e
    condiviso tra i suoi numeri. Portafoglio nuovo: 250. Sale a 2.000 con la verifica dell'azienda o dopo 2.000
    messaggi consegnati in 30 giorni con buona qualità; poi 10.000, 100.000, illimitato.
21. Tetto per destinatario sui messaggi marketing: variabile, deciso da Meta su tutte le aziende; il rifiuto arriva
    come stato fallito; si può riprovare dopo almeno 24 ore, i tentativi ripetuti peggiorano la situazione.
22. Velocità: 20 messaggi al secondo in coesistenza; stesso destinatario: 1 messaggio ogni 6 secondi.
23. Errori passeggeri (si riprova): limiti di velocità dell'app, dell'account e del numero; servizio non disponibile;
    manutenzione del numero. Errori definitivi: non consegnabile; utente che ha fermato i messaggi marketing;
    parametri o formato del template; esperimento di Meta. Errori che fermano la campagna: template in pausa,
    disattivato o inesistente; problema di pagamento; account bloccato o limitato; limite per sospetto spam; token
    non valido; numero non registrato; marketing non abilitato sull'account.
24. Template nuovo o non verde: Meta può trattenere i messaggi per valutarne la qualità e scartarli se il riscontro è
    negativo.
25. Prezzi per messaggio consegnato, listino Italia in vigore dal 1° ottobre 2026: Marketing 0,0658 €, Utilità
    0,0248 € (anche dentro le 24 ore). Cambiano solo il primo giorno di gennaio, aprile, luglio, ottobre, con un mese di preavviso.
26. Un Tech Provider non ha linea di credito: Meta fattura il cliente, che deve avere un metodo di pagamento sul
    proprio account WhatsApp. Senza, gli invii falliscono con l'errore di pagamento.
27. Meta non consegna messaggi marketing a numeri degli Stati Uniti.
28. I messaggi marketing via Cloud API finiscono: dal 13 aprile 2027 per gli account nuovi, dal 13 ottobre 2027 per
    tutti. Resta l'API dei messaggi marketing, con stesse tariffe e permessi, disponibile per Tech Provider e numeri
    in coesistenza; il cliente deve averne accettato i termini (stato leggibile sull'account). Vincolo: le campagne
    marketing usano fin dall'inizio il percorso che resta valido dopo quelle date.
29. Il file dell'intestazione caricato su Meta dura 30 giorni.

Da verificare in `/plan` su un account reale
30. Se la lettura della salute dell'account rivela un metodo di pagamento mancante; altrimenti la voce resta "non
    verificabile" e decide il primo invio.
31. Il codice d'errore esatto del limite di messaggistica raggiunto.
32. Che l'accettazione dei termini dell'API dei messaggi marketing avvenga già nell'Embedded Signup attuale.

## Open Questions (NEEDS CLARIFICATION)

1. Avvisi di pausa automatica: bastano dentro la dashboard, o devono arrivare al cliente anche per email? Nel progetto
   oggi non c'è un servizio di posta. Non blocca: in mancanza di risposta, solo dentro la dashboard.

---
## Handoff
- Spec owner: Claude
- Plan agent: Claude
- Implementation agent: Claude
- Spec confidence: medium — tre fatti di Meta vanno provati su un account reale (assunzioni 30-32)
- Blocking questions: none
- Ready for /plan: yes — la realizzazione richiede `whatsapp-fondamenta` e `whatsapp-template-studio` rilasciate
