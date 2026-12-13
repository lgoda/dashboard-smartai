# Spec: WhatsApp diretto — Conversazioni (fase 4 di 5)
<!-- type: feature -->
<!-- slug: whatsapp-conversazioni -->
<!-- created: 2026-12-13 -->

## Summary

Oggi il cliente legge le risposte dei propri contatti su GoHighLevel o sul telefono. Questa fase porta nella
dashboard una casella delle conversazioni del numero WhatsApp Business collegato: elenco con non letti, ricerca e
ultimo messaggio; messaggi con lo stato di consegna; risposta in testo libero finché la finestra di 24 ore è aperta,
con il tempo che resta sempre in vista, e proposta di un template quando è chiusa. I messaggi scritti dall'app sul
telefono compaiono nella stessa conversazione, tutto si aggiorna senza ricaricare e ogni conversazione nata da una
campagna porta il collegamento a quella campagna. Le conversazioni vivono solo nella dashboard (D2).

Dipende da `specs/features/whatsapp-fondamenta` (Decisions D1-D8, Constraints V1-V10, archivio dei messaggi, media,
contatti, esclusioni, invio singolo). Per rispondere fuori finestra serve `specs/features/whatsapp-template-studio`;
per il collegamento alle campagne serve `specs/features/whatsapp-campagne-dirette`. Senza quelle due fasi la casella
funziona comunque, senza quelle due funzioni.

## Actors

- Cliente (operatore): legge e risponde alle conversazioni dei propri numeri. Oggi un account ha un solo utente.
- Contatto: scrive al numero e riceve le risposte.
- Titolare al telefono: la stessa azienda che risponde dall'app WhatsApp Business; i suoi messaggi arrivano alla
  dashboard come "dal telefono".
- Meta: consegna messaggi e stati, applica la finestra di 24 ore e i costi.
- Amministratore della piattaforma: non legge le conversazioni dei clienti; vede solo conteggi e stato tecnico.

## User Journeys

### Primary flow
1. Il cliente apre "Conversazioni" e sceglie il numero collegato (se ne ha più di uno).
2. Vede l'elenco ordinato per ultimo messaggio: nome o numero del contatto, anteprima dell'ultimo messaggio con la
   direzione, ora, numero di non letti, eventuale campagna d'origine, stato della finestra (aperta o chiusa).
3. Apre una conversazione: i messaggi sono in ordine di tempo, con chi li ha scritti (contatto, dashboard, telefono,
   campagna, IA) e, per quelli in uscita, lo stato (inviato, consegnato, letto, fallito con motivo). I non letti si
   azzerano.
4. Sopra il campo di risposta legge quanto resta della finestra ("Può rispondere ancora per 5 ore e 12 minuti").
5. Scrive e invia. Il messaggio compare subito come "in invio" e poi segue gli stati di Meta.
6. Mentre la conversazione è aperta, un nuovo messaggio del contatto compare da solo entro pochi secondi.

### Alternative flows
- Finestra chiusa (o nei suoi ultimi 30 minuti): il campo di testo libero è disattivato e al suo posto c'è "Invia un
  template". Il cliente sceglie un template approvato, riempie le variabili (precompilate dai dati del contatto), vede
  anteprima e costo, conferma.
- Nuova conversazione: il cliente indica un numero o un contatto che non ha conversazioni; può iniziare solo con un
  template.
- Ricerca: per nome, numero o testo dei messaggi, dentro il numero scelto. Filtri: non letti, finestra aperta, nate
  da una campagna (con scelta della campagna), disiscritti.
- Allegati in uscita: immagine o documento PDF, con didascalia facoltativa, solo a finestra aperta.
- Media in arrivo: immagini in linea, vocali e audio con lettore, video e documenti apribili, posizione come
  collegamento alla mappa, biglietti da visita come riepilogo, adesivi come immagine.
- Messaggio scritto dal telefono: compare nella conversazione con l'etichetta "dal telefono".
- Messaggio di campagna: compare con il nome della campagna, che porta al suo dettaglio. Dal dettaglio di una
  campagna "Vedi le risposte" apre la casella filtrata su quella campagna.
- Scheda del contatto accanto alla conversazione: nome modificabile, numero, tag, stato di disiscrizione
  (modificabile con le conferme della fase 1), campagne ricevute.
- Cronologia importata al collegamento (fase 1): compare prima dei messaggi nuovi, segnata come "cronologia", con
  segnaposto al posto dei media.
- Segna come non letta: il cliente rimette il segno di non letto per tornarci dopo.
- Eliminazione di una conversazione: elimina i dati nella dashboard, non su WhatsApp; con conferma.

### Error flows
- La finestra si chiude mentre il cliente scrive: l'invio è bloccato prima di chiamare Meta, il testo scritto resta
  nel campo e compare la proposta del template.
- Meta rifiuta o non consegna il messaggio: resta nella conversazione come "fallito" con il motivo in italiano e
  l'azione possibile (per esempio "finestra scaduta: invii un template").
- Meta non risponde all'invio: il messaggio è "esito incerto", con l'avviso di controllare sul telefono prima di
  riscriverlo. Nessun reinvio automatico.
- Numero scollegato, "da ricollegare" o invii disattivati: la casella resta leggibile, l'invio è disattivato con la
  spiegazione.
- Contatto disiscritto: il testo libero in finestra resta possibile (ha scritto lui); un template marketing è
  bloccato; un template di servizio chiede conferma.
- Allegato non ammesso per tipo o dimensione: errore prima del caricamento.
- Media in arrivo non disponibile: segnaposto con il motivo.
- Aggiornamento in tempo reale interrotto: la casella lo segnala e si riallinea da sola alla riconnessione, senza
  perdere né duplicare messaggi.
- Ricezione degli eventi non attiva (fase 1): avviso in testa alla casella, perché i messaggi nuovi non arrivano.

## Acceptance Criteria

Elenco e lettura
- AC1. Dato un cliente con conversazioni su un numero, Quando apre la casella, Allora vede le conversazioni di quel
  numero ordinate per ultimo messaggio, ognuna con nome o numero, anteprima, ora e numero di non letti.
- AC2. Dato un elenco con più di 1.000 conversazioni, Quando il cliente lo apre, Allora la prima pagina compare entro
  2 secondi e le altre si caricano scorrendo.
- AC3. Data una conversazione con messaggi non letti, Quando il cliente la apre, Allora i non letti si azzerano
  nell'elenco e nel contatore generale.
- AC4. Dato un messaggio in uscita, Quando Meta comunica consegnato, letto o fallito, Allora il segno accanto al
  messaggio cambia entro 5 secondi senza ricaricare la pagina.
- AC5. Data una conversazione aperta, Quando il contatto scrive, Allora il messaggio compare entro 5 secondi; se la
  conversazione non è aperta, sale in cima all'elenco con il non letto aumentato.
- AC6. Dato il cliente che cerca una parola, un nome o un numero, Quando conferma, Allora entro 2 secondi vede le
  conversazioni del numero scelto che li contengono, con il punto trovato in evidenza.
- AC7. Dato un messaggio scritto dall'app sul telefono, Quando arriva alla dashboard, Allora compare nella
  conversazione giusta, in ordine di tempo, con l'etichetta "dal telefono".
- AC8. Data una conversazione con cronologia importata, Quando il cliente la apre, Allora i messaggi di cronologia
  sono distinguibili da quelli nuovi e non contano come non letti.

Finestra e risposta
- AC9. Dato un contatto il cui ultimo messaggio risale a meno di 23 ore e 30 minuti, Quando il cliente apre la
  conversazione, Allora vede il tempo che resta e può inviare testo libero.
- AC10. Dato un contatto il cui ultimo messaggio risale a più di 23 ore e 30 minuti, o che non ha mai scritto,
  Quando il cliente apre la conversazione, Allora il testo libero è disattivato e viene proposto un template.
- AC11. Dato il tempo residuo mostrato, Quando la conversazione resta aperta, Allora il valore si aggiorna da solo e
  al suo scadere il campo passa alla proposta del template senza ricaricare.
- AC12. Dato un messaggio scritto dal telefono o inviato dalla dashboard, Quando viene registrato, Allora il tempo
  residuo non cambia: solo un messaggio del contatto riapre la finestra.
- AC13. Dato un testo libero inviato a finestra aperta, Quando il cliente lo invia, Allora compare subito nella
  conversazione, arriva sul telefono del contatto e il suo stato segue gli eventi di Meta.
- AC14. Data la finestra chiusa, Quando il cliente sceglie un template approvato e conferma dopo aver visto anteprima
  e costo, Allora il template parte e compare nella conversazione con il testo effettivamente inviato.
- AC15. Dato un invio in corso, Quando il cliente preme di nuovo "Invia" o la rete ripete la richiesta, Allora il
  contatto riceve un solo messaggio.
- AC16. Dato un allegato immagine (JPEG o PNG fino a 5 MB) o PDF (fino a 16 MB) a finestra aperta, Quando il
  cliente lo invia, Allora arriva al contatto e compare nella conversazione; altri tipi o dimensioni sono rifiutati
  prima del caricamento.
- AC17. Dato un messaggio fallito, Quando il cliente lo guarda, Allora legge il motivo in italiano e l'azione
  consigliata.

Campagne, contatto, conteggi
- AC18. Data una conversazione che contiene un messaggio di campagna, Quando il cliente la apre, Allora quel messaggio
  mostra il nome della campagna e porta al suo dettaglio; l'elenco si può filtrare per campagna.
- AC19. Dato il dettaglio di una campagna, Quando il cliente sceglie "Vedi le risposte", Allora si apre la casella con
  le sole conversazioni dei contatti che hanno risposto a quella campagna.
- AC20. Data la scheda del contatto, Quando il cliente cambia nome o tag, Allora la modifica è salvata e visibile
  nell'elenco; il cambio dello stato di disiscrizione chiede le conferme previste dalla fase 1.
- AC21. Dato un numero collegato, Quando il cliente apre la casella, Allora vede quanti messaggi liberi ha inviato nel
  mese rispetto ai 1.000 gratuiti e, superata la soglia, un avviso con il costo per messaggio prima dell'invio.
- AC22. Dato un messaggio del contatto letto dal cliente nella dashboard, Quando la conversazione viene aperta, Allora
  il contatto vede la conferma di lettura su WhatsApp.

Sicurezza e privacy
- AC23. Dato il cliente A, Quando tenta di leggere conversazioni, messaggi o media di un numero del cliente B, o di
  rispondere per suo conto, anche manipolando gli identificativi, Allora riceve un rifiuto e nessun dato di B.
- AC24. Dato l'aggiornamento in tempo reale, Quando il cliente A è collegato, Allora riceve solo eventi dei propri
  numeri: nessun messaggio, stato o conteggio di altri clienti gli viene trasmesso.
- AC25. Dato un media di una conversazione, Quando si prova ad aprirne l'indirizzo senza essere il cliente
  proprietario o dopo la scadenza del collegamento, Allora l'accesso è negato.
- AC26. Dato l'amministratore, Quando apre le proprie viste, Allora non vede il testo delle conversazioni dei clienti,
  solo conteggi e stato tecnico.
- AC27. Data una conversazione, Quando il cliente la elimina e conferma, Allora messaggi e media spariscono dalla
  dashboard e l'azione è registrata; i messaggi su WhatsApp restano.
- AC28. Dato un errore di connessione dell'aggiornamento in tempo reale, Quando il collegamento torna, Allora la
  casella mostra tutti i messaggi arrivati nel frattempo, senza doppioni, e segnala l'interruzione mentre dura.

## Edge Cases

- Due messaggi dello stesso istante dal contatto e dalla dashboard: l'ordine segue l'ora data da Meta, non l'ora di
  arrivo alla dashboard.
- Evento di stato che arriva prima che il messaggio inviato sia visibile: nessun errore, lo stato compare appena il
  messaggio c'è.
- Il cliente e il titolare rispondono insieme, uno dalla dashboard e uno dal telefono: entrambi i messaggi compaiono;
  nessuno viene bloccato.
- Conversazione letta sul telefono: Meta non lo comunica, quindi nella dashboard resta non letta finché il cliente
  non la apre. Il contatore della dashboard è indipendente da quello del telefono.
- Vocali, adesivi e posizione inviati dal telefono: Meta potrebbe non notificarli; in quel caso non compaiono.
- Messaggio modificato o eliminato dal contatto o dal telefono: compare la dicitura "modificato" o "eliminato".
- Risposta del contatto a un messaggio specifico, o pressione di un pulsante: compare la citazione del messaggio
  d'origine o l'etichetta del pulsante.
- Reazione con emoji: compare sul messaggio a cui si riferisce.
- Tipo di messaggio non supportato da Meta: segnaposto "tipo non supportato: lo apra sul telefono".
- Contatto senza numero visibile (solo identificativo di Meta): l'elenco mostra il nome del profilo; la risposta
  funziona lo stesso.
- Contatto arrivato da un annuncio con finestra gratuita più lunga: la casella applica comunque la regola delle 24
  ore; è una limitazione accettata.
- Messaggio oltre il limite di caratteri di WhatsApp: l'invio è impedito con il conteggio dei caratteri.
- Stesso contatto su due numeri del cliente: sono due conversazioni distinte, una per numero.
- Cliente con centinaia di migliaia di messaggi: ricerca ed elenco restano entro i tempi di AC2 e AC6.
- Template inviato fuori finestra a cui il contatto risponde: la finestra si apre e il campo libero si attiva da solo.
- Chat di gruppo: Meta non le consegna; non compaiono.
- Numero collegato prima del rilascio della fase 1: la conversazione inizia dal primo messaggio ricevuto dopo
  l'attivazione della ricezione.
- Messaggi più vecchi del periodo di conservazione: spariscono dalla conversazione; se non resta nulla, sparisce la
  conversazione.

## Out of Scope

- Allineamento delle conversazioni con GHL (D2); la pagina GHL esistente resta com'è.
- Più operatori per account, assegnazione, note interne, stati "aperta/chiusa".
- Registrazione e invio di vocali, video in uscita, adesivi, posizione, contatti, messaggi con pulsanti liberi.
- Trascrizione dei vocali in arrivo.
- Risposte rapide salvate e firme.
- Notifiche push, email o sul telefono per i nuovi messaggi; restano il contatore e il segno nella dashboard.
- Vista unica su tutti i numeri del cliente.
- Chiamate WhatsApp.
- Conversazioni OpenWA.
- Finestre gratuite più lunghe dei contatti arrivati dagli annunci.
- Media della cronologia importata.

## Assumptions

Scelte di prodotto
1. Una conversazione è la coppia numero collegato e contatto.
2. Il testo libero si ferma 30 minuti prima della scadenza della finestra (fase 1, assunzione 1).
3. Media in arrivo mostrati: immagine, audio e vocale, video, documento, adesivo, posizione, contatto. Media in
   uscita: immagine JPEG o PNG fino a 5 MB e PDF fino a 16 MB.
4. Aprire una conversazione nella dashboard manda la conferma di lettura al contatto (vedi Open Questions 1).
5. L'aggiornamento in tempo reale deve stare entro 5 secondi; il mezzo si sceglie in `/plan` (il progetto usa già il
   canale in tempo reale del database per un'altra pagina).
6. La ricerca è per numero collegato, su nome, numero e testo dei messaggi.
7. Per rispondere fuori finestra il cliente riempie le variabili a mano, partendo dai dati del contatto.
8. Il contatore dei messaggi liberi del mese è per numero e si basa sui dati di prezzo che Meta allega agli stati.
9. L'amministratore non ha accesso al testo delle conversazioni: per l'assistenza guarda stato e conteggi.
10. L'etichetta "IA" sui messaggi e gli interruttori dell'IA arrivano con la fase 5; qui la casella espone già chi ha
    scritto ogni messaggio.

Fatti di Meta, letti sulla documentazione ufficiale il 2026-12-13 (non provati su un account reale)
11. La finestra dura 24 ore dall'ultimo messaggio del contatto; dentro si può inviare testo libero e media, fuori solo
    template. I messaggi inviati dall'app sul telefono non la aprono e non la allungano.
12. Dal 1° ottobre 2026 i messaggi liberi sono gratuiti per i primi 1.000 al mese per numero, poi costano (Italia
    0,0248 €). Senza metodo di pagamento sull'account si fermano superata la soglia. I template fuori finestra si
    pagano alla tariffa della loro categoria.
13. In coesistenza i messaggi inviati via API compaiono anche nell'app sul telefono e viceversa. I messaggi scritti
    dal telefono notificati con certezza sono testo, immagine, video, documento, modifica ed eliminazione.
14. Il contatto può modificare un messaggio entro 15 minuti ed eliminarlo entro 2 giorni; Meta lo notifica per i
    numeri in coesistenza.
15. Non esiste un evento che comunichi alla dashboard la lettura fatta dal telefono.
16. Tipi in arrivo: testo, immagine, audio, video, documento, adesivo, posizione, contatti, risposte a pulsanti,
    reazioni, e "non supportato" con il tipo dichiarato.
17. Media in arrivo: scaricabili per 7 giorni tramite un indirizzo che dura 5 minuti (la fase 1 li conserva).

Da verificare in `/plan` su un account reale
18. Che la conferma di lettura inviata dalla dashboard segni come letta la chat anche sul telefono.
19. Come appaiono nell'app sul telefono i template inviati dalla dashboard.

## Open Questions (NEEDS CLARIFICATION)

1. Conferme di lettura: quando il cliente apre una conversazione, il contatto deve vedere le spunte blu? Non blocca:
   in mancanza di risposta, sì.

---
## Handoff
- Spec owner: Claude
- Plan agent: Claude
- Implementation agent: Claude
- Spec confidence: high
- Blocking questions: none
- Ready for /plan: yes — la realizzazione richiede `whatsapp-fondamenta` rilasciata
