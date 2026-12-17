/**
 * Bangla voice lines. There are two male and two female voices, so two fighters never share one. Each voice
 * is one audio file holding every line back to back, plus its start/length table in voice/clips.json. Only
 * the voices of the fighters on stage are downloaded.
 *
 * Only one line plays at a time. A more important line (K.O.) cuts off a lesser one; an equal or lesser
 * one is skipped, so fast slapping never turns into a pile of overlapping voices.
 */
import type { FighterIndex, Voice } from '@slap/shared'
import type { LineId, LineKind, SpokenLine } from '../game/bangla/lines'
import clips from './voice/clips.json'

type VoiceId = `${Voice}${'A' | 'B'}`
/** Whichever recordings exist. A voice without one stays silent. */
const FILES = import.meta.glob<string>('./voice/*.mp3', { eager: true, query: '?url', import: 'default' })
const urlOf = (id: VoiceId): string | undefined => FILES[`./voice/${id}.mp3`]
/** False until recordings are added; the creator hides its Voice setting meanwhile. */
export const HAS_VOICES = Object.keys(FILES).length > 0
const TABLES = clips as unknown as Record<VoiceId, Partial<Record<LineId, [start: number, seconds: number]>>>

const voiceId = (voice: Voice, fighter: FighterIndex): VoiceId => `${voice}${fighter === 0 ? 'A' : 'B'}`

const PRIORITY: Record<LineKind, number> = { whiff: 0, dodged: 1, blocked: 1, quick: 1, heavy: 2, taunt: 2, counter: 2, ko: 3 }
/** Seconds after the event, so the slap (or gong) is heard first. */
const DELAY: Record<LineKind, number> = { whiff: 0.1, dodged: 0.12, blocked: 0.12, quick: 0.12, heavy: 0.2, taunt: 0.05, counter: 0.2, ko: 0.6 }
/** Missing is common, so it only gets a comment some of the time. */
const CHANCE: Partial<Record<LineKind, number>> = { whiff: 0.4 }
const LEVEL = 0.85
const RETRY_SECONDS = 10

export class VoicePlayer {
  private readonly buffers = new Map<VoiceId, AudioBuffer>()
  private readonly loading = new Set<VoiceId>()
  private readonly retryAt = new Map<VoiceId, number>()
  private current: { src: AudioBufferSourceNode; gain: GainNode; priority: number; endsAt: number } | null = null

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    /** The voice type of a fighter right now. */
    private readonly voiceOf: (i: FighterIndex) => Voice,
  ) {}

  /** Downloads the current fighters' voices ahead of time. */
  prepare(): void {
    void this.load(voiceId(this.voiceOf(0), 0))
    void this.load(voiceId(this.voiceOf(1), 1))
  }

  say(line: SpokenLine): void {
    const chance = CHANCE[line.kind]
    if (chance !== undefined && Math.random() > chance) return
    const id = voiceId(this.voiceOf(line.speaker), line.speaker)
    const clip = TABLES[id]?.[line.id]
    if (!clip) return // a line without a recording just shows its pop-up
    const buffer = this.buffers.get(id)
    if (!buffer) {
      void this.load(id)
      return
    }
    const now = this.ctx.currentTime
    const priority = PRIORITY[line.kind]
    if (this.current && this.current.endsAt > now) {
      if (this.current.priority >= priority) return
      this.stop()
    }
    const [start, seconds] = clip
    const at = now + DELAY[line.kind]
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    // A little pitch variety, so repeated lines don't sound copy-pasted.
    const rate = 0.96 + Math.random() * 0.09
    src.playbackRate.value = rate
    const gain = this.ctx.createGain()
    gain.gain.value = LEVEL
    src.connect(gain).connect(this.out)
    src.start(at, start, seconds)
    const playing = { src, gain, priority, endsAt: at + seconds / rate }
    this.current = playing
    src.onended = () => {
      gain.disconnect()
      if (this.current === playing) this.current = null
    }
  }

  stop(): void {
    const c = this.current
    if (!c) return
    this.current = null
    const now = this.ctx.currentTime
    c.gain.gain.setValueAtTime(LEVEL, now)
    c.gain.gain.linearRampToValueAtTime(0, now + 0.04)
    c.src.stop(now + 0.05)
  }

  /** Fetches one voice. If that fails the fighter simply stays voiceless and we try again later. */
  private async load(id: VoiceId): Promise<void> {
    const url = urlOf(id)
    if (!url || this.buffers.has(id) || this.loading.has(id) || performance.now() < (this.retryAt.get(id) ?? 0)) return
    this.loading.add(id)
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`voice ${id}: ${res.status}`)
      this.buffers.set(id, await this.ctx.decodeAudioData(await res.arrayBuffer()))
    } catch {
      this.retryAt.set(id, performance.now() + RETRY_SECONDS * 1000)
    } finally {
      this.loading.delete(id)
    }
  }
}
