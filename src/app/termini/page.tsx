import { LegalPage, Section, TITOLARE } from '../components/LegalPage'

export const metadata = { title: 'Termini del servizio - SmartService' }

export default function TerminiPage() {
  return (
    <LegalPage title="Termini del servizio">
      <Section title="1. Oggetto">
        <p>
          Questi termini regolano l&apos;uso della dashboard {TITOLARE.nome} ({TITOLARE.ragioneSociale}),
          che consente di gestire lead, conversazioni e servizi di intelligenza artificiale, compresi
          chatbot, assistenti vocali e messaggistica WhatsApp. Usando la dashboard li accetti.
        </p>
      </Section>

      <Section title="2. Account">
        <p>
          L&apos;accesso avviene tramite account personale. Sei responsabile della riservatezza delle
          credenziali e delle attività svolte con il tuo account. I servizi disponibili dipendono
          da quanto concordato con noi.
        </p>
      </Section>

      <Section title="3. Uso consentito">
        <p>Ti impegni a non usare il servizio per:</p>
        <ul>
          <li>attività illecite, fraudolente o che violano diritti di terzi;</li>
          <li>invio di messaggi non richiesti o senza una base di consenso valida;</li>
          <li>contenuti offensivi, ingannevoli o che violano le policy dei canali collegati;</li>
          <li>tentativi di accesso non autorizzato o di compromettere la sicurezza del servizio.</li>
        </ul>
      </Section>

      <Section title="4. WhatsApp Business">
        <p>
          Il collegamento di un numero WhatsApp avviene tramite la WhatsApp Business Platform di Meta.
          Collegandolo dichiari di averne titolo e ti impegni a rispettare i Termini di WhatsApp Business,
          la WhatsApp Business Messaging Policy e le regole di Meta sui modelli di messaggio. Sei
          responsabile di raccogliere il consenso dei destinatari prima di inviare messaggi. Meta può
          limitare o sospendere un numero in base alle proprie regole, e questo non dipende da noi.
          Puoi scollegare il numero in qualsiasi momento dalla dashboard.
        </p>
      </Section>

      <Section title="5. Intelligenza artificiale">
        <p>
          Le risposte generate dai sistemi di IA possono essere incomplete o inesatte. Sei tenuto a
          verificare che la configurazione degli assistenti sia adatta ai tuoi scopi e a informare i
          tuoi clienti quando interagiscono con un sistema automatico, dove richiesto dalla legge.
        </p>
      </Section>

      <Section title="6. Dati">
        <p>
          Il trattamento dei dati personali è descritto nell&apos;<a href="/privacy" className="text-[#F59E0B] underline">informativa sulla privacy</a>.
          Per i dati dei tuoi contatti sei titolare del trattamento e noi agiamo come responsabile,
          secondo le tue istruzioni e l&apos;accordo di trattamento dati concordato.
        </p>
      </Section>

      <Section title="7. Corrispettivi">
        <p>
          I costi del servizio sono quelli concordati nel contratto o nell&apos;offerta. Le tariffe
          applicate da fornitori terzi (ad esempio i costi di conversazione di WhatsApp) possono essere
          addebitate secondo quanto concordato.
        </p>
      </Section>

      <Section title="8. Disponibilità e responsabilità">
        <p>
          Ci impegniamo a mantenere il servizio disponibile, ma non garantiamo assenza di interruzioni,
          anche per cause dei fornitori terzi da cui dipende. Nei limiti consentiti dalla legge non
          rispondiamo di danni indiretti o di mancato guadagno e la nostra responsabilità complessiva
          è limitata ai corrispettivi pagati negli ultimi dodici mesi.
        </p>
      </Section>

      <Section title="9. Sospensione e chiusura">
        <p>
          Possiamo sospendere l&apos;accesso in caso di violazione di questi termini. Puoi chiudere
          l&apos;account in qualsiasi momento; alla chiusura gestiamo i dati come previsto dall&apos;informativa
          sulla privacy.
        </p>
      </Section>

      <Section title="10. Legge applicabile">
        <p>
          Questi termini sono regolati dalla legge italiana. Per i consumatori resta fermo il foro
          inderogabile di residenza o domicilio; negli altri casi è competente il foro della sede di {TITOLARE.nome}.
        </p>
      </Section>

      <Section title="11. Contatti">
        <p>Per domande su questi termini scrivi a <strong>{TITOLARE.emailPrivacy}</strong>.</p>
      </Section>
    </LegalPage>
  )
}
