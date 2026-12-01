import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useCardStore } from './store/useCardStore'
import { Home } from './pages/Home'
import { CardBrowser } from './pages/CardBrowser'
import { RotateDevice } from './components/RotateDevice'

export function App() {
  const { status, error, load } = useCardStore()
  useEffect(() => {
    void load()
  }, [load])

  return (
    <HashRouter>
      <RotateDevice />
      {status === 'error' ? (
        <div className="flex min-h-dvh items-center justify-center p-6 text-center text-red-300">
          Couldn't load the cube: {error}
        </div>
      ) : status !== 'ready' ? (
        <div className="flex min-h-dvh items-center justify-center text-slate-400">Loading the cube…</div>
      ) : (
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/cards" element={<CardBrowser />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </HashRouter>
  )
}
