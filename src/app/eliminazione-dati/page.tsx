import { LegalPage, Section, TITOLARE } from '../components/LegalPage'

export const metadata = { title: 'Eliminazione dei dati - SmartService' }

export default function EliminazioneDatiPage() {
  return (
    <LegalPage title="Eliminazione dei dati">
      <Section title="Come chiedere la cancellazione">
        <p>
          Puoi chiedere in qualsiasi momento la cancellazione dei dati che {TITOLARE.nome} conserva su di te.
          Scrivi a <strong>{TITOLARE.emailPrivacy}</strong> con oggetto &quot;Eliminazione dati&quot; e indica:
        </p>
        <ul>
          <li>l&apos;email dell&apos;account della dashboard, se ne hai uno;</li>
          <li>il numero di telefono WhatsApp collegato o con cui hai scritto;</li>
          <li>il nome dell&apos;attività con cui sei in contatto, se la richiesta riguarda i messaggi ricevuti da un suo assistente.</li>
        </ul>
        <p>
          Possiamo chiederti una verifica di identità per proteggere i tuoi dati. Completiamo la richiesta
          entro 30 giorni e ti confermiamo via email.
        </p>
      </Section>

      <Section title="Cosa viene eliminato">
        <ul>
          <li>I dati dell&apos;account e i servizi attivati.</li>
          <li>I token e gli identificativi di integrazione, compresi quelli del numero WhatsApp Business collegato.</li>
          <li>Conversazioni, trascrizioni, registrazioni e lead associati ai dati indicati.</li>
        </ul>
        <p>
          Possiamo conservare solo ciò che la legge ci obbliga a mantenere (ad esempio dati contabili),
          per il tempo previsto.
        </p>
      </Section>

      <Section title="Se sei un cliente finale di un&apos;attività">
        <p>
          Se i tuoi dati sono nella dashboard di un&apos;attività che usa il nostro servizio, quell&apos;attività
          è titolare dei dati. Puoi scrivere direttamente a noi: gestiamo la richiesta con l&apos;attività.
        </p>
      </Section>

      <Section title="Scollegare WhatsApp dalla dashboard">
        <p>
          Gli utenti della dashboard possono scollegare il numero WhatsApp dalla sezione WhatsApp. Lo scollegamento
          interrompe l&apos;accesso del servizio al numero. Puoi anche revocare l&apos;accesso dalle impostazioni
          di Meta Business Suite (Impostazioni business, Integrazioni, App).
        </p>
      </Section>

      <Section title="Maggiori informazioni">
        <p>
          Per sapere come trattiamo i dati leggi l&apos;<a href="/privacy" className="text-[#F59E0B] underline">informativa sulla privacy</a>.
        </p>
      </Section>
    </LegalPage>
  )
}
