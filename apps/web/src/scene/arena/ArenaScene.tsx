/**
 * Renders the arena chosen in game/arenas.ts. Each arena keeps the same fighting floor at y = 0
 * (radius STAGE_RADIUS around the origin) and puts its scenery behind and beside it: the camera
 * always looks from the front (+Z), so the front stays open.
 */
import { useEffect } from 'react'
import { isArenaId, type ArenaId } from '@slap/shared'
import { rollArenaForMatch, setOnlineArena, useShownArena } from '../../game/arenas'
import { useNet } from '../../net/netStore'
import { useGameStore } from '../../state/gameStore'
import { StadiumArena } from './StadiumArena'
import { RooftopArena } from './RooftopArena'
import { TeaStallArena } from './TeaStallArena'
import { WeddingArena } from './WeddingArena'

const SCENES: Record<ArenaId, () => React.JSX.Element> = {
  stadium: StadiumArena,
  rooftop: RooftopArena,
  teaStall: TeaStallArena,
  wedding: WeddingArena,
}

export function ArenaScene() {
  const current = useShownArena()
  // "Random" picks a new arena whenever a match starts.
  useEffect(
    () =>
      useGameStore.subscribe((s, prev) => {
        if (s.phase === 'match' && prev.phase !== 'match' && s.matchMode === 'practice') rollArenaForMatch()
      }),
    [],
  )
  // Online, both players see the room's arena. The main menu always shows this device's own pick.
  const roomArena = useNet((s) => s.room?.arena)
  const inRoom = useGameStore((s) => s.phase === 'lobby' || (s.phase === 'match' && s.matchMode === 'online'))
  useEffect(() => setOnlineArena(inRoom && isArenaId(roomArena) ? roomArena : null), [inRoom, roomArena])
  const Scene = SCENES[current]
  return <Scene key={current} />
}
