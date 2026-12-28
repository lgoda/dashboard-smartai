'use client'

import { useRouter, usePathname } from 'next/navigation'
import { useAuth } from './AuthProvider'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ProfileModal } from './ProfileModal'
import { supabase } from '@/app/lib/supabaseClient'
import { useUnreadAlerts } from '@/app/dashboard/whatsapp-business/useUnreadAlerts'
import { useUnreadConversations } from '@/app/dashboard/whatsapp-business/useUnreadConversations'

const CONVERSATIONS_HREF = '/dashboard/whatsapp-business/conversazioni'

/** Aree del prodotto: sempre nella barra. */
const NAV_LINKS = [
  { href: '/dashboard', label: 'Dashboard', exact: true },
  { href: '/dashboard/leads', label: 'Lead', exact: true },
  { href: '/dashboard/conversations', label: 'Conversazioni', exact: true },
  { href: '/dashboard/ai-calls', label: 'Chiamate IA', exact: false },
  { href: '/dashboard/campaigns', label: 'Campagne', exact: false },
  { href: '/dashboard/ghl-conversations', label: 'CRM', exact: false },
]

/** Voci dell'account: su desktop nel menu dell'avatar, per non far debordare la barra sui tasti di destra. */
const ACCOUNT_LINKS = [
  { href: '/dashboard/settings', label: 'Impostazioni', exact: true },
  { href: '/dashboard/billing', label: 'Fatturazione', exact: true },
]

/** Menu a tendina: si chiude cliccando fuori, con Esc e al cambio pagina. */
function useMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const pathname = usePathname()

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return { open, setOpen, ref }
}

const MENU_ITEM_BASE = 'block w-full text-left px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap hover:bg-[var(--surface-2)] transition-colors'
const MENU_ITEM = `${MENU_ITEM_BASE} text-[var(--mute)] hover:text-[var(--text)]`

function Chevron() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  )
}

const BADGE_TONE = {
  alert: { title: 'Avvisi non letti', className: 'bg-red-500/20 text-red-300' },
  message: { title: 'Conversazioni da leggere', className: 'bg-[rgba(245,158,11,0.18)] text-[var(--amber)]' },
}

/** Contatore accanto alla voce: avvisi WhatsApp in rosso, conversazioni da leggere in ambra. */
function UnreadBadge({ count, tone = 'alert' }: { count: number; tone?: keyof typeof BADGE_TONE }) {
  if (count === 0) return null
  const { title, className } = BADGE_TONE[tone]
  return (
    <span title={title} className={`ml-1.5 inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full font-mono text-[11px] leading-none ${className}`}>
      <span className="sr-only">{title}: </span>
      {count > 99 ? '99+' : count}
    </span>
  )
}

/** Una sola voce "WhatsApp" con OpenWA, WhatsApp Business e le conversazioni, per non allargare la barra. */
function WhatsAppMenu({ className, hasOpenwa, alerts, messages }: {
  className: string
  hasOpenwa: boolean
  alerts: number
  messages: number
}) {
  const { open, setOpen, ref } = useMenu()
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${className} inline-flex items-center gap-1`}
      >
        WhatsApp
        <UnreadBadge count={messages} tone="message" />
        <UnreadBadge count={alerts} />
        <Chevron />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full mt-2 min-w-52 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-1 shadow-lg z-50">
          <Link role="menuitem" href={CONVERSATIONS_HREF} className={MENU_ITEM}>Conversazioni WhatsApp<UnreadBadge count={messages} tone="message" /></Link>
          <Link role="menuitem" href="/dashboard/whatsapp-business" className={MENU_ITEM}>WhatsApp Business<UnreadBadge count={alerts} /></Link>
          {hasOpenwa && <Link role="menuitem" href="/dashboard/whatsapp" className={MENU_ITEM}>WhatsApp (OpenWA)</Link>}
        </div>
      )}
    </div>
  )
}

/** Avatar con il menu dell'account: profilo, impostazioni, fatturazione e uscita, separata dalle altre voci. */
function AccountMenu({ initials, name, email, active, onProfile, onLogout }: {
  initials: string
  name: string
  email: string
  active: boolean
  onProfile: () => void
  onLogout: () => void
}) {
  const { open, setOpen, ref } = useMenu()
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        title={name}
        aria-label="Menu dell'account"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex items-center gap-1 rounded-full pr-1.5 transition-colors text-[var(--mute)] hover:text-[var(--text)] ${active ? 'ring-2 ring-[var(--amber)]/60' : ''}`}
      >
        <span className="w-8 h-8 bg-[#F59E0B] rounded-full flex items-center justify-center text-[#1b1d20] font-mono font-semibold text-xs shrink-0">
          {initials}
        </span>
        <Chevron />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-60 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-1 shadow-lg z-50">
          <div className="px-3 py-2 border-b border-[var(--line)] mb-1">
            <p className="text-sm font-medium text-[var(--text)] truncate">{name}</p>
            {email && email !== name && <p className="text-xs text-[var(--mute)] truncate">{email}</p>}
          </div>
          <button role="menuitem" type="button" onClick={() => { setOpen(false); onProfile() }} className={MENU_ITEM}>
            Profilo
          </button>
          {ACCOUNT_LINKS.map(l => (
            <Link role="menuitem" key={l.href} href={l.href} className={MENU_ITEM}>{l.label}</Link>
          ))}
          <div className="my-1 border-t border-[var(--line)]" />
          <button role="menuitem" type="button" onClick={onLogout} className={`${MENU_ITEM_BASE} text-red-400 hover:text-red-300`}>
            Logout
          </button>
        </div>
      )}
    </div>
  )
}

export function Navigation() {
  const { user, profile, accessToken, loading, signOut } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [showProfile, setShowProfile] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [hasConsumo, setHasConsumo] = useState(false)
  const [hasWhatsapp, setHasWhatsapp] = useState(false)
  const [hasWhatsappBusiness, setHasWhatsappBusiness] = useState(false)
  const unreadAlerts = useUnreadAlerts(accessToken, hasWhatsappBusiness)
  const unreadMessages = useUnreadConversations(accessToken, hasWhatsappBusiness)

  // Consumo view and WhatsApp are opt-in per client → only show the links when enabled.
  useEffect(() => {
    if (!user?.id) { setHasConsumo(false); setHasWhatsapp(false); setHasWhatsappBusiness(false); return }
    supabase
      .from('user_services')
      .select('has_consumo, has_whatsapp, has_whatsapp_business')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        setHasConsumo(!!data?.has_consumo)
        setHasWhatsapp(!!data?.has_whatsapp)
        setHasWhatsappBusiness(!!data?.has_whatsapp_business)
      }, () => {})
  }, [user?.id])

  const isAuthPage = pathname === '/' || pathname === '/login' || pathname === '/signup'
  // Pagine pubbliche "standalone": nessun redirect, né da loggati né da non loggati
  // (es. impostazione password via link riutilizzabile, reset sessione).
  const isStandalonePage = ['/imposta-password', '/reset', '/collega-whatsapp', '/privacy', '/termini', '/eliminazione-dati'].includes(pathname)

  useEffect(() => {
    if (!loading && !isStandalonePage) {
      if (user && isAuthPage) {
        // Non redirigere se siamo in un flow di invito/recovery (l'utente deve impostare la password)
        const inInviteFlow = typeof window !== 'undefined' &&
          sessionStorage.getItem('smartbot-invite-flow') === '1'
        if (!inInviteFlow) router.push('/dashboard')
      } else if (!user && !isAuthPage) {
        router.push('/')
      }
    }
  }, [user, loading, isAuthPage, isStandalonePage, router])

  // Chiudi il menu mobile al cambio pagina
  useEffect(() => { setMobileOpen(false) }, [pathname])

  if (loading) return null
  if (!user || isAuthPage || isStandalonePage) return null

  const initials = (profile?.full_name || user.email || '?').slice(0, 2).toUpperCase()
  const displayName = profile?.full_name || user.email || ''

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname === href || pathname?.startsWith(`${href}/`)

  const pillClass = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
      active
        ? 'bg-[rgba(245,158,11,0.12)] text-[var(--amber)]'
        : 'text-[var(--mute)] hover:text-[var(--text)]'
    }`
  const linkClass = (href: string, exact: boolean) => pillClass(!!isActive(href, exact))

  const mobileClass = (active: boolean) =>
    `block px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
      active
        ? 'bg-[rgba(245,158,11,0.12)] text-[var(--amber)]'
        : 'text-white hover:bg-[var(--surface-2)] hover:text-[var(--amber)]'
    }`
  const mobileLinkClass = (href: string, exact: boolean) => mobileClass(!!isActive(href, exact))
  const businessActive = !!isActive('/dashboard/whatsapp-business', false) && !isActive(CONVERSATIONS_HREF, false)

  return (
    <>
      <nav className="bg-[var(--ink)] border-b border-[var(--line)] sticky top-0 z-50 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16 gap-3">

            {/* Logo + desktop links */}
            <div className="flex items-center gap-3 min-w-0">
              <Link href="/dashboard" className="flex items-center space-x-2 shrink-0">
                <img src="/logo-smartservice.png" alt="SmartService" className="h-8 w-auto" />
              </Link>
              <span className="hidden xl:block w-px h-7 bg-[var(--line)]" />
              <div className="hidden xl:flex items-center gap-0.5 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-1">
                {NAV_LINKS.map(l => (
                  <Link key={l.href} href={l.href} className={linkClass(l.href, l.exact)}>
                    {l.label}
                  </Link>
                ))}
                {hasConsumo && (
                  <Link href="/dashboard/consumo" className={linkClass('/dashboard/consumo', true)}>
                    Consumo
                  </Link>
                )}
                {hasWhatsappBusiness ? (
                  <WhatsAppMenu
                    className={pillClass(!!pathname?.startsWith('/dashboard/whatsapp'))}
                    hasOpenwa={hasWhatsapp}
                    alerts={unreadAlerts}
                    messages={unreadMessages}
                  />
                ) : hasWhatsapp ? (
                  <Link href="/dashboard/whatsapp" className={linkClass('/dashboard/whatsapp', false)}>
                    WhatsApp
                  </Link>
                ) : null}
              </div>
            </div>

            {/* Right side */}
            <div className="flex items-center gap-2 shrink-0">
              {profile?.role === 'admin' && (
                <>
                  <Link href="/dashboard/admin/billing"
                    className={`hidden xl:block px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      pathname?.startsWith('/dashboard/admin/billing')
                        ? 'bg-[#F59E0B]/20 text-[#F59E0B] border-[#F59E0B]/40'
                        : 'text-gray-400 border-[var(--line)] hover:bg-[var(--surface-2)] hover:text-white'
                    }`}>
                    Billing
                  </Link>
                  <Link href="/dashboard/admin"
                    className={`hidden xl:block px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      pathname === '/dashboard/admin'
                        ? 'bg-red-500/20 text-red-400 border-red-500/40'
                        : 'text-gray-400 border-[var(--line)] hover:bg-[var(--surface-2)] hover:text-white'
                    }`}>
                    Admin
                  </Link>
                </>
              )}

              <span className="hidden sm:block w-px h-6 bg-[var(--line)] mx-0.5" />

              <AccountMenu
                initials={initials}
                name={displayName}
                email={user.email ?? ''}
                active={ACCOUNT_LINKS.some(l => isActive(l.href, l.exact))}
                onProfile={() => setShowProfile(true)}
                onLogout={async () => { await signOut(); router.push('/') }}
              />

              {/* Hamburger */}
              <button
                onClick={() => setMobileOpen(o => !o)}
                className="xl:hidden p-2 rounded-lg text-gray-400 hover:text-white hover:bg-[var(--surface-2)] transition-colors"
                aria-label="Menu"
              >
                {mobileOpen ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="xl:hidden border-t border-[var(--line)] bg-[var(--ink)] px-4 py-3 space-y-1">
            {[...NAV_LINKS, ...ACCOUNT_LINKS].map(l => (
              <Link key={l.href} href={l.href} className={mobileLinkClass(l.href, l.exact)}>
                {l.label}
              </Link>
            ))}
            {hasConsumo && (
              <Link href="/dashboard/consumo" className={mobileLinkClass('/dashboard/consumo', true)}>
                Consumo
              </Link>
            )}
            {hasWhatsapp && (
              <Link href="/dashboard/whatsapp" className={mobileLinkClass('/dashboard/whatsapp', false)}>
                WhatsApp
              </Link>
            )}
            {hasWhatsappBusiness && (
              <>
                <Link href={CONVERSATIONS_HREF} className={mobileLinkClass(CONVERSATIONS_HREF, false)}>
                  Conversazioni WhatsApp
                  <UnreadBadge count={unreadMessages} tone="message" />
                </Link>
                <Link href="/dashboard/whatsapp-business" className={mobileClass(businessActive)}>
                  WhatsApp Business
                  <UnreadBadge count={unreadAlerts} />
                </Link>
              </>
            )}
            {profile?.role === 'admin' && (
              <>
                <Link href="/dashboard/admin/billing" className={mobileLinkClass('/dashboard/admin/billing', false)}>
                  Billing
                </Link>
                <Link href="/dashboard/admin" className={mobileLinkClass('/dashboard/admin', true)}>
                  Admin
                </Link>
              </>
            )}
            <div className="pt-2 border-t border-[var(--line)]">
              <button
                onClick={async () => { await signOut(); router.push('/') }}
                className="w-full text-left px-4 py-3 rounded-lg text-sm font-medium text-red-400 hover:bg-[var(--surface-2)] transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        )}
      </nav>

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
    </>
  )
}
