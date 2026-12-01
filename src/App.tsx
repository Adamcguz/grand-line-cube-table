import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useCardStore } from './store/useCardStore'
import { Home } from './pages/Home'
import { CardBrowser } from './pages/CardBrowser'
import { DraftSetup } from './pages/DraftSetup'
import { Draft } from './pages/Draft'
import { useDraftStore } from './store/useDraftStore'
import { useDeckStore } from './store/useDeckStore'
import { Decks } from './pages/Decks'
import { DeckBuilder } from './pages/DeckBuilder'
import { Play } from './pages/Play'
import { PlaySetup } from './pages/PlaySetup'
import { useGameStore } from './store/useGameStore'
import { RotateDevice } from './components/RotateDevice'

export function App() {
  const { status, error, load, data } = useCardStore()
  const { loaded: draftLoaded, init: initDraft } = useDraftStore()
  const { loaded: decksLoaded, init: initDecks } = useDeckStore()
  const { loaded: gameLoaded, init: initGame } = useGameStore()
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    if (data) {
      void initDraft(data.cards)
      void initDecks(data.cards)
      void initGame(data.cards)
    }
  }, [data, initDraft, initDecks, initGame])

  return (
    <HashRouter>
      <RotateDevice />
      {status === 'error' ? (
        <div className="flex min-h-dvh items-center justify-center p-6 text-center text-red-300">
          Couldn't load the cube: {error}
        </div>
      ) : status !== 'ready' || !draftLoaded || !decksLoaded || !gameLoaded ? (
        <div className="flex min-h-dvh items-center justify-center text-slate-400">Loading the cube…</div>
      ) : (
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/cards" element={<CardBrowser />} />
          <Route path="/draft/new" element={<DraftSetup />} />
          <Route path="/draft" element={<Draft />} />
          <Route path="/decks" element={<Decks />} />
          <Route path="/decks/:id" element={<DeckBuilder />} />
          <Route path="/play/new" element={<PlaySetup />} />
          <Route path="/play" element={<Play />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </HashRouter>
  )
}
