/**
 * Match VFX engine: turns SimEvents + live fighter state into particles and comic words.
 * Owns one ParticleSystem (single draw call) and one WordPool. Driven by MatchEffects.tsx.
 *
 * Event -> effect map
 *  hit       glow flash, impact ring(s), cartoon stars, spark streaks, sweat/spit droplets, word
 *            (a Bangla line; heavy: bigger; counter: pink/cyan flair)
 *  blocked   hex shield flash at the guard, deflected sparks (no word: the HUD shows the line)
 *  dodged    speed lines past the dodger + whoosh puffs (no word: the HUD shows the line)
 *  whiff     small air-swish arc in front of the attacker, small teasing line
 *  taunt     the taunt line over the taunter's head
 *  ko        flash + rings + star burst (no word: HUD K.O. banner); dizzy stars orbit the loser's head while 'ko'
 *  matchEnd  confetti cannons from both sides of the stage
 *  (state)   dust puffs at the feet while a fighter slides from knockback
 */
import { Color, Group, Vector3, type Camera, type Object3D } from 'three'
import type { FighterIndex, MatchState, SimEvent } from '@slap/shared'
import { ParticleSystem, createSpec, resetSpec, type ParticleSpec } from './particles'
import { Shape, createParticleAtlas } from './particleAtlas'
import { lineFor } from '../../game/bangla/lines'
import { WORD_STYLES, WordPool } from './words'
import { FighterAnchors } from './anchors'

/** Pool capacity (allocated once; low tier simply spawns fewer). */
const CAPACITY = 1400

/** Palette from styles/global.css, plus HDR boosts so key bits catch the bloom threshold. */
const C = {
  sun: new Color('#ffd23f'),
  coral: new Color('#ff5a3c'),
  pink: new Color('#ff3d9a'),
  cyan: new Color('#38e1ff'),
  cream: new Color('#fff3e0'),
  white: new Color('#ffffff'),
  sweat: new Color('#bfe9ff'),
  dust: new Color('#c9b7a6'),
  lilac: new Color('#b9a7d6'),
  red: new Color('#d9243d'),
  green: new Color('#5be37d'),
}
const CONFETTI = [C.sun, C.coral, C.pink, C.cyan, C.cream, C.green]

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(arr: readonly T[]): T => arr[(Math.random() * arr.length) | 0]

export class VfxEngine {
  readonly root = new Group()
  /** Particle multiplier for the current quality tier (1 high, ~0.45 low). */
  density = 1

  private readonly particles: ParticleSystem
  private readonly words: WordPool
  private readonly anchors: FighterAnchors
  private readonly spec: ParticleSpec = createSpec()
  private readonly p = new Vector3()
  private readonly q = new Vector3()
  /** Seconds of guaranteed dizzy stars after a KO event (in case the action lags or is absent). */
  private readonly koTimer = [0, 0]
  private readonly dustAcc = [0, 0]
  private time = 0
  private warmFrames = 3

  constructor(scene: Object3D) {
    this.root.name = 'MatchEffects'
    this.particles = new ParticleSystem(CAPACITY, createParticleAtlas())
    this.words = new WordPool(5)
    this.anchors = new FighterAnchors(scene)
    this.root.add(this.particles.mesh)
    for (const s of this.words.sprites) this.root.add(s)
  }

  /** Live particle count (debug / perf). */
  get particleCount(): number {
    return this.particles.count
  }

  /**
   * Draws every kind of effect once, invisibly. Browsers finish a shader and upload a picture only when it is
   * first drawn, which would otherwise freeze the game at the first slap.
   */
  private warm(): void {
    const s = this.spec
    resetSpec(s)
    s.y = 1
    s.alpha = 0
    s.life = 0.05
    this.particles.emit(s)
    this.words.warm()
  }

  /* ---------------- events ---------------- */

  onEvent(e: SimEvent): void {
    switch (e.type) {
      case 'hit':
        this.hit(e.attacker, e.defender, e.power === 'heavy', e.counter, lineFor(e)!.text)
        break
      case 'blocked':
        this.blocked(e.attacker, e.defender)
        break
      case 'dodged':
        this.dodged(e.attacker, e.defender)
        break
      case 'whiff':
        this.whiff(e.attacker, lineFor(e)!.text)
        break
      case 'taunt':
        this.taunt(e.fighter, lineFor(e)!.text)
        break
      case 'land':
        this.landing(e.fighter)
        break
      case 'ko':
        this.ko(e.loser)
        break
      case 'matchEnd':
        this.confetti()
        break
      case 'roundStart':
        this.clear()
        break
      default:
        break
    }
  }

  /* ---------------- per frame ---------------- */

  /**
   * @param realDt  unscaled frame time (anchors, timers)
   * @param vdt     visual dt (slow motion applied) for particle motion
   */
  update(realDt: number, vdt: number, state: MatchState | null, camera: Camera): void {
    this.time += vdt
    if (this.warmFrames > 0 && !state) {
      this.warm()
      this.warmFrames--
    }
    this.anchors.update(realDt)

    if (state) {
      for (let i = 0 as FighterIndex; i < 2; i = (i + 1) as FighterIndex) this.dust(i, state, vdt)
    }

    this.particles.update(vdt)

    for (let i = 0 as FighterIndex; i < 2; i = (i + 1) as FighterIndex) {
      this.koTimer[i] = Math.max(0, this.koTimer[i] - realDt)
      const down = state ? state.fighters[i].action === 'ko' : false
      if (down || this.koTimer[i] > 0) this.dizzyStars(i)
    }

    this.particles.commit()
    this.words.update(vdt, camera)
  }

  clear(): void {
    this.particles.clear()
    this.words.clear()
    this.koTimer[0] = this.koTimer[1] = 0
    this.dustAcc[0] = this.dustAcc[1] = 0
  }

  dispose(): void {
    this.particles.dispose()
    this.words.dispose()
  }

  /* ---------------- effect recipes ---------------- */

  private n(count: number): number {
    return Math.max(1, Math.round(count * this.density))
  }

  private hit(attacker: FighterIndex, defender: FighterIndex, heavy: boolean, counter: boolean, line: string): void {
    const P = this.anchors.cheek(defender, attacker, this.p)
    // Direction the slap travels (from attacker toward defender) on X.
    const dir = Math.sign(this.anchors.fighterX(defender) - this.anchors.fighterX(attacker)) || 1
    const s = this.spec
    const big = heavy ? 1.45 : 1
    const flair = counter ? C.pink : heavy ? C.coral : C.sun

    // 1) Flash: additive glow.
    resetSpec(s)
    s.x = P.x; s.y = P.y; s.z = P.z + 0.05
    s.shape = Shape.GLOW; s.additive = 1
    s.life = heavy ? 0.16 : 0.11
    s.size0 = 0.35 * big; s.size1 = 0.8 * big
    s.color.copy(counter ? C.pink : C.cream).multiplyScalar(counter ? 1.6 : 1.3)
    this.particles.emit(s)

    // 2) Impact ring(s).
    const rings = heavy || counter ? 2 : 1
    for (let r = 0; r < rings; r++) {
      resetSpec(s)
      s.x = P.x; s.y = P.y; s.z = P.z + 0.04
      s.shape = Shape.RING
      s.life = 0.26 + r * 0.1
      s.size0 = 0.15; s.size1 = (0.8 + r * 0.45) * big
      s.color.copy(r === 0 ? (counter ? C.cyan : C.sun) : flair).multiplyScalar(1.8)
      s.additive = 0.4
      this.particles.emit(s)
    }

    // 3) Cartoon stars flying out (biased along the slap direction).
    const stars = this.n(heavy ? 11 : counter ? 9 : 6)
    for (let i = 0; i < stars; i++) {
      resetSpec(s)
      const a = rnd(0, Math.PI * 2)
      const sp = rnd(2.2, 4.6) * (heavy ? 1.25 : 1)
      s.x = P.x; s.y = P.y; s.z = P.z + 0.06
      s.vx = Math.cos(a) * sp + dir * 1.6
      s.vy = Math.sin(a) * sp + 0.8
      s.vz = rnd(-0.5, 1.2)
      s.drag = 3.2; s.gravity = -4
      s.shape = Shape.STAR
      s.life = rnd(0.38, 0.62)
      const sz = rnd(0.12, 0.2) * (heavy ? 1.25 : 1)
      s.size0 = sz * 1.3; s.size1 = sz * 0.5
      s.rot = rnd(0, 6.28); s.rotVel = rnd(-10, 10)
      s.color.copy(counter ? pick([C.pink, C.cyan, C.sun]) : pick([C.sun, C.sun, C.coral, C.cream])).multiplyScalar(1.5)
      this.particles.emit(s)
    }

    // 4) Spark streaks (additive, stretched by velocity).
    const sparks = this.n(heavy ? 16 : 9)
    for (let i = 0; i < sparks; i++) {
      resetSpec(s)
      const a = rnd(0, Math.PI * 2)
      const sp = rnd(4.5, 8.5)
      s.x = P.x; s.y = P.y; s.z = P.z + 0.05
      s.vx = Math.cos(a) * sp + dir * 2
      s.vy = Math.sin(a) * sp
      s.vz = rnd(-1, 1.5)
      s.drag = 6
      s.shape = Shape.SPARK; s.additive = 1
      s.stretch = 0.12
      s.life = rnd(0.14, 0.26)
      s.size0 = 0.14; s.size1 = 0.08
      s.color.copy(counter ? C.cyan : C.sun).multiplyScalar(3)
      this.particles.emit(s)
    }

    // 5) Sweat / spit droplets flung away from the attacker, falling with gravity.
    const drops = this.n(heavy ? 10 : 6)
    for (let i = 0; i < drops; i++) {
      resetSpec(s)
      s.x = P.x + rnd(-0.05, 0.05); s.y = P.y + rnd(-0.05, 0.08); s.z = P.z
      s.vx = dir * rnd(1.4, 3.4); s.vy = rnd(0.8, 2.8); s.vz = rnd(-0.6, 1)
      s.gravity = -9.5; s.drag = 0.6
      s.shape = Shape.DROP
      s.life = rnd(0.55, 0.85)
      s.size0 = s.size1 = rnd(0.035, 0.065)
      s.color.copy(C.sweat).multiplyScalar(1.2)
      this.particles.emit(s)
    }

    // 6) Comic word, offset up and toward the attacker so it doesn't cover the victim's face.
    const style = counter ? WORD_STYLES.counter : heavy ? WORD_STYLES.heavy : WORD_STYLES.quick
    this.words.show(line, style, P.x - dir * 0.35 + rnd(-0.1, 0.1), P.y + 0.52, P.z + 0.3, heavy || counter ? 1.6 : 1.3, 1.05)
  }

  private blocked(attacker: FighterIndex, defender: FighterIndex): void {
    const P = this.anchors.guard(defender, attacker, this.p)
    const dir = Math.sign(this.anchors.fighterX(defender) - this.anchors.fighterX(attacker)) || 1
    const s = this.spec

    resetSpec(s)
    s.x = P.x; s.y = P.y; s.z = P.z
    s.shape = Shape.SHIELD
    s.life = 0.3
    s.size0 = 0.45; s.size1 = 0.8
    s.color.copy(C.cyan).multiplyScalar(2)
    s.additive = 0.5
    this.particles.emit(s)

    resetSpec(s)
    s.x = P.x; s.y = P.y; s.z = P.z + 0.02
    s.shape = Shape.GLOW; s.additive = 1
    s.life = 0.14
    s.size0 = 0.5; s.size1 = 0.9
    s.color.copy(C.cyan).multiplyScalar(1.6)
    this.particles.emit(s)

    // Sparks glance off back toward the attacker.
    const n = this.n(7)
    for (let i = 0; i < n; i++) {
      resetSpec(s)
      s.x = P.x; s.y = P.y; s.z = P.z + 0.04
      s.vx = -dir * rnd(2, 4.5); s.vy = rnd(-2.5, 3); s.vz = rnd(-0.5, 1.2)
      s.drag = 5
      s.shape = Shape.SPARK; s.additive = 1; s.stretch = 0.12
      s.life = rnd(0.14, 0.22)
      s.size0 = 0.11; s.size1 = 0.06
      s.color.copy(C.white).multiplyScalar(2.2)
      this.particles.emit(s)
    }
    // No word here: the HUD shows the line.
  }

  private dodged(attacker: FighterIndex, defender: FighterIndex): void {
    this.anchors.head(defender, this.p)
    const P = this.p
    const dir = Math.sign(this.anchors.fighterX(defender) - this.anchors.fighterX(attacker)) || 1
    const s = this.spec
    // Speed lines streaking past the dodger, in the direction they lean (away from the attacker).
    const lines = this.n(10)
    for (let i = 0; i < lines; i++) {
      resetSpec(s)
      s.x = P.x + rnd(-0.3, 0.1) * dir; s.y = P.y + rnd(-0.7, 0.25); s.z = P.z + rnd(0, 0.35)
      s.vx = dir * rnd(5, 8); s.vy = 0; s.vz = 0
      s.drag = 7
      s.shape = Shape.SPARK; s.additive = 0.7; s.stretch = 1.1
      s.life = rnd(0.2, 0.32)
      s.size0 = 0.12; s.size1 = 0.08
      s.alpha = 1
      s.color.copy(C.cream).multiplyScalar(1.4)
      this.particles.emit(s)
    }
    // Whoosh trail: soft puffs along the path the hand cut through.
    this.anchors.head(attacker, this.q)
    const trail = this.n(4)
    for (let i = 0; i < trail; i++) {
      const t = (i + 0.5) / trail
      resetSpec(s)
      s.x = this.q.x + (P.x - this.q.x) * t; s.y = P.y + Math.sin(t * Math.PI) * 0.12; s.z = P.z + 0.25
      s.vx = dir * 0.6
      s.shape = Shape.PUFF
      s.life = 0.35 + t * 0.15
      s.size0 = 0.22; s.size1 = 0.45
      s.alpha = 0.5
      s.color.copy(C.lilac)
      s.fadeIn = 0.15
      this.particles.emit(s)
    }
    // No word here: the HUD shows the line.
  }

  private whiff(attacker: FighterIndex, line: string): void {
    this.anchors.head(attacker, this.p)
    const P = this.p
    const facing = this.anchors.facing(attacker)
    const s = this.spec
    // A short arc of faint streaks where the hand swung through empty air.
    const n = this.n(6)
    for (let i = 0; i < n; i++) {
      const a = -0.9 + (1.8 * i) / Math.max(1, n - 1)
      resetSpec(s)
      s.x = P.x + facing * (0.65 + Math.cos(a) * 0.25); s.y = P.y - 0.05 + Math.sin(a) * 0.3; s.z = P.z + 0.25
      // Tangent of the arc (swinging downward-across).
      s.vx = facing * -Math.sin(a) * 2.5 + facing * 1.5; s.vy = Math.cos(a) * 2.5 * -1; s.vz = 0
      s.drag = 6
      s.shape = Shape.SPARK; s.additive = 0.6; s.stretch = 0.9
      s.life = 0.2 + i * 0.015
      s.size0 = 0.08; s.size1 = 0.05
      s.alpha = 0.8
      s.color.copy(C.cream).multiplyScalar(1.3)
      this.particles.emit(s)
    }
    this.words.show(line, WORD_STYLES.whiff, P.x + facing * 0.9, P.y + 0.45, P.z + 0.3, 0.9, 0.8)
  }

  /** A speech burst over the taunter's head. */
  private taunt(fighter: FighterIndex, line: string): void {
    const P = this.anchors.head(fighter, this.p)
    // Nudged toward the rival, so it stays on narrow phone screens.
    const inward = Math.sign(this.anchors.fighterX(fighter === 0 ? 1 : 0) - this.anchors.fighterX(fighter)) || 1
    this.words.show(line, WORD_STYLES.taunt, P.x + inward * 0.25, P.y + 0.62, P.z + 0.3, 1.5, 1.3)
  }

  private ko(loser: FighterIndex): void {
    this.koTimer[loser] = 1.5
    const P = this.anchors.head(loser, this.p)
    const s = this.spec

    resetSpec(s)
    s.x = P.x; s.y = P.y; s.z = P.z + 0.2
    s.shape = Shape.GLOW; s.additive = 1
    s.life = 0.22
    s.size0 = 0.6; s.size1 = 1.3
    s.color.copy(C.sun).multiplyScalar(1.5)
    this.particles.emit(s)

    for (let r = 0; r < 3; r++) {
      resetSpec(s)
      s.x = P.x; s.y = P.y; s.z = P.z + 0.1
      s.shape = Shape.RING
      s.life = 0.35 + r * 0.12
      s.size0 = 0.2; s.size1 = 1.1 + r * 0.6
      s.color.copy(r === 1 ? C.pink : C.sun).multiplyScalar(2)
      s.additive = 0.4
      this.particles.emit(s)
    }

    const n = this.n(18)
    for (let i = 0; i < n; i++) {
      resetSpec(s)
      const a = rnd(0, Math.PI * 2)
      const sp = rnd(3, 6.5)
      s.x = P.x; s.y = P.y; s.z = P.z + 0.1
      s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp + 1.5; s.vz = rnd(-1, 2)
      s.drag = 2.4; s.gravity = -5
      s.shape = Shape.STAR
      s.life = rnd(0.6, 1.0)
      const sz = rnd(0.1, 0.18)
      s.size0 = sz * 1.3; s.size1 = sz * 0.6
      s.rot = rnd(0, 6.28); s.rotVel = rnd(-8, 8)
      s.color.copy(pick([C.sun, C.sun, C.coral, C.pink, C.cream])).multiplyScalar(1.6)
      this.particles.emit(s)
    }
    // No KO word: the HUD's big K.O. banner owns this moment; clear any hit word so it doesn't compete.
    this.words.clear()
  }

  private confetti(): void {
    const s = this.spec
    const n = this.n(170)
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? -1 : 1
      resetSpec(s)
      s.x = side * 3.1; s.y = 0.3; s.z = rnd(-0.4, 0.6)
      s.vx = -side * rnd(1.5, 4.5); s.vy = rnd(6.5, 10); s.vz = rnd(-1, 1.6)
      s.gravity = -6; s.drag = 1.6
      s.shape = Shape.CONFETTI
      s.life = rnd(2.6, 4)
      s.size0 = s.size1 = rnd(0.07, 0.11)
      s.rot = rnd(0, 6.28); s.rotVel = rnd(-6, 6)
      s.flutter = rnd(5, 11)
      s.color.copy(pick(CONFETTI)).multiplyScalar(1.15)
      this.particles.emit(s)
    }
    // Celebratory glints.
    const g = this.n(24)
    for (let i = 0; i < g; i++) {
      resetSpec(s)
      s.x = rnd(-2.6, 2.6); s.y = rnd(1.8, 3.2); s.z = rnd(-0.5, 0.8)
      s.vy = rnd(-0.4, 0.2)
      s.shape = Shape.STAR; s.additive = 0.6
      s.life = rnd(0.6, 1.4)
      s.fadeIn = 0.3
      s.size0 = 0.05; s.size1 = rnd(0.12, 0.2)
      s.rotVel = rnd(-3, 3)
      s.color.copy(C.sun).multiplyScalar(2)
      this.particles.emit(s)
    }
  }

  /** Ring of dust at the feet on touchdown. */
  private landing(i: FighterIndex): void {
    const x = this.anchors.fighterX(i)
    const s = this.spec
    const count = this.n(9)
    for (let n = 0; n < count; n++) {
      const a = (n / count) * Math.PI * 2
      resetSpec(s)
      s.x = x + Math.cos(a) * 0.2; s.y = 0.06; s.z = Math.sin(a) * 0.2
      s.vx = Math.cos(a) * rnd(1, 1.7); s.vy = rnd(0.2, 0.5); s.vz = Math.sin(a) * rnd(0.6, 1.2)
      s.drag = 3.5
      s.shape = Shape.PUFF
      s.life = rnd(0.3, 0.5)
      s.size0 = 0.1; s.size1 = rnd(0.28, 0.4)
      s.rot = rnd(0, 6.28)
      s.alpha = 0.5
      s.fadeIn = 0.05
      s.color.copy(C.dust)
      this.particles.emit(s)
    }
  }

  /** Dust kicked up at the feet while sliding from knockback. */
  private dust(i: FighterIndex, state: MatchState, vdt: number): void {
    const f = state.fighters[i]
    const speed = Math.abs(f.vx) // units per tick
    if (speed < 0.022 || f.action === 'ko' || f.y > 0) {
      this.dustAcc[i] = 0
      return
    }
    // Puffs per second scale with slide speed.
    this.dustAcc[i] += vdt * Math.min(40, speed * 380) * this.density
    const s = this.spec
    while (this.dustAcc[i] >= 1) {
      this.dustAcc[i] -= 1
      resetSpec(s)
      const back = -Math.sign(f.vx)
      s.x = f.x + rnd(-0.2, 0.2); s.y = 0.06; s.z = rnd(-0.25, 0.3)
      s.vx = back * rnd(0.2, 0.9) + f.vx * 6; s.vy = rnd(0.3, 0.9); s.vz = rnd(-0.3, 0.3)
      s.drag = 2.5
      s.shape = Shape.PUFF
      s.life = rnd(0.45, 0.75)
      s.size0 = rnd(0.12, 0.18); s.size1 = rnd(0.35, 0.55)
      s.rot = rnd(0, 6.28); s.rotVel = rnd(-1, 1)
      s.alpha = 0.55
      s.fadeIn = 0.1
      s.color.copy(C.dust)
      this.particles.emit(s)
    }
  }

  /** Cartoon stars (and one glint) circling the KO'd fighter's head; drawn per frame, not simulated. */
  private dizzyStars(i: FighterIndex): void {
    const H = this.anchors.head(i, this.q)
    const s = this.spec
    const count = 5
    const t = this.time
    for (let k = 0; k < count; k++) {
      const a = t * 3.2 + (k / count) * Math.PI * 2
      resetSpec(s)
      s.x = H.x + Math.cos(a) * 0.36
      s.y = H.y + 0.3 + Math.sin(a * 2) * 0.03
      s.z = H.z + Math.sin(a) * 0.22
      s.shape = Shape.STAR
      // Stars behind the head read smaller (fake depth).
      s.size0 = 0.17 + Math.sin(a) * 0.04
      s.rot = t * 4 + k
      s.color.copy(k % 2 === 0 ? C.sun : C.cream).multiplyScalar(1.7)
      this.particles.addImmediate(s)
    }
  }
}
