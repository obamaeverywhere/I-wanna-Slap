import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Object3D, type InstancedMesh } from 'three'

/** Seating layout shared by the stands geometry and the crowd placement. */
export const STANDS = {
  /** RingGeometry angles (counter-clockwise from +X in the ring's plane; rotated flat this spans the back half, -Z). */
  arcStart: -0.35,
  arcLength: Math.PI + 0.7,
  depth: 1.4,
  step: 0.6,
  tiers: [0, 1, 2, 3].map((k) => ({ r: 8 + k * 1.4, y: -0.1 + k * 0.6 })),
} as const

interface Fan {
  x: number
  y: number
  z: number
  yaw: number
  phase: number
  speed: number
  hype: number
  scale: number
}

const PALETTE = ['#ff5a3c', '#38e1ff', '#ffd23f', '#ff3d9a', '#7c5cff', '#1fb5a3', '#f4f1ea', '#ff7a3d']
const SKIN = ['#f1c7a5', '#e0a47a', '#b77b52', '#8d5a3b', '#5e3a26']

/**
 * Stylised crowd: two instanced meshes (bodies + heads), one draw call each.
 * Fans bounce with individual rhythm. Matrices are updated in place each frame.
 */
export function Crowd({ density = 1 }: { density?: number }) {
  const bodies = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)

  const fans = useMemo<Fan[]>(() => {
    const list: Fan[] = []
    const spacing = 0.62 / Math.sqrt(density)
    for (const tier of STANDS.tiers) {
      const r = tier.r + STANDS.depth * 0.55
      const count = Math.floor((STANDS.arcLength * r) / spacing)
      for (let i = 0; i < count; i++) {
        if (Math.random() < 0.08) continue // empty seats look more natural
        const a = STANDS.arcStart + ((i + 0.5 + (Math.random() - 0.5) * 0.4) / count) * STANDS.arcLength
        const x = Math.cos(a) * r
        const z = -Math.sin(a) * r
        list.push({
          x,
          y: tier.y,
          z,
          yaw: Math.atan2(-x, -z), // face the stage centre
          phase: Math.random() * Math.PI * 2,
          speed: 5 + Math.random() * 4,
          hype: Math.random() < 0.35 ? 0.18 + Math.random() * 0.12 : 0.03,
          scale: 0.85 + Math.random() * 0.3,
        })
      }
    }
    return list
  }, [density])

  useLayoutEffect(() => {
    const c = new Color()
    fans.forEach((_, i) => {
      bodies.current?.setColorAt(i, c.set(PALETTE[(Math.random() * PALETTE.length) | 0]).multiplyScalar(0.4))
      heads.current?.setColorAt(i, c.set(SKIN[(Math.random() * SKIN.length) | 0]).multiplyScalar(0.55))
    })
    if (bodies.current?.instanceColor) bodies.current.instanceColor.needsUpdate = true
    if (heads.current?.instanceColor) heads.current.instanceColor.needsUpdate = true
  }, [fans])

  const dummy = useMemo(() => new Object3D(), [])

  useFrame(({ clock }) => {
    const b = bodies.current
    const h = heads.current
    if (!b || !h) return
    const t = clock.elapsedTime
    for (let i = 0; i < fans.length; i++) {
      const f = fans[i]
      const jump = Math.max(0, Math.sin(t * f.speed + f.phase)) * f.hype
      dummy.position.set(f.x, f.y + 0.42 * f.scale + jump, f.z)
      dummy.rotation.set(0, f.yaw, 0)
      dummy.scale.setScalar(f.scale)
      dummy.updateMatrix()
      b.setMatrixAt(i, dummy.matrix)
      dummy.position.y += 0.5 * f.scale
      dummy.updateMatrix()
      h.setMatrixAt(i, dummy.matrix)
    }
    b.instanceMatrix.needsUpdate = true
    h.instanceMatrix.needsUpdate = true
  })

  return (
    <group>
      <instancedMesh key={`b${fans.length}`} ref={bodies} args={[undefined, undefined, fans.length]} frustumCulled={false}>
        <capsuleGeometry args={[0.2, 0.36, 4, 10]} />
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
      <instancedMesh key={`h${fans.length}`} ref={heads} args={[undefined, undefined, fans.length]} frustumCulled={false}>
        <sphereGeometry args={[0.17, 12, 10]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
    </group>
  )
}
