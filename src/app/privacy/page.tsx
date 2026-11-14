import { LegalPage, Section, TITOLARE } from '../components/LegalPage'

export const metadata = { title: 'Informativa sulla privacy - SmartService' }

export default function PrivacyPage() {
  return (
    <LegalPage title="Informativa sulla privacy">
      <Section title="1. Chi siamo">
        <p>
          {TITOLARE.ragioneSociale} ({TITOLARE.nome}®, {TITOLARE.sede}, P.IVA {TITOLARE.partitaIva})
          fornisce una dashboard per gestire lead, conversazioni e servizi di intelligenza artificiale
          (chatbot, assistenti vocali, messaggistica WhatsApp). Per contattarci su temi di privacy
          scrivi a <strong>{TITOLARE.emailPrivacy}</strong>.
        </p>
        <p>
          Trattiamo i dati dei clienti finali dei nostri clienti (ad esempio le persone che scrivono su
          WhatsApp a un&apos;attività che usa il nostro servizio) per conto dell&apos;attività, come
          <strong> responsabili del trattamento</strong> ai sensi dell&apos;art. 28 GDPR. L&apos;attività resta titolare
          di quei dati e noi agiamo su sua istruzione. Dei dati dell&apos;account e dei dati tecnici necessari
          a far funzionare la piattaforma siamo <strong>titolari autonomi del trattamento</strong>.
        </p>
      </Section>

      <Section title="2. Quali dati trattiamo">
        <ul>
          <li><strong>Dati dell&apos;account:</strong> nome, email, credenziali di accesso e servizi attivati.</li>
          <li>
            <strong>Dati di integrazione:</strong> token e identificativi necessari a collegare i servizi
            (ad esempio ID dell&apos;account WhatsApp Business, ID e numero di telefono WhatsApp,
            chiavi API di provider terzi). I token sono conservati cifrati.
          </li>
          <li>
            <strong>Dati di conversazione e lead:</strong> messaggi, trascrizioni e registrazioni di chiamate,
            numero di telefono, nome e informazioni di contatto che l&apos;utente finale ci comunica
            attraverso i canali collegati.
          </li>
          <li><strong>Dati tecnici:</strong> log di accesso e di utilizzo necessari alla sicurezza e al funzionamento.</li>
        </ul>
      </Section>

      <Section title="3. Perché li trattiamo">
        <ul>
          <li>Erogare il servizio e consentire all&apos;attività cliente di rispondere ai propri contatti (esecuzione del contratto).</li>
          <li>Garantire sicurezza, prevenzione degli abusi e assistenza tecnica (legittimo interesse).</li>
          <li>Adempiere a obblighi di legge.</li>
        </ul>
        <p>
          Non vendiamo i dati e non li usiamo per pubblicità. I dati ricevuti tramite WhatsApp sono usati
          solo per fornire il servizio richiesto dall&apos;attività cliente.
        </p>
      </Section>

      <Section title="4. Con chi li condividiamo">
        <p>Usiamo fornitori che trattano i dati per nostro conto, nei limiti necessari al servizio:</p>
        <ul>
          <li><strong>Meta Platforms</strong> (WhatsApp Business Platform), per inviare e ricevere messaggi WhatsApp.</li>
          <li><strong>Supabase</strong>, per autenticazione e archiviazione dei dati.</li>
          <li><strong>ElevenLabs</strong> e <strong>Retell AI</strong>, per assistenti vocali e conversazionali.</li>
          <li>Fornitori di hosting e infrastruttura cloud.</li>
        </ul>
        <p>
          Alcuni fornitori possono trovarsi fuori dallo Spazio Economico Europeo. In tal caso il trasferimento
          avviene con le garanzie previste dal GDPR (ad esempio clausole contrattuali standard o decisione di adeguatezza).
        </p>
      </Section>

      <Section title="5. Per quanto tempo">
        <p>
          Conserviamo i dati per la durata del rapporto con il cliente e, dopo la sua conclusione, per il tempo
          necessario agli obblighi di legge e alla tutela dei nostri diritti. Puoi chiedere la cancellazione
          anticipata come descritto nella pagina <a href="/eliminazione-dati" className="text-[#F59E0B] underline">Eliminazione dei dati</a>.
        </p>
      </Section>

      <Section title="6. I tuoi diritti">
        <p>
          Hai diritto di accedere ai tuoi dati, rettificarli, cancellarli, limitarne il trattamento, opporti,
          chiederne la portabilità e proporre reclamo al Garante per la protezione dei dati personali
          (garanteprivacy.it). Scrivi a <strong>{TITOLARE.emailPrivacy}</strong>: rispondiamo entro un mese.
          Se i tuoi dati sono trattati per conto di un&apos;attività cliente, ti indirizziamo a quest&apos;ultima
          o gestiamo la richiesta su sua istruzione.
        </p>
      </Section>

      <Section title="7. Sicurezza">
        <p>
          Adottiamo misure tecniche e organizzative adeguate: connessioni cifrate, token di accesso cifrati,
          accessi separati per utente e registrazione degli accessi ai token.
        </p>
      </Section>

      <Section title="8. Modifiche">
        <p>
          Possiamo aggiornare questa informativa. La versione in vigore è sempre quella pubblicata
          su questa pagina, con la data di ultimo aggiornamento.
        </p>
      </Section>
    </LegalPage>
  )
}
