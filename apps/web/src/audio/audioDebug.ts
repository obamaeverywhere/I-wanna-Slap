/**
 * DEV-only audio checks: `window.__slapAudioDebug`.
 *   await __slapAudioDebug.renderAll()  -> per-sound { peak, rms, nan } rendered offline through the master chain
 *   __slapAudioDebug.state()             -> live context state ('none' before the first gesture)
 * Rendering uses OfflineAudioContext, so it is silent and works even while muted.
 */
import { buildMasterChain, getAudio, isMuted } from './engine'
import { Crowd } from './crowd'
import * as S from './synth'

type Recipe = (ctx: BaseAudioContext, out: AudioNode, t: number) => void

const RECIPES: Record<string, Recipe> = {
  slapQuick: (c, o, t) => S.slapQuick(c, o, t, 1),
  slapQuickHigh: (c, o, t) => S.slapQuick(c, o, t, 1.14),
  slapHeavy: (c, o, t) => S.slapHeavy(c, o, t, 1),
  counter: (c, o, t) => {
    S.slapHeavy(c, o, t, 1)
    S.counterSting(c, o, t + 0.03)
  },
  blockThud: (c, o, t) => S.blockThud(c, o, t),
  dodgeWhoosh: (c, o, t) => S.dodgeWhoosh(c, o, t),
  whiffSwish: (c, o, t) => S.whiffSwish(c, o, t),
  windupTick: (c, o, t) => S.windupTick(c, o, t),
  windupRise: (c, o, t) => void S.windupRise(c, o, t, 0.5),
  countdownBeep: (c, o, t) => S.countdownBeep(c, o, t),
  fightStinger: (c, o, t) => S.fightStinger(c, o, t),
  roundBell: (c, o, t) => S.roundBell(c, o, t, 3),
  koGong: (c, o, t) => S.koGong(c, o, t),
  fanfare: (c, o, t) => S.fanfare(c, o, t),
  uiClick: (c, o, t) => S.uiClick(c, o, t),
  uiHover: (c, o, t) => S.uiHover(c, o, t),
  // Worst case: everything that can land on one tick at once (counter heavy hit + KO + bell + fanfare) + roaring crowd.
  worstStack: (c, o, t) => {
    S.slapHeavy(c, o, t, 1)
    S.counterSting(c, o, t)
    S.koGong(c, o, t)
    S.roundBell(c, o, t, 3)
    S.fanfare(c, o, t)
    S.fightStinger(c, o, t)
  },
}

export interface RenderStats {
  peak: number
  rms: number
  nan: boolean
  /** Peak before the master chain (headroom check). */
  rawPeak: number
}

function stats(data: Float32Array): { peak: number; rms: number; nan: boolean } {
  let peak = 0
  let sum = 0
  let nan = false
  for (let i = 0; i < data.length; i++) {
    const v = data[i]
    if (!Number.isFinite(v)) nan = true
    const a = Math.abs(v)
    if (a > peak) peak = a
    sum += v * v
  }
  return { peak, rms: Math.sqrt(sum / data.length), nan }
}

async function render(recipe: Recipe, seconds: number, withChain: boolean, crowd = false) {
  const ctx = new OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100)
  let out: AudioNode = ctx.destination
  if (withChain) {
    const chain = buildMasterChain(ctx, ctx.destination)
    chain.input.gain.value = 0.8
    out = chain.sfx
    if (crowd) {
      const c = new Crowd(ctx, chain.ambience)
      c.setLevel(0.11, 0.01)
      c.roar(0.05)
    }
  }
  recipe(ctx, out, 0.02)
  const buf = await ctx.startRendering()
  return stats(buf.getChannelData(0))
}

export function installAudioDebug(): () => void {
  const api = {
    state: () => getAudio()?.ctx.state ?? 'none',
    muted: () => isMuted(),
    async renderAll(): Promise<Record<string, RenderStats>> {
      const out: Record<string, RenderStats> = {}
      for (const [name, r] of Object.entries(RECIPES)) {
        const secs = name === 'worstStack' || name === 'koGong' || name === 'fanfare' ? 3.5 : 1.6
        const chained = await render(r, secs, true, name === 'worstStack')
        const raw = await render(r, secs, false)
        out[name] = { ...chained, rawPeak: raw.peak }
      }
      // Crowd bed alone.
      const bed = await render(() => {}, 3, true, true)
      out.crowdRoar = { ...bed, rawPeak: NaN }
      return out
    },
  }
  const w = window as unknown as { __slapAudioDebug?: typeof api }
  w.__slapAudioDebug = api
  return () => {
    if (w.__slapAudioDebug === api) delete w.__slapAudioDebug
  }
}
