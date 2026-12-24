/**
 * Procedural (synthesised) audio: slaps, whooshes, blocks, crowd, UI clicks, KO gong, fanfare.
 * Always mounted by App (outside the Canvas; must not import three).
 *
 * - No AudioContext until the first user gesture (capture-phase pointerdown/keydown/touchend).
 * - Subscribes to onMatchEvent -> SoundDirector; crowd bed follows the game phase (menu/match only).
 * - Delegated UI blips: click / hover on any <button>.
 * - Mute: M key (ignored while typing) and a small speaker button bottom-left; persisted.
 * - Suspends while the tab is hidden.
 */
import { useEffect, useRef, useState } from 'react'
import { onMatchEvent } from '../game/matchView'
import { useGameStore, type GamePhase } from '../state/gameStore'
import { getAudio, installVisibilityHandling, isMuted, onAudioReady, onMuteChange, setMuted, unlockAudio } from './engine'
import { SoundDirector } from './director'
import { CROWD_LEVEL } from './crowd'
import { installAudioDebug } from './audioDebug'
import './audio.css'

function crowdLevelFor(phase: GamePhase): number {
  if (phase === 'match') return CROWD_LEVEL.match
  if (phase === 'menu') return CROWD_LEVEL.menu
  return CROWD_LEVEL.off
}

/** True when keyboard focus is somewhere the user types text. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

export function AudioDirector() {
  const [muted, setMutedState] = useState(isMuted)
  const phase = useGameStore((s) => s.phase)
  const director = useRef<SoundDirector | null>(null)

  // Unlock on first gesture (and resume on later ones if the browser suspended us).
  useEffect(() => {
    // Only real gestures: browsers refuse sound for scripted events (the controller's menu keys are
    // scripted), and a context made outside a gesture stays suspended and queues sounds for later.
    const unlock = (e: Event) => {
      if (e.isTrusted) unlockAudio()
    }
    const opts = { capture: true, passive: true } as const
    window.addEventListener('pointerdown', unlock, opts)
    window.addEventListener('keydown', unlock, opts)
    window.addEventListener('touchend', unlock, opts)
    const offVis = installVisibilityHandling()
    return () => {
      window.removeEventListener('pointerdown', unlock, opts)
      window.removeEventListener('keydown', unlock, opts)
      window.removeEventListener('touchend', unlock, opts)
      offVis()
    }
  }, [])

  // Build the director once the context exists; wire events + crowd.
  useEffect(() => {
    let offEvents: (() => void) | null = null
    let offPhase: (() => void) | null = null
    const offReady = onAudioReady(() => {
      const a = getAudio()
      if (!a) return
      const d = new SoundDirector(a.ctx, a.chain, (i) => useGameStore.getState().fighters[i].voice)
      director.current = d
      d.voice.prepare()
      d.crowd.setLevel(crowdLevelFor(useGameStore.getState().phase), 2)
      offPhase = useGameStore.subscribe((s, prev) => {
        if (s.phase !== prev.phase) d.crowd.setLevel(crowdLevelFor(s.phase), 1.2)
        if (s.fighters !== prev.fighters) d.voice.prepare()
      })
      offEvents = onMatchEvent((e) => d.onEvent(e))
    })
    return () => {
      offReady()
      offEvents?.()
      offPhase?.()
      director.current?.dispose()
      director.current = null
    }
  }, [])

  // Mute state, M key, delegated UI blips.
  useEffect(() => {
    const offMute = onMuteChange(setMutedState)
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      setMuted(!isMuted())
    }
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as Element | null)?.closest?.('button')
      if (btn && !btn.disabled) director.current?.uiClick()
    }
    let lastHover = 0
    let lastHoverBtn: Element | null = null
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const btn = (e.target as Element | null)?.closest?.('button')
      if (!btn || btn === lastHoverBtn || (btn as HTMLButtonElement).disabled) {
        if (!btn) lastHoverBtn = null
        return
      }
      lastHoverBtn = btn
      const now = performance.now()
      if (now - lastHover < 60) return
      lastHover = now
      director.current?.uiHover()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick, true)
    document.addEventListener('pointerover', onOver, true)
    const offDebug = import.meta.env.DEV ? installAudioDebug() : undefined
    return () => {
      offMute()
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('pointerover', onOver, true)
      offDebug?.()
    }
  }, [])

  return (
    <button
      type="button"
      className={`audio-toggle audio-toggle--${phase}${muted ? ' is-muted' : ''}`}
      onClick={() => setMuted(!muted)}
      aria-label={muted ? 'Unmute sound' : 'Mute sound'}
      aria-pressed={muted}
      title={muted ? 'Sound off (M)' : 'Sound on (M)'}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M4 9.5h3.2L12 5.2v13.6l-4.8-4.3H4z" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        {muted ? (
          <path d="M16 9.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        ) : (
          <path d="M15.5 9a4.2 4.2 0 010 6M18 6.6a7.6 7.6 0 010 10.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
        )}
      </svg>
    </button>
  )
}
