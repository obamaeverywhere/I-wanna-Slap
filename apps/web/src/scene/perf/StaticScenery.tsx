import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Group } from 'three'
import { useGameStore } from '../../state/gameStore'
import { batchStatic } from './batch'

/**
 * Wrap scenery that never moves: it is drawn as a few merged meshes (see batch.ts).
 * Put `userData={{ moves: true }}` on any group inside that is animated.
 */
export function StaticScenery({ children }: { children: ReactNode }) {
  // Quality changes how much scenery there is, so it is built and merged again.
  const quality = useGameStore((s) => s.quality)
  return <Batch key={quality}>{children}</Batch>
}

function Batch({ children }: { children: ReactNode }) {
  const ref = useRef<Group>(null)
  useLayoutEffect(() => (ref.current ? batchStatic(ref.current) : undefined), [])
  return <group ref={ref}>{children}</group>
}
