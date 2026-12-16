import { ProceduralCharacter } from './characters/ProceduralCharacter'
import { FIGHTER_MAX, FIGHTER_PATTY } from './characters/presets'
import { FIGHTER_X } from './camera/shots'

/** Places the two temporary fighters facing each other across the stage. */
export function Fighters() {
  return (
    <>
      <ProceduralCharacter appearance={FIGHTER_MAX} position={[-FIGHTER_X, 0, 0]} facing={Math.PI / 2} expression="smug" phaseOffset={0} />
      <ProceduralCharacter appearance={FIGHTER_PATTY} position={[FIGHTER_X, 0, 0]} facing={-Math.PI / 2} expression="angry" phaseOffset={1.7} />
    </>
  )
}
