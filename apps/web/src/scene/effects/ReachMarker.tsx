/**
 * Floor marker for the local fighter's slap reach. The arc sits exactly REACH away (the same number
 * the sim uses), so it is an honest promise: rival's feet on or inside the arc = a slap connects.
 * Cool blue while out of range, hot orange when a slap would land.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DoubleSide, MathUtils, MeshBasicMaterial, RingGeometry, type Group } from 'three'
import { canReach, isAirborne, REACH } from '@slap/shared'
import { fighterX, useMatchView } from '../../game/matchView'
import { Follow } from '../perf/follow'

const SPREAD = 0.62 // radians either side of straight ahead
// Neither colour appears in the floor art, so the marker never reads as paint.
const OUT = new Color('#38e1ff')
const IN = new Color('#ff6a1a')

export function ReachMarker() {
  const group = useRef<Group>(null)
  const warm = useRef(3)
  const follow = useMemo(() => new Follow(), [])
  const res = useMemo(() => {
    const mat = () => new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, toneMapped: false })
    return {
      edge: new RingGeometry(REACH - 0.045, REACH + 0.045, 48, 1, -SPREAD, SPREAD * 2),
      fill: new RingGeometry(0.42, REACH - 0.035, 48, 1, -SPREAD, SPREAD * 2),
      edgeMat: mat(),
      fillMat: mat(),
    }
  }, [])
  useEffect(
    () => () => {
      res.edge.dispose()
      res.fill.dispose()
      res.edgeMat.dispose()
      res.fillMat.dispose()
    },
    [res],
  )

  useFrame((_, rawDt) => {
    const g = group.current
    if (!g) return
    const { state, localIndex } = useMatchView.getState()
    const live = state !== null && (state.phase === 'fighting' || state.phase === 'countdown')
    if (!state) {
      // Drawn (fully transparent) for the first frames, so its shader is ready before the first match.
      g.visible = warm.current-- > 0
      res.edgeMat.opacity = res.fillMat.opacity = 0
      return
    }
    const dt = Math.min(rawDt, 0.1)
    const me = state.fighters[localIndex]
    const foe = state.fighters[localIndex === 0 ? 1 : 0]
    const inRange = canReach(me, foe)
    const show = live && !isAirborne(me)
    // Same motion as the character root, so the marker stays glued to the feet.
    g.position.x = follow.to(fighterX(localIndex) ?? me.x, dt)
    g.rotation.y = me.facing === 1 ? 0 : Math.PI
    g.visible = true
    res.edgeMat.opacity = MathUtils.damp(res.edgeMat.opacity, show ? (inRange ? 1 : 0.8) : 0, 14, dt)
    res.fillMat.opacity = MathUtils.damp(res.fillMat.opacity, show ? (inRange ? 0.42 : 0.14) : 0, 14, dt)
    res.edgeMat.color.lerp(inRange ? IN : OUT, Math.min(1, dt * 16))
    res.fillMat.color.copy(res.edgeMat.color)
  })

  return (
    <group ref={group} visible={false} position-y={0.012}>
      <mesh geometry={res.fill} material={res.fillMat} rotation-x={-Math.PI / 2} renderOrder={1} />
      <mesh geometry={res.edge} material={res.edgeMat} rotation-x={-Math.PI / 2} renderOrder={2} />
    </group>
  )
}
