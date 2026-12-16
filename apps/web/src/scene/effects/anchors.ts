/**
 * World-space anchor points on the fighters (head / cheek / guard / feet) for placing VFX.
 *
 * Characters name their head bone 'Head' (Mixamo-style, see scene/characters/rig.ts). We find
 * those nodes in the scene (rescanning rarely, never per frame) and match them to fighters by
 * world X. If no head can be found, fall back to the sim X and a standard head height.
 */
import { Vector3, type Object3D } from 'three'
import { START_X, type FighterIndex } from '@slap/shared'
import { useMatchView } from '../../game/matchView'

const DEFAULT_HEAD_Y = 1.62
const RESCAN_SEC = 0.75

export class FighterAnchors {
  private heads: Object3D[] = []
  private sinceScan = RESCAN_SEC
  private readonly tmp = new Vector3()
  private readonly scene: Object3D

  constructor(scene: Object3D) {
    this.scene = scene
  }

  /** Call once per frame (cheap: only rescans every RESCAN_SEC or when a head got detached). */
  update(dt: number): void {
    this.sinceScan += dt
    let stale = false
    for (const h of this.heads) if (!isAttached(h, this.scene)) stale = true
    if (stale || (this.sinceScan >= RESCAN_SEC && this.heads.length < 2)) this.rescan()
  }

  /** Fighter's sim X (or its start mark when no match is running). */
  fighterX(i: FighterIndex): number {
    // Read the store directly (getFighterView allocates; this runs several times per frame).
    return useMatchView.getState().state?.fighters[i].x ?? (i === 0 ? -START_X : START_X)
  }

  facing(i: FighterIndex): 1 | -1 {
    return useMatchView.getState().state?.fighters[i].facing ?? (i === 0 ? 1 : -1)
  }

  /** Head centre in world space, written into `out`. */
  head(i: FighterIndex, out: Vector3): Vector3 {
    const x = this.fighterX(i)
    let best: Object3D | null = null
    let bestD = 0.9 // a head must be within this X distance of the fighter to count
    for (const h of this.heads) {
      h.getWorldPosition(this.tmp)
      const d = Math.abs(this.tmp.x - x)
      if (d < bestD) {
        bestD = d
        best = h
      }
    }
    if (best) {
      best.getWorldPosition(out)
      // The Head node sits at the base of the skull; lift to roughly the cheek/eye line.
      out.y += 0.12
      return out
    }
    return out.set(x, DEFAULT_HEAD_Y, 0)
  }

  /** The defender's cheek facing the attacker, nudged toward the camera (+Z). */
  cheek(defender: FighterIndex, attacker: FighterIndex, out: Vector3): Vector3 {
    this.head(defender, out)
    const toward = Math.sign(this.fighterX(attacker) - this.fighterX(defender)) || this.facing(defender)
    out.x += toward * 0.2
    out.z += 0.18
    return out
  }

  /** Where the guard (raised forearms) sits for a blocking fighter. */
  guard(defender: FighterIndex, attacker: FighterIndex, out: Vector3): Vector3 {
    this.head(defender, out)
    const toward = Math.sign(this.fighterX(attacker) - this.fighterX(defender)) || this.facing(defender)
    out.x += toward * 0.38
    out.y -= 0.12
    out.z += 0.12
    return out
  }

  private rescan(): void {
    this.sinceScan = 0
    const found: Object3D[] = []
    this.scene.traverse((o) => {
      if (o.name === 'Head') found.push(o)
    })
    this.heads = found
  }
}

function isAttached(o: Object3D, root: Object3D): boolean {
  let p: Object3D | null = o
  while (p) {
    if (p === root) return true
    p = p.parent
  }
  return false
}
