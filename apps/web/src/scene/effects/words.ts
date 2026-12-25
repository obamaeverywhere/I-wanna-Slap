/**
 * Comic pop-up lines ("ঠাস!", "বাপরে বাপ!"...). Each pooled sprite owns a small canvas that is lettered
 * when its line appears (bundled Bangla font, hand-built burst shapes, ink stroke, drop shadow, per-word
 * jitter) and then animates pop-in / wobble / rise / fade.
 *
 * Bangla is drawn a whole word at a time: splitting it into letters would break conjuncts and vowel signs.
 */
import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Camera } from 'three'
import { BANGLA_FONT } from '../../game/bangla/lines'

export interface WordStyle {
  /** Letter fill. */
  fill: string
  /** Burst background colour (null = no burst). */
  burst: string | null
  /** Second (rim) colour for the letters' inner stroke. */
  rim: string
}

export const WORD_STYLES = {
  quick: { fill: '#ffd23f', burst: '#ff3d9a', rim: '#fff3e0' },
  heavy: { fill: '#fff3e0', burst: '#d9243d', rim: '#ffd23f' },
  counter: { fill: '#38e1ff', burst: '#ff3d9a', rim: '#fff3e0' },
  taunt: { fill: '#fff3e0', burst: '#7a3df0', rim: '#ffd23f' },
  whiff: { fill: '#fff3e0', burst: null, rim: '#b9a7d6' },
} as const satisfies Record<string, WordStyle>

const CELL_W = 512
const CELL_H = 256
const font = (px: number) => `800 ${px}px ${BANGLA_FONT}`

// Start fetching the lettering font now, so it is ready before the first slap.
if (typeof document !== 'undefined') void document.fonts?.load(font(100), 'ঠাস!').catch(() => {})

/** Deterministic pseudo-random so the atlas looks the same every load. */
function rand(seed: number): number {
  const s = Math.sin(seed * 91.7 + 13.3) * 43758.5453
  return s - Math.floor(s)
}

function drawBurst(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string, seed: number) {
  const spikes = 14
  g.beginPath()
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2
    const r = i % 2 === 0 ? 1 : 0.68 + rand(seed + i) * 0.12
    const x = cx + Math.cos(a) * rx * r
    const y = cy + Math.sin(a) * ry * r
    if (i === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  }
  g.closePath()
  g.fillStyle = '#120a1f'
  g.save()
  g.translate(6, 8)
  g.fill()
  g.restore()
  g.fillStyle = color
  g.fill()
  g.lineWidth = 7
  g.strokeStyle = '#120a1f'
  g.stroke()
}

/** Splits long lines (at the comma, or before the last word) into two big rows instead of one tiny one. */
function rowsOf(text: string): string[][] {
  const words = text.split(' ')
  if (!text.includes(', ') && words.length > 2 && text.length > 12) return [words.slice(0, -1), words.slice(-1)]
  const rows = text.split(', ')
  return rows.map((row, i) => (i < rows.length - 1 ? `${row},` : row).split(' '))
}

function drawLine(g: CanvasRenderingContext2D, text: string, style: WordStyle, seed: number) {
  g.clearRect(0, 0, CELL_W, CELL_H)
  const cx = CELL_W / 2
  const cy = CELL_H / 2
  if (style.burst) drawBurst(g, cx, cy, CELL_W * 0.47, CELL_H * 0.46, style.burst, seed)

  const rows = rowsOf(text)
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  g.lineJoin = 'round'

  // Fit the widest row: measure at a reference size, then scale.
  const maxW = CELL_W * (style.burst ? (rows.length > 1 ? 0.62 : 0.7) : 0.9)
  const ref = 100
  g.font = font(ref)
  const widest = Math.max(...rows.map((r) => g.measureText(r.join(' ')).width))
  const px = Math.min(rows.length > 1 ? 74 : 112, Math.floor((ref * maxW) / widest))
  g.font = font(px)
  const space = g.measureText(' ').width
  const rowH = px * 1.06

  const words: { text: string; x: number; y: number; w: number }[] = []
  rows.forEach((row, r) => {
    const widths = row.map((w) => g.measureText(w).width)
    let x = cx - (widths.reduce((a, b) => a + b, 0) + space * (row.length - 1)) / 2
    // Centre on the letter bodies: Bangla hangs from a headline at about 0.6 em above the baseline.
    const y = cy + px * 0.3 + (r - (rows.length - 1) / 2) * rowH
    row.forEach((w, i) => {
      words.push({ text: w, x, y, w: widths[i]! })
      x += widths[i]! + space
    })
  })

  const passes: ((w: string) => void)[] = [
    // 1) hard drop shadow
    (w) => {
      g.fillStyle = '#120a1f'
      g.fillText(w, 5, 8)
    },
    // 2) thick ink outline
    (w) => {
      g.lineWidth = px * 0.2
      g.strokeStyle = '#120a1f'
      g.strokeText(w, 0, 0)
    },
    // 3) fill + bright rim
    (w) => {
      g.fillStyle = style.fill
      g.fillText(w, 0, 0)
      g.lineWidth = px * 0.025
      g.strokeStyle = style.rim
      g.strokeText(w, 0, 0)
    },
  ]
  for (const pass of passes) {
    words.forEach((w, i) => {
      g.save()
      // A slight bounce and tilt per word, around its centre, for a hand-lettered feel.
      g.translate(w.x + w.w / 2, w.y + (rand(seed * 7 + i) - 0.5) * px * 0.1)
      g.rotate(-0.05 + (rand(seed * 3 + i) - 0.5) * 0.08)
      g.translate(-w.w / 2, 0)
      pass(w.text)
      g.restore()
    })
  }
}

interface ActiveWord {
  sprite: Sprite
  mat: SpriteMaterial
  ctx: CanvasRenderingContext2D
  tex: CanvasTexture
  age: number
  life: number
  scale: number
  baseX: number
  baseY: number
  baseZ: number
  tilt: number
  rise: number
}

const POP = 0.16
/** Camera distance at which `scale` is the literal world width (the default match framing). */
const REF_DIST = 6
const tmp = new Vector3()

/** Pool of pop-up sprites. */
export class WordPool {
  readonly sprites: Sprite[] = []
  private readonly slots: ActiveWord[] = []
  private next = 0
  /** Distance compensation for the current frame (keeps words a steady on-screen size in close-ups). */
  private distScale = 1

  constructor(size = 5) {
    for (let i = 0; i < size; i++) {
      const canvas = document.createElement('canvas')
      canvas.width = CELL_W
      canvas.height = CELL_H
      const tex = new CanvasTexture(canvas)
      tex.colorSpace = SRGBColorSpace
      const mat = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })
      const sprite = new Sprite(mat)
      sprite.visible = false
      sprite.renderOrder = 40
      sprite.frustumCulled = false
      this.sprites.push(sprite)
      this.slots.push({ sprite, mat, ctx: canvas.getContext('2d')!, tex, age: 0, life: 0, scale: 1, baseX: 0, baseY: 0, baseZ: 0, tilt: 0, rise: 0 })
    }
  }

  /** Shows a line at a world position. `scale` is the world width in units. */
  show(text: string, style: WordStyle, x: number, y: number, z: number, scale: number, life = 0.85): void {
    const slot = this.slots[this.next]!
    this.next = (this.next + 1) % this.slots.length
    drawLine(slot.ctx, text, style, 1 + Math.floor(Math.random() * 50))
    slot.tex.needsUpdate = true
    slot.mat.opacity = 1
    slot.age = 0
    slot.life = life
    slot.scale = scale
    slot.baseX = x
    slot.baseY = y
    slot.baseZ = z
    slot.tilt = (Math.random() - 0.5) * 0.25
    slot.rise = 0.25 + Math.random() * 0.15
    slot.sprite.visible = true
    this.pose(slot)
  }

  /** One invisible draw of every slot, so its picture and shader are on the GPU before the first line. */
  warm(): void {
    for (const s of this.slots) {
      if (s.sprite.visible) continue
      s.age = 0
      s.life = 0.05
      s.scale = 0.0001 // far smaller than a pixel
      s.baseX = s.baseZ = 0
      s.baseY = 1
      s.sprite.visible = true
    }
  }

  update(dt: number, camera: Camera): void {
    camera.getWorldPosition(tmp)
    for (const s of this.slots) {
      if (!s.sprite.visible) continue
      s.age += dt
      if (s.age >= s.life) {
        s.sprite.visible = false
        continue
      }
      this.distScale = Math.min(1, tmp.distanceTo(s.sprite.position) / REF_DIST)
      this.pose(s)
    }
  }

  clear(): void {
    for (const s of this.slots) s.sprite.visible = false
  }

  dispose(): void {
    for (const s of this.slots) {
      s.mat.dispose()
      s.tex.dispose()
    }
  }

  private pose(s: ActiveWord): void {
    const t = s.age
    // Elastic pop: overshoot to 1.3, settle to 1.
    let k: number
    if (t < POP) {
      const u = t / POP
      k = 1.3 * (1 - (1 - u) * (1 - u) * (1 - u))
    } else {
      const u = Math.min(1, (t - POP) / 0.18)
      k = 1.3 - 0.3 * u + Math.sin(u * Math.PI) * 0.05
    }
    const tail = Math.max(0, (t - s.life * 0.6) / (s.life * 0.4))
    s.mat.opacity = 1 - tail * tail
    s.mat.rotation = s.tilt + Math.sin(t * 18) * 0.03 * Math.max(0, 1 - t * 3)
    const w = s.scale * k * (1 - tail * 0.15) * this.distScale
    s.sprite.scale.set(w, w * (CELL_H / CELL_W), 1)
    s.sprite.position.set(s.baseX, s.baseY + s.rise * (t / s.life), s.baseZ)
  }
}
