/**
 * Procedural sprite atlas for the particle system: 4 x 2 cells drawn once on a canvas.
 * Shapes are drawn white/grey so per-particle colour tints them (a grey outline tints to a darker
 * shade of the same colour, which gives the cartoon "inked" look for free).
 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'

/** Atlas cell index for each particle shape. */
export const Shape = {
  STAR: 0,
  SPARK: 1,
  DROP: 2,
  RING: 3,
  PUFF: 4,
  CONFETTI: 5,
  GLOW: 6,
  SHIELD: 7,
} as const
export type ShapeId = (typeof Shape)[keyof typeof Shape]

export const ATLAS_COLS = 4
export const ATLAS_ROWS = 2
const CELL = 128

function starPath(g: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, points: number, rot = -Math.PI / 2) {
  g.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = rot + (i * Math.PI) / points
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    if (i === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  }
  g.closePath()
}

export function createParticleAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = CELL * ATLAS_COLS
  canvas.height = CELL * ATLAS_ROWS
  const g = canvas.getContext('2d')!
  g.lineJoin = 'round'

  const cell = (index: number, draw: (cx: number, cy: number, r: number) => void) => {
    const cx = (index % ATLAS_COLS) * CELL + CELL / 2
    const cy = Math.floor(index / ATLAS_COLS) * CELL + CELL / 2
    g.save()
    draw(cx, cy, CELL / 2)
    g.restore()
  }

  // STAR: chunky 5-point cartoon star with an inked rim and a glossy highlight.
  cell(Shape.STAR, (cx, cy, r) => {
    starPath(g, cx, cy, r * 0.86, r * 0.4, 5)
    g.fillStyle = '#ffffff'
    g.fill()
    g.lineWidth = r * 0.12
    g.strokeStyle = '#7a7a7a'
    g.stroke()
    starPath(g, cx - r * 0.08, cy - r * 0.1, r * 0.34, r * 0.16, 5)
    g.fillStyle = 'rgba(255,255,255,0.9)'
    g.fill()
  })

  // SPARK: horizontal tapered streak (stretched along velocity by the shader).
  cell(Shape.SPARK, (cx, cy, r) => {
    const grad = g.createLinearGradient(cx - r, cy, cx + r, cy)
    grad.addColorStop(0, 'rgba(255,255,255,0)')
    grad.addColorStop(0.65, 'rgba(255,255,255,1)')
    grad.addColorStop(1, 'rgba(255,255,255,0.9)')
    g.fillStyle = grad
    g.beginPath()
    g.moveTo(cx - r * 0.95, cy)
    g.quadraticCurveTo(cx, cy - r * 0.22, cx + r * 0.9, cy)
    g.quadraticCurveTo(cx, cy + r * 0.22, cx - r * 0.95, cy)
    g.fill()
  })

  // DROP: sweat/spit droplet: round body, rim, highlight.
  cell(Shape.DROP, (cx, cy, r) => {
    g.beginPath()
    g.arc(cx, cy, r * 0.7, 0, Math.PI * 2)
    g.fillStyle = '#ffffff'
    g.fill()
    g.lineWidth = r * 0.12
    g.strokeStyle = '#8c8c8c'
    g.stroke()
    g.beginPath()
    g.ellipse(cx - r * 0.22, cy - r * 0.25, r * 0.2, r * 0.13, -0.6, 0, Math.PI * 2)
    g.fillStyle = 'rgba(255,255,255,1)'
    g.fill()
  })

  // RING: crisp outline ring with a soft inner fade (impact shock ring).
  cell(Shape.RING, (cx, cy, r) => {
    g.beginPath()
    g.arc(cx, cy, r * 0.84, 0, Math.PI * 2)
    g.lineWidth = r * 0.14
    g.strokeStyle = '#ffffff'
    g.stroke()
    const grad = g.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 0.78)
    grad.addColorStop(0, 'rgba(255,255,255,0)')
    grad.addColorStop(1, 'rgba(255,255,255,0.35)')
    g.fillStyle = grad
    g.beginPath()
    g.arc(cx, cy, r * 0.78, 0, Math.PI * 2)
    g.fill()
  })

  // PUFF: soft cartoon cloud blob (dust).
  cell(Shape.PUFF, (cx, cy, r) => {
    const blobs: [number, number, number][] = [
      [0, 0.08, 0.5],
      [-0.32, 0.18, 0.36],
      [0.34, 0.16, 0.38],
      [-0.12, -0.22, 0.38],
      [0.2, -0.18, 0.32],
    ]
    g.fillStyle = '#ffffff'
    for (const [x, y, s] of blobs) {
      g.beginPath()
      g.arc(cx + x * r, cy + y * r, s * r, 0, Math.PI * 2)
      g.fill()
    }
    // Shade the underside a little.
    g.globalCompositeOperation = 'source-atop'
    const grad = g.createLinearGradient(cx, cy - r, cx, cy + r)
    grad.addColorStop(0.4, 'rgba(255,255,255,0)')
    grad.addColorStop(1, 'rgba(150,150,150,1)')
    g.fillStyle = grad
    g.fillRect(cx - r, cy - r, r * 2, r * 2)
    g.globalCompositeOperation = 'source-over'
  })

  // CONFETTI: a rounded paper rectangle.
  cell(Shape.CONFETTI, (cx, cy, r) => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.roundRect(cx - r * 0.7, cy - r * 0.42, r * 1.4, r * 0.84, r * 0.12)
    g.fill()
    g.fillStyle = 'rgba(0,0,0,0.12)'
    g.fillRect(cx - r * 0.7, cy + r * 0.1, r * 1.4, r * 0.3)
  })

  // GLOW: radial soft light (flashes, used additively).
  cell(Shape.GLOW, (cx, cy, r) => {
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.25, 'rgba(255,255,255,0.7)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(cx - r, cy - r, r * 2, r * 2)
  })

  // SHIELD: hexagonal guard bubble with a bright rim and faint fill.
  cell(Shape.SHIELD, (cx, cy, r) => {
    const hex = (rad: number) => {
      g.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3
        const x = cx + Math.cos(a) * rad
        const y = cy + Math.sin(a) * rad
        if (i === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.closePath()
    }
    hex(r * 0.86)
    g.fillStyle = 'rgba(255,255,255,0.22)'
    g.fill()
    g.lineWidth = r * 0.1
    g.strokeStyle = '#ffffff'
    g.stroke()
    hex(r * 0.55)
    g.lineWidth = r * 0.05
    g.strokeStyle = 'rgba(255,255,255,0.6)'
    g.stroke()
  })

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.generateMipmaps = true
  return tex
}
