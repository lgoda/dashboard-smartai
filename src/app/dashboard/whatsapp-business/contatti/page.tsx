'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/app/components/AuthProvider'
import { ContactsTab } from '../ContactsTab'
import { ExclusionsTab } from '../ExclusionsTab'
import { SettingsTab } from '../SettingsTab'

/** Contatti, lista di esclusione e impostazioni di disiscrizione e conservazione. */

type Tab = 'contatti' | 'esclusioni' | 'impostazioni'

const TABS: { id: Tab; label: string }[] = [
  { id: 'contatti', label: 'Contatti' },
  { id: 'esclusioni', label: 'Lista di esclusione' },
  { id: 'impostazioni', label: 'Impostazioni' },
]

export default function WhatsAppContactsPage() {
  const { user, accessToken } = useAuth()
  const [tab, setTab] = useState<Tab>('contatti')

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/whatsapp-business" className="text-sm text-[var(--mute)] hover:text-[var(--text)]">Torna a WhatsApp Business</Link>
        <h1 className="font-display text-2xl font-bold text-[var(--text)] mt-2">Contatti ed esclusioni</h1>
      </div>
      <div className="inline-flex gap-1 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              tab === t.id ? 'bg-[rgba(245,158,11,0.12)] text-[var(--amber)]' : 'text-[var(--mute)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {!accessToken ? (
        <p className="text-sm text-[var(--mute)]">Caricamento…</p>
      ) : tab === 'contatti' ? (
        <ContactsTab accessToken={accessToken} />
      ) : tab === 'esclusioni' ? (
        <ExclusionsTab accessToken={accessToken} userId={user?.id ?? null} />
      ) : (
        <SettingsTab accessToken={accessToken} />
      )}
    </div>
  )
}
