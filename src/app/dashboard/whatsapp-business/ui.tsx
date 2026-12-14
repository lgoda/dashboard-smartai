/** Classi e piccoli pezzi comuni alle pagine WhatsApp Business. */

export const inputClass =
  'w-full px-3 py-2 bg-[var(--ink)] border border-[var(--line)] rounded-lg text-sm text-[var(--text)] placeholder-[var(--mute-2)] focus:outline-none focus:border-[var(--amber)] disabled:opacity-60 disabled:cursor-not-allowed'

export const primaryButton =
  'px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--amber)] text-[#1e293b] hover:bg-[var(--amber-deep)] disabled:opacity-40 transition-colors'

export const secondaryButton =
  'px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--line)] text-[var(--mute)] hover:text-[var(--text)] hover:bg-[var(--surface-2)] disabled:opacity-40 transition-colors'

export const dangerButton =
  'px-3 py-1.5 rounded-lg text-xs font-medium border border-red-500/30 bg-red-500/15 text-red-300 hover:bg-red-500/25 disabled:opacity-40 transition-colors'

export function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null
  return <p className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{text}</p>
}

export function Pager({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size))
  if (pages <= 1) return null
  return (
    <div className="flex items-center gap-3 text-sm text-[var(--mute)]">
      <button type="button" className={secondaryButton} disabled={page === 0} onClick={() => onPage(page - 1)}>Precedente</button>
      <span className="font-mono">{page + 1} / {pages}</span>
      <button type="button" className={secondaryButton} disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Successiva</button>
    </div>
  )
}
