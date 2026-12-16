/**
 * Comic pop-up words ("SLAP!", "WHAP!", "K.O.!"...). Every word is lettered once into a single
 * CanvasTexture atlas (original lettering: system sans fonts, hand-built burst shapes, ink stroke,
 * drop shadow, per-letter jitter). A small pool of Sprites shares that atlas via texture clones
 * (same Source => one GPU upload) and animates pop-in / wobble / rise / fade.
 */
import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Camera, type Texture } from 'three'

export interface WordStyle {
  text: string
  /** Letter fill. */
  fill: string
  /** Burst background colour (null = no burst). */
  burst: string | null
  /** Second (rim) colour for the letters' inner stroke. */
  rim: string
}

/** The word list. Index into it with WORD.* */
export const WORDS = {
  // Impact onomatopoeia only: the HUD already shows the labels (COUNTER!, BLOCKED, DODGED!, K.O.).
  SLAP: { text: 'SLAP!', fill: '#ffd23f', burst: '#ff5a3c', rim: '#fff3e0' },
  WHAP: { text: 'WHAP!', fill: '#fff3e0', burst: '#ff3d9a', rim: '#ffd23f' },
  POP: { text: 'POP!', fill: '#ffd23f', burst: '#ff3d9a', rim: '#fff3e0' },
  THWACK: { text: 'THWACK!', fill: '#fff3e0', burst: '#ff5a3c', rim: '#ffd23f' },
  KAPOW: { text: 'KA-POW!', fill: '#ffd23f', burst: '#d9243d', rim: '#fff3e0' },
  CRACK: { text: 'KRAKK!', fill: '#38e1ff', burst: '#ff3d9a', rim: '#fff3e0' },
  WHIFF: { text: 'whiff', fill: '#fff3e0', burst: null, rim: '#b9a7d6' },
} as const satisfies Record<string, WordStyle>
export type WordId = keyof typeof WORDS

const WORD_IDS = Object.keys(WORDS) as WordId[]
const CELL_W = 512
const CELL_H = 256
const COLS = 2
const ROWS = Math.ceil(WORD_IDS.length / COLS)
const FONT = "900 {px}px 'Arial Black', 'Helvetica Neue', Impact, system-ui, sans-serif"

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

function drawWord(g: CanvasRenderingContext2D, style: WordStyle, ox: number, oy: number, seed: number) {
  const cx = ox + CELL_W / 2
  const cy = oy + CELL_H / 2
  if (style.burst) drawBurst(g, cx, cy, CELL_W * 0.47, CELL_H * 0.46, style.burst, seed)

  // Fit the text: measure at a reference size, then scale.
  const maxW = CELL_W * (style.burst ? 0.74 : 0.9)
  let px = 120
  g.font = FONT.replace('{px}', String(px))
  const w = g.measureText(style.text).width
  px = Math.min(px, Math.floor((px * maxW) / w))
  g.font = FONT.replace('{px}', String(px))
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.lineJoin = 'round'

  // Lay out letters with a slight per-letter bounce and tilt for a hand-lettered feel.
  const letters = [...style.text]
  const widths = letters.map((ch) => g.measureText(ch).width * 0.97)
  const total = widths.reduce((a, b) => a + b, 0)
  let x = cx - total / 2
  const baseTilt = -0.08
  const passes: ((ch: string) => void)[] = [
    // 1) hard drop shadow
    (ch) => {
      g.fillStyle = '#120a1f'
      g.fillText(ch, 5, 9)
    },
    // 2) thick ink outline
    (ch) => {
      g.lineWidth = px * 0.22
      g.strokeStyle = '#120a1f'
      g.strokeText(ch, 0, 0)
    },
    // 3) fill + bright rim
    (ch) => {
      g.fillStyle = style.fill
      g.fillText(ch, 0, 0)
      g.lineWidth = px * 0.035
      g.strokeStyle = style.rim
      g.strokeText(ch, 0, 0)
    },
  ]
  const positions = letters.map((_, i) => {
    const px0 = x
    x += widths[i]
    return px0
  })
  for (const pass of passes) {
    letters.forEach((ch, i) => {
      g.save()
      const bob = (rand(seed * 7 + i) - 0.5) * px * 0.16
      g.translate(positions[i], cy + bob)
      g.rotate(baseTilt + (rand(seed * 3 + i) - 0.5) * 0.18)
      pass(ch)
      g.restore()
    })
  }
}

/** Builds the lettered atlas texture. */
function createWordAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = CELL_W * COLS
  canvas.height = CELL_H * ROWS
  const g = canvas.getContext('2d')!
  WORD_IDS.forEach((id, i) => drawWord(g, WORDS[id], (i % COLS) * CELL_W, Math.floor(i / COLS) * CELL_H, i + 1))
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

interface ActiveWord {
  sprite: Sprite
  mat: SpriteMaterial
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

/** Pool of word sprites sharing one atlas. */
export class WordPool {
  readonly sprites: Sprite[] = []
  private readonly atlas: CanvasTexture
  private readonly maps = new Map<WordId, Texture>()
  private readonly slots: ActiveWord[] = []
  private next = 0
  /** Distance compensation for the current frame (keeps words a steady on-screen size in close-ups). */
  private distScale = 1

  constructor(size = 5) {
    this.atlas = createWordAtlas()
    WORD_IDS.forEach((id, i) => {
      const t = this.atlas.clone()
      t.repeat.set(1 / COLS, 1 / ROWS)
      // UV origin is bottom-left; atlas row 0 is at the top.
      t.offset.set((i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / ROWS)
      t.needsUpdate = true
      this.maps.set(id, t)
    })
    for (let i = 0; i < size; i++) {
      const mat = new SpriteMaterial({ map: this.maps.get('SLAP')!, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })
      const sprite = new Sprite(mat)
      sprite.visible = false
      sprite.renderOrder = 40
      sprite.frustumCulled = false
      this.sprites.push(sprite)
      this.slots.push({ sprite, mat, age: 0, life: 0, scale: 1, baseX: 0, baseY: 0, baseZ: 0, tilt: 0, rise: 0 })
    }
  }

  /** Shows a word at a world position. `scale` is the world width in units. */
  show(id: WordId, x: number, y: number, z: number, scale: number, life = 0.85): void {
    const slot = this.slots[this.next]
    this.next = (this.next + 1) % this.slots.length
    slot.mat.map = this.maps.get(id)!
    slot.mat.opacity = 1
    slot.age = 0
    slot.life = life
    slot.scale = scale
    slot.baseX = x
    slot.baseY = y
    slot.baseZ = z
    slot.tilt = (Math.random() - 0.5) * 0.35
    slot.rise = 0.25 + Math.random() * 0.15
    slot.sprite.visible = true
    this.pose(slot)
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
    for (const s of this.slots) s.mat.dispose()
    for (const t of this.maps.values()) t.dispose()
    this.atlas.dispose()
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
