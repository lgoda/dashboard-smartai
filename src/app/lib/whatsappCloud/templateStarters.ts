/**
 * Modelli di partenza dello studio: testi curati in italiano, gia' conformi alle regole, da adattare. Ogni modello
 * diventa una bozza; niente parte verso Meta finche' il cliente non preme "Manda a Meta".
 */

import { OPTOUT_LABEL, type TemplateContent, type TemplateVariable } from './templateContent'

export type TemplateStarter = { key: string; title: string; description: string; content: TemplateContent }

const contactName: TemplateVariable = { name: 'nome', source: 'contact_name', example: 'Maria', fallback: 'cliente' }
const custom = (name: string, example: string, fallback: string): TemplateVariable => ({ name, source: 'custom', example, fallback })
const optout = { type: 'optout' as const, text: OPTOUT_LABEL }

export const TEMPLATE_STARTERS: TemplateStarter[] = [
  {
    key: 'promozione',
    title: 'Promozione',
    description: 'Un vantaggio riservato, con una scadenza.',
    content: {
      category: 'MARKETING',
      language: 'it',
      header: { type: 'text', text: 'Un vantaggio riservato a te' },
      body: 'Ciao {{nome}}, abbiamo pensato a una proposta dedicata ai nostri clienti: {{offerta}}. È valida fino al {{scadenza}}. Rispondi a questo messaggio per avere tutti i dettagli.',
      footer: 'Messaggio promozionale',
      buttons: [optout],
      variables: [contactName, custom('offerta', 'uno sconto del 20% su tutti i servizi', "un'offerta riservata"), custom('scadenza', '31 gennaio', 'fine mese')],
    },
  },
  {
    key: 'riattivazione',
    title: 'Riattivazione clienti',
    description: 'Per chi non torna da tempo.',
    content: {
      category: 'MARKETING',
      language: 'it',
      header: { type: 'none' },
      body: "Ciao {{nome}}, è da un po' che non ci vediamo e ci farebbe piacere riaverti con noi. Per il tuo ritorno abbiamo pensato a {{vantaggio}}. Scrivici qui per prenotare o per qualsiasi domanda.",
      footer: '',
      buttons: [{ type: 'quick_reply', text: 'Mi interessa' }, optout],
      variables: [contactName, custom('vantaggio', 'un trattamento in omaggio', 'una sorpresa')],
    },
  },
  {
    key: 'invito_evento',
    title: 'Invito a un evento',
    description: 'Un evento con data, e la conferma con un tocco.',
    content: {
      category: 'MARKETING',
      language: 'it',
      header: { type: 'text', text: 'Sei nostro ospite' },
      body: "Ciao {{nome}}, ti invitiamo a {{evento}} il {{data}}. Sarà un'occasione per conoscerci meglio e scoprire tutte le novità. Premi il pulsante qui sotto per confermare la tua presenza.",
      footer: '',
      buttons: [{ type: 'quick_reply', text: 'Partecipo' }, optout],
      variables: [contactName, custom('evento', 'la serata di presentazione', 'il nostro evento'), custom('data', '15 marzo', 'prossimo mese')],
    },
  },
  {
    key: 'recensione',
    title: 'Richiesta di recensione',
    description: 'Dopo un servizio, con il collegamento alla pagina delle recensioni.',
    content: {
      category: 'MARKETING',
      language: 'it',
      header: { type: 'none' },
      body: 'Ciao {{nome}}, grazie per averci scelto. La tua opinione per noi è preziosa: ci aiuteresti lasciando una breve recensione? Bastano pochi secondi.',
      footer: '',
      buttons: [optout, { type: 'url', text: 'Lascia una recensione', url: 'https://www.tuosito.it/recensioni' }],
      variables: [contactName],
    },
  },
  {
    key: 'auguri',
    title: 'Auguri',
    description: 'Un saluto per le feste.',
    content: {
      category: 'MARKETING',
      language: 'it',
      header: { type: 'none' },
      body: "Ciao {{nome}}, tutto il nostro team ti augura buone feste! Grazie per la fiducia che ci hai dato quest'anno: ti aspettiamo presto con tante novità.",
      footer: '',
      buttons: [optout],
      variables: [contactName],
    },
  },
  {
    key: 'promemoria',
    title: 'Promemoria appuntamento',
    description: 'Il giorno prima, con conferma o richiesta di spostamento.',
    content: {
      category: 'UTILITY',
      language: 'it',
      header: { type: 'text', text: 'Promemoria appuntamento' },
      body: "Ciao {{nome}}, ti ricordiamo l'appuntamento del {{data}} alle ore {{ora}}. Se non puoi venire, rispondi a questo messaggio e troveremo insieme un'altra data.",
      footer: '',
      buttons: [{ type: 'quick_reply', text: 'Confermo' }, { type: 'quick_reply', text: 'Devo spostarlo' }],
      variables: [contactName, custom('data', '12 febbraio', 'giorno concordato'), custom('ora', '10:30', 'orario concordato')],
    },
  },
  {
    key: 'aggiornamento',
    title: 'Aggiornamento su una richiesta',
    description: 'Lo stato di una pratica o di una richiesta del cliente.',
    content: {
      category: 'UTILITY',
      language: 'it',
      header: { type: 'none' },
      body: 'Ciao {{nome}}, ti aggiorniamo sulla tua richiesta {{riferimento}}: {{stato}}. Per qualsiasi domanda puoi rispondere direttamente a questo messaggio.',
      footer: '',
      buttons: [],
      variables: [contactName, custom('riferimento', 'n. 2045', 'in corso'), custom('stato', 'è stata presa in carico dal nostro tecnico', 'ci sono novità')],
    },
  },
  {
    key: 'conferma_ordine',
    title: 'Conferma di un ordine',
    description: "Ricevuta dell'ordine e avviso successivo.",
    content: {
      category: 'UTILITY',
      language: 'it',
      header: { type: 'text', text: 'Ordine ricevuto' },
      body: "Ciao {{nome}}, abbiamo ricevuto il tuo ordine numero {{numero_ordine}}. Ti avviseremo appena sarà pronto per la consegna. Grazie per averci scelto.",
      footer: '',
      buttons: [],
      variables: [contactName, custom('numero_ordine', '10457', 'indicato in fattura')],
    },
  },
]

export const findStarter = (key: string) => TEMPLATE_STARTERS.find((starter) => starter.key === key) ?? null
