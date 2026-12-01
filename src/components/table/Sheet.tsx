import { useEffect, type ReactNode } from 'react'

/** A modal panel: a bottom sheet on short screens, a centred dialog elsewhere. */
export function Sheet({
  title,
  onClose,
  children,
  wide,
  testId,
}: {
  title: string
  onClose?: () => void
  children: ReactNode
  wide?: boolean
  testId?: string
}) {
  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={title} data-testid={testId} className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[96dvh] w-full flex-col gap-2 overflow-hidden rounded-t-2xl bg-slate-900 p-3 shadow-2xl sm:rounded-2xl ${wide ? 'sm:max-w-5xl' : 'sm:max-w-xl'}`}
      >
        <div className="flex shrink-0 items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate font-semibold text-slate-100">{title}</h2>
          {onClose && (
            <button type="button" onClick={onClose} className="min-h-11 min-w-11 rounded-lg bg-slate-800 px-3 text-slate-200">
              Close
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

export const sheetBtn = 'min-h-11 rounded-lg bg-slate-800 px-3 text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40'
export const sheetPrimary = 'min-h-11 rounded-lg bg-amber-400 px-3 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-40'
