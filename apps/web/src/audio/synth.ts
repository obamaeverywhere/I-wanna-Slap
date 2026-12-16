/**
 * Synthesised sound recipes. Every sound is built from oscillators, filtered noise and envelopes:
 * no samples, nothing to license.
 *
 * Every recipe has the shape (ctx, out, when, ...options) and works on ANY BaseAudioContext, so the
 * exact same code renders in an OfflineAudioContext for automated level checks (see audioDebug.ts).
 * Nodes are created per voice and stop themselves; the browser garbage-collects them afterwards.
 */
import { noiseBuffer } from './engine'

type Ctx = BaseAudioContext

/* ---------------- building blocks ---------------- */

const rand = (a: number, b: number) => a + Math.random() * (b - a)

/** Gain node with an attack / exponential-decay envelope. */
function envGain(ctx: Ctx, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
  return g
}

/** Noise burst through a filter chain into `out`. Returns the source (already scheduled). */
function noise(ctx: Ctx, out: AudioNode, t: number, dur: number, filters: BiquadFilterNode[]): AudioBufferSourceNode {
  const src = ctx.createBufferSource()
  const buf = noiseBuffer(ctx)
  src.buffer = buf
  let node: AudioNode = src
  for (const f of filters) {
    node.connect(f)
    node = f
  }
  node.connect(out)
  // Random start point so consecutive bursts are never identical.
  src.start(t, rand(0, buf.duration - dur - 0.05))
  src.stop(t + dur + 0.05)
  return src
}

function filter(ctx: Ctx, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  return f
}

/** Oscillator with an exponential pitch glide from f0 to f1 over `glide` seconds. */
function osc(ctx: Ctx, out: AudioNode, t: number, dur: number, type: OscillatorType, f0: number, f1 = f0, glide = dur): OscillatorNode {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + glide)
  o.connect(out)
  o.start(t)
  o.stop(t + dur + 0.05)
  return o
}

/** A sine partial with its own envelope (for bells and gongs). */
function partial(ctx: Ctx, out: AudioNode, t: number, freq: number, peak: number, decay: number, drift = 1) {
  const g = envGain(ctx, t, peak, 0.004, decay)
  g.connect(out)
  osc(ctx, g, t, decay + 0.05, 'sine', freq, freq * drift, decay)
}

/* ---------------- combat ---------------- */

/** Quick slap: crisp noise crack + skin thump. `pitch` ~1 (randomised by the caller per hit). */
export function slapQuick(ctx: Ctx, out: AudioNode, t: number, pitch = 1) {
  // Crack: bright band of noise with a very fast decay.
  const crack = envGain(ctx, t, 0.55, 0.001, 0.085)
  crack.connect(out)
  noise(ctx, crack, t, 0.1, [filter(ctx, 'highpass', 1100 * pitch), filter(ctx, 'peaking', 3200 * pitch, 1.2)])
  // Transient click on top.
  const click = envGain(ctx, t, 0.3, 0.0005, 0.018)
  click.connect(out)
  noise(ctx, click, t, 0.03, [filter(ctx, 'highpass', 5000)])
  // Flesh body.
  const body = envGain(ctx, t, 0.28, 0.002, 0.07)
  body.connect(out)
  noise(ctx, body, t, 0.09, [filter(ctx, 'lowpass', 1100 * pitch)])
  // Skin thump: short downward sine.
  const thump = envGain(ctx, t, 0.4, 0.002, 0.11)
  thump.connect(out)
  osc(ctx, thump, t, 0.13, 'sine', 210 * pitch, 85 * pitch, 0.08)
}

/** Heavy slap: a bigger double-layered crack, deep thump and a low boom tail. */
export function slapHeavy(ctx: Ctx, out: AudioNode, t: number, pitch = 1) {
  const crack = envGain(ctx, t, 0.6, 0.001, 0.15)
  crack.connect(out)
  noise(ctx, crack, t, 0.18, [filter(ctx, 'highpass', 800 * pitch), filter(ctx, 'peaking', 2400 * pitch, 1)])
  const crack2 = envGain(ctx, t + 0.012, 0.3, 0.001, 0.1)
  crack2.connect(out)
  noise(ctx, crack2, t + 0.012, 0.12, [filter(ctx, 'bandpass', 4200 * pitch, 0.9)])
  const body = envGain(ctx, t, 0.35, 0.002, 0.14)
  body.connect(out)
  noise(ctx, body, t, 0.16, [filter(ctx, 'lowpass', 900 * pitch)])
  const thump = envGain(ctx, t, 0.45, 0.002, 0.18)
  thump.connect(out)
  osc(ctx, thump, t, 0.2, 'sine', 170 * pitch, 60 * pitch, 0.12)
  // Boom: sub sine + rumble.
  const boom = envGain(ctx, t, 0.55, 0.006, 0.5)
  boom.connect(out)
  osc(ctx, boom, t, 0.55, 'sine', 78, 36, 0.45)
  const rumble = envGain(ctx, t, 0.35, 0.01, 0.35)
  rumble.connect(out)
  noise(ctx, rumble, t, 0.4, [filter(ctx, 'lowpass', 260)])
}

/** Counter sting: bright two-note "ta-DING" with a shimmer glide. Layered on top of the slap. */
export function counterSting(ctx: Ctx, out: AudioNode, t: number) {
  const notes = [1318.5, 1975.5] // E6, B6
  notes.forEach((f, i) => {
    const g = envGain(ctx, t + i * 0.07, 0.22, 0.003, 0.35)
    g.connect(out)
    osc(ctx, g, t + i * 0.07, 0.4, 'triangle', f)
    const g2 = envGain(ctx, t + i * 0.07, 0.06, 0.003, 0.25)
    g2.connect(out)
    osc(ctx, g2, t + i * 0.07, 0.3, 'square', f * 2)
  })
  const sh = envGain(ctx, t, 0.08, 0.05, 0.3)
  sh.connect(out)
  osc(ctx, sh, t, 0.4, 'sawtooth', 600, 2400, 0.3)
}

/** Block: dull "thock" of palm on forearm. */
export function blockThud(ctx: Ctx, out: AudioNode, t: number, pitch = 1) {
  const thump = envGain(ctx, t, 0.6, 0.002, 0.12)
  thump.connect(out)
  osc(ctx, thump, t, 0.14, 'sine', 130 * pitch, 70 * pitch, 0.1)
  const knock = envGain(ctx, t, 0.45, 0.001, 0.07)
  knock.connect(out)
  noise(ctx, knock, t, 0.09, [filter(ctx, 'bandpass', 650 * pitch, 1.4)])
  const wood = envGain(ctx, t, 0.12, 0.001, 0.04)
  wood.connect(out)
  osc(ctx, wood, t, 0.05, 'triangle', 880 * pitch, 700 * pitch, 0.04)
}

/** Air swept by noise through a moving band-pass. */
function sweep(ctx: Ctx, out: AudioNode, t: number, dur: number, f0: number, fMid: number, f1: number, peak: number, q: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(peak, t + dur * 0.4)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  g.connect(out)
  const bp = filter(ctx, 'bandpass', f0, q)
  bp.frequency.setValueAtTime(f0, t)
  bp.frequency.exponentialRampToValueAtTime(fMid, t + dur * 0.45)
  bp.frequency.exponentialRampToValueAtTime(f1, t + dur)
  noise(ctx, g, t, dur, [bp])
}

/** Dodge: a full whoosh. */
export function dodgeWhoosh(ctx: Ctx, out: AudioNode, t: number) {
  const p = rand(0.9, 1.1)
  sweep(ctx, out, t, 0.32, 380 * p, 2300 * p, 600 * p, 0.7, 1.4)
}

/** Whiff: a short thin swish. */
export function whiffSwish(ctx: Ctx, out: AudioNode, t: number) {
  const p = rand(0.9, 1.15)
  sweep(ctx, out, t, 0.18, 1200 * p, 4200 * p, 2200 * p, 0.35, 2)
}

/** Quick slap windup: a tiny tick. */
export function windupTick(ctx: Ctx, out: AudioNode, t: number) {
  const g = envGain(ctx, t, 0.12, 0.001, 0.03)
  g.connect(out)
  osc(ctx, g, t, 0.04, 'triangle', 1500, 1900, 0.03)
}

export interface Voice {
  /** Fade out and stop early (e.g. the windup was interrupted by a hit). */
  stop(at?: number): void
}

/** Heavy windup: a rising "charging" tone that lasts the windup. Returns a handle so it can be cut short. */
export function windupRise(ctx: Ctx, out: AudioNode, t: number, dur: number): Voice {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.06, t + dur * 0.8)
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.04)
  const lp = filter(ctx, 'lowpass', 900, 4)
  lp.frequency.setValueAtTime(500, t)
  lp.frequency.exponentialRampToValueAtTime(3200, t + dur)
  lp.connect(g)
  g.connect(out)
  const a = osc(ctx, lp, t, dur + 0.05, 'sawtooth', 190, 620, dur)
  const b = osc(ctx, lp, t, dur + 0.05, 'square', 192, 626, dur)
  // Wobble for a cartoon "wind-up" feel.
  const lfo = ctx.createOscillator()
  const lfoGain = ctx.createGain()
  lfo.frequency.value = 14
  lfoGain.gain.value = 18
  lfo.connect(lfoGain)
  lfoGain.connect(a.frequency)
  lfoGain.connect(b.frequency)
  lfo.start(t)
  lfo.stop(t + dur + 0.05)
  return {
    stop(at = ctx.currentTime) {
      g.gain.cancelScheduledValues(at)
      g.gain.setValueAtTime(g.gain.value, at)
      g.gain.linearRampToValueAtTime(0.0001, at + 0.03)
    },
  }
}

/* ---------------- match flow ---------------- */

/** Countdown beep (3, 2, 1). */
export function countdownBeep(ctx: Ctx, out: AudioNode, t: number) {
  const g = envGain(ctx, t, 0.4, 0.004, 0.2)
  g.connect(out)
  osc(ctx, g, t, 0.22, 'triangle', 660)
  const g2 = envGain(ctx, t, 0.08, 0.004, 0.12)
  g2.connect(out)
  osc(ctx, g2, t, 0.14, 'square', 1320)
}

/** Saw-stack "brass" note through an opening low-pass. */
function brass(ctx: Ctx, out: AudioNode, t: number, freq: number, dur: number, peak: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(peak, t + 0.025)
  g.gain.setTargetAtTime(peak * 0.7, t + 0.05, 0.1)
  g.gain.setTargetAtTime(0.0001, t + dur, 0.08)
  const lp = filter(ctx, 'lowpass', 600, 1.5)
  lp.frequency.setValueAtTime(500, t)
  lp.frequency.exponentialRampToValueAtTime(3800, t + 0.06)
  lp.frequency.setTargetAtTime(1600, t + 0.08, 0.2)
  lp.connect(g)
  g.connect(out)
  osc(ctx, lp, t, dur + 0.5, 'sawtooth', freq * 0.997)
  osc(ctx, lp, t, dur + 0.5, 'sawtooth', freq * 1.003)
}

/** "SLAP!" stinger on countdown 0: punchy brass chord + crash. */
export function fightStinger(ctx: Ctx, out: AudioNode, t: number) {
  for (const f of [261.6, 329.6, 392, 523.3]) brass(ctx, out, t, f, 0.45, 0.08)
  const crash = envGain(ctx, t, 0.35, 0.002, 0.7)
  crash.connect(out)
  noise(ctx, crash, t, 0.75, [filter(ctx, 'highpass', 3000)])
  const kick = envGain(ctx, t, 0.6, 0.002, 0.22)
  kick.connect(out)
  osc(ctx, kick, t, 0.25, 'sine', 150, 45, 0.15)
}

/** Boxing bell "ding-ding": inharmonic partials with a long ring. */
export function roundBell(ctx: Ctx, out: AudioNode, t: number, strikes = 2) {
  const ratios = [1, 2.32, 4.25, 5.4, 6.8]
  const amps = [0.2, 0.11, 0.07, 0.045, 0.03]
  for (let s = 0; s < strikes; s++) {
    const ts = t + s * 0.3
    ratios.forEach((r, i) => partial(ctx, out, ts, 830 * r, amps[i] * (s === 0 ? 1 : 0.85), 1.6 / (1 + i * 0.4)))
    const hit = envGain(ctx, ts, 0.15, 0.001, 0.02)
    hit.connect(out)
    noise(ctx, hit, ts, 0.03, [filter(ctx, 'highpass', 3000)])
  }
}

/** KO gong: deep, slightly detuned partials that beat and drift down. */
export function koGong(ctx: Ctx, out: AudioNode, t: number) {
  const base = 98
  const ratios = [1, 1.49, 2.01, 2.68, 3.32, 4.13, 5.4]
  const amps = [0.14, 0.1, 0.08, 0.05, 0.04, 0.025, 0.016]
  ratios.forEach((r, i) => {
    partial(ctx, out, t, base * r, amps[i], 2.8 / (1 + i * 0.25), 0.985)
    partial(ctx, out, t, base * r * 1.006, amps[i] * 0.5, 2.4 / (1 + i * 0.25), 0.985)
  })
  const strike = envGain(ctx, t, 0.4, 0.002, 0.25)
  strike.connect(out)
  noise(ctx, strike, t, 0.3, [filter(ctx, 'lowpass', 700)])
  const boom = envGain(ctx, t, 0.5, 0.004, 0.7)
  boom.connect(out)
  osc(ctx, boom, t, 0.75, 'sine', 70, 40, 0.6)
}

/** Match-end fanfare: da-da-da-DAAA. */
export function fanfare(ctx: Ctx, out: AudioNode, t: number) {
  const seq: [number, number, number][] = [
    // [time offset, freq, duration]
    [0, 392, 0.12],
    [0.14, 392, 0.12],
    [0.28, 392, 0.12],
    [0.42, 523.3, 0.9],
  ]
  for (const [dt, f, d] of seq) {
    brass(ctx, out, t + dt, f, d, 0.1)
    brass(ctx, out, t + dt, f * 1.26, d, 0.05)
  }
  // Final chord.
  for (const f of [523.3, 659.3, 784, 1046.5]) brass(ctx, out, t + 0.42, f, 0.95, 0.06)
  const crash = envGain(ctx, t + 0.42, 0.3, 0.002, 1.2)
  crash.connect(out)
  noise(ctx, crash, t + 0.42, 1.25, [filter(ctx, 'highpass', 4000)])
}

/* ---------------- UI ---------------- */

export function uiClick(ctx: Ctx, out: AudioNode, t: number) {
  const g = envGain(ctx, t, 0.18, 0.002, 0.06)
  g.connect(out)
  osc(ctx, g, t, 0.07, 'sine', 900, 1400, 0.04)
  const g2 = envGain(ctx, t, 0.05, 0.001, 0.02)
  g2.connect(out)
  noise(ctx, g2, t, 0.03, [filter(ctx, 'highpass', 6000)])
}

export function uiHover(ctx: Ctx, out: AudioNode, t: number) {
  const g = envGain(ctx, t, 0.05, 0.002, 0.03)
  g.connect(out)
  osc(ctx, g, t, 0.04, 'triangle', 1900 + rand(-60, 60))
}
