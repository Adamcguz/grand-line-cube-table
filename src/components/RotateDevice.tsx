import { useEffect, useState } from 'react'

const query = '(orientation: portrait) and (pointer: coarse) and (max-width: 900px)'

/** Phones are played in landscape; on a touch device held upright, ask the player to rotate. */
export function RotateDevice() {
  const [portrait, setPortrait] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setPortrait(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  if (!portrait) return null
  return (
    <div
      role="alert"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-slate-950 p-8 text-center text-slate-100"
    >
      <svg viewBox="0 0 48 48" className="h-16 w-16 animate-pulse" aria-hidden="true">
        <rect x="14" y="6" width="20" height="36" rx="3" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <path d="M38 30a14 14 0 0 1-10 10" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      <p className="text-xl font-semibold">Rotate your device</p>
      <p className="text-sm text-slate-400">Grand Line Cube Table is played in landscape.</p>
    </div>
  )
}
