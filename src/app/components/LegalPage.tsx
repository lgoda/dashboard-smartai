import { ReactNode } from 'react'

/** Dati del titolare mostrati nelle pagine legali (fonte: digital-smartservice.com). */
export const TITOLARE = {
  nome: 'Smart Service',
  ragioneSociale: 'Digital Smart Service',
  partitaIva: '12997390013',
  sede: 'Via Cesare Battisti 2, 10024 Moncalieri (TO)',
  emailPrivacy: 'digitalsmartservice@gmail.com',
}

export const ULTIMO_AGGIORNAMENTO = '14 novembre 2026'

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#141517] px-4 py-10">
      <div className="max-w-3xl mx-auto">
        <a href="/" className="inline-block mb-8">
          <img src="/logo-smartservice.png" alt="SmartService" className="h-14 w-auto" />
        </a>
        <h1 className="font-display text-3xl font-bold text-[#F4F5F6] mb-1">{title}</h1>
        <p className="text-sm text-[#8A8F98] mb-8">Ultimo aggiornamento: {ULTIMO_AGGIORNAMENTO}</p>
        <div className="bg-[#1C1E22] border border-[#34373E] rounded-2xl p-6 sm:p-8 space-y-8">
          {children}
        </div>
        <nav className="mt-8 flex flex-wrap gap-x-6 text-sm text-[#8A8F98]">
          <a href="/privacy" className="inline-flex items-center min-h-11 hover:text-[#F59E0B]">Privacy</a>
          <a href="/termini" className="inline-flex items-center min-h-11 hover:text-[#F59E0B]">Termini del servizio</a>
          <a href="/eliminazione-dati" className="inline-flex items-center min-h-11 hover:text-[#F59E0B]">Eliminazione dati</a>
        </nav>
      </div>
    </div>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-xl font-semibold text-[#F4F5F6] mb-3">{title}</h2>
      <div className="space-y-3 text-[#C9CCD1] text-[15px] leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_strong]:text-[#F4F5F6]">
        {children}
      </div>
    </section>
  )
}
