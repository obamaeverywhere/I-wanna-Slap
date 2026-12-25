import { useGameStore } from '../state/gameStore'
import { ProceduralCharacter } from './characters/ProceduralCharacter'
import { GroundShadows } from './effects/GroundShadows'
import { FIGHTER_X } from './camera/shots'

/**
 * The two fighters on stage (owned by integration). Appearances come from the game store;
 * during a match, position/action come from the match view via fighterIndex.
 * Hidden in the creator, which shows its own preview character.
 */
export function Fighters() {
  const phase = useGameStore((s) => s.phase)
  const [a, b] = useGameStore((s) => s.fighters)
  if (phase === 'creator') return null
  const inMatch = phase === 'match'
  return (
    <>
      <GroundShadows />
      <ProceduralCharacter
        key={`f0-${a.id}-${JSON.stringify(a)}`}
        appearance={a}
        fighterIndex={0}
        position={[-FIGHTER_X, 0, 0]}
        facing={Math.PI / 2}
        expression={inMatch ? 'neutral' : 'smug'}
        phaseOffset={0}
      />
      <ProceduralCharacter
        key={`f1-${b.id}-${JSON.stringify(b)}`}
        appearance={b}
        fighterIndex={1}
        position={[FIGHTER_X, 0, 0]}
        facing={-Math.PI / 2}
        expression={inMatch ? 'neutral' : 'angry'}
        phaseOffset={1.7}
      />
    </>
  )
}
