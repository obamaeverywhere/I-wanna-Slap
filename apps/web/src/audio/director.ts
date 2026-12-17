/**
 * Sound director: maps SimEvents to synthesised sounds and crowd reactions.
 *
 * Event -> sound
 *  slapStart  quick: windup tick | heavy: rising "charge" tone for the whole windup (cut if interrupted)
 *  hit        quick/heavy slap (random pitch per hit), + counter sting, crowd swell
 *  blocked    block thud            dodged  whoosh            whiff  swish
 *  countdown  3/2/1 beeps, 0 = "SLAP!" stinger
 *  ko         gong + crowd roar     roundEnd  bell (delayed after a KO so the gong lands first)
 *  matchEnd   fanfare + roar        taunt     small crowd reaction
 *  Hits, blocks, dodges, misses, taunts and K.O.s also get a Bangla voice line (voice.ts).
 */
import { SLAP, TICK_SECONDS, type FighterIndex, type SimEvent, type Voice } from '@slap/shared'
import type { MasterChain } from './engine'
import { Crowd } from './crowd'
import { lineFor } from '../game/bangla/lines'
import { VoicePlayer } from './voice'
import * as S from './synth'

const rand = (a: number, b: number) => a + Math.random() * (b - a)

export class SoundDirector {
  readonly crowd: Crowd
  private readonly ctx: AudioContext
  private readonly sfx: AudioNode
  private readonly windups: [S.Voice | null, S.Voice | null] = [null, null]
  readonly voice: VoicePlayer
  private lastKoAt = -10

  constructor(ctx: AudioContext, chain: MasterChain, voiceOf: (i: FighterIndex) => Voice) {
    this.ctx = ctx
    this.sfx = chain.sfx
    this.crowd = new Crowd(ctx, chain.ambience)
    this.voice = new VoicePlayer(ctx, chain.sfx, voiceOf)
  }

  onEvent(e: SimEvent): void {
    // While suspended (hidden tab, not yet unlocked) don't queue sounds that would all fire on resume.
    if (this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    const t = now + 0.004
    const out = this.sfx
    switch (e.type) {
      case 'slapStart':
        this.cutWindup(e.fighter, now)
        if (e.power === 'heavy') this.windups[e.fighter] = S.windupRise(this.ctx, out, t, SLAP.heavy.windup * TICK_SECONDS)
        else S.windupTick(this.ctx, out, t)
        break
      case 'hit': {
        this.cutWindup(e.defender, now)
        this.cutWindup(e.attacker, now)
        const pitch = rand(0.88, 1.14)
        if (e.power === 'heavy') S.slapHeavy(this.ctx, out, t, pitch)
        else S.slapQuick(this.ctx, out, t, pitch)
        if (e.counter) S.counterSting(this.ctx, out, t + 0.03)
        this.crowd.swell(Math.min(1, (e.power === 'heavy' ? 0.7 : 0.35) + (e.counter ? 0.3 : 0)), t + 0.05)
        break
      }
      case 'blocked':
        this.cutWindup(e.attacker, now)
        S.blockThud(this.ctx, out, t, rand(0.92, 1.08))
        this.crowd.swell(0.12, t + 0.05)
        break
      case 'dodged':
        S.dodgeWhoosh(this.ctx, out, t)
        this.crowd.swell(0.25, t + 0.1)
        break
      case 'jump':
      case 'whiff':
        S.whiffSwish(this.ctx, out, t)
        break
      case 'taunt':
        this.crowd.swell(0.2, t)
        break
      case 'countdown':
        if (e.value > 0) S.countdownBeep(this.ctx, out, t)
        else {
          S.fightStinger(this.ctx, out, t)
          this.crowd.swell(0.6, t + 0.05)
        }
        break
      case 'roundStart':
        this.cutWindup(0, now)
        this.cutWindup(1, now)
        break
      case 'ko':
        this.lastKoAt = now
        this.cutWindup(0, now)
        this.cutWindup(1, now)
        S.koGong(this.ctx, out, t + 0.04)
        this.crowd.roar(t + 0.1)
        break
      case 'roundEnd':
        // After a KO the gong owns the moment; ring the bell once it has spoken.
        if (now - this.lastKoAt < 0.6) S.roundBell(this.ctx, out, t + 1.1, 2)
        else {
          S.roundBell(this.ctx, out, t, 3)
          this.crowd.swell(0.6, t + 0.1)
        }
        break
      case 'matchEnd':
        S.fanfare(this.ctx, out, t + 0.1)
        this.crowd.roar(t + 0.2)
        break
    }
    const line = lineFor(e)
    if (line) this.voice.say(line)
  }

  uiClick(): void {
    if (this.ctx.state === 'running') S.uiClick(this.ctx, this.sfx, this.ctx.currentTime + 0.002)
  }

  uiHover(): void {
    if (this.ctx.state === 'running') S.uiHover(this.ctx, this.sfx, this.ctx.currentTime + 0.002)
  }

  dispose(): void {
    this.cutWindup(0, this.ctx.currentTime)
    this.cutWindup(1, this.ctx.currentTime)
    this.voice.stop()
    this.crowd.dispose()
  }

  private cutWindup(i: FighterIndex, at: number): void {
    this.windups[i]?.stop(at)
    this.windups[i] = null
  }
}
