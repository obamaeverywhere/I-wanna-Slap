/** Small painted textures: the jersey number and the mouth atlas. Cached for the life of the page. */
import { CanvasTexture, SRGBColorSpace, type Texture } from 'three'

const cache = new Map<string, Texture>()

function paint(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  let t = cache.get(key)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  cache.set(key, t)
  return t
}

/** White jersey number with an ink outline on a transparent background. */
export const jerseyNumberTexture = (n: number) =>
  paint(`num${n}`, 256, 128, (c) => {
    c.font = '900 108px "Arial Black", Impact, system-ui, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = 12
    c.strokeStyle = 'rgba(20, 12, 30, 0.9)'
    c.strokeText(String(n), 128, 70)
    c.fillStyle = '#ffffff'
    c.fillText(String(n), 128, 70)
  })

/** Stable 1–99 jersey number derived from the fighter's name. */
export function jerseyNumberFor(name: string): number {
  let h = 0
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 9973
  return (h % 99) + 1
}

export const MOUTHS = ['smile', 'frown', 'open'] as const
export type MouthShape = (typeof MOUTHS)[number]

const INK = '#2a0a14'
const INSIDE = '#5e1220'
const TONGUE = '#f0707c'
const TEETH = '#fffaf0'

/** Three mouths stacked top to bottom, each 512 x 340 (smile, gritted frown, open shout). */
export const mouthAtlas = () =>
  paint('mouths', 512, 1020, (c) => {
    c.lineJoin = c.lineCap = 'round'
    c.strokeStyle = INK
    const inked = (outline: Path2D, inside: () => void) => {
      c.save()
      c.clip(outline)
      c.fillStyle = INSIDE
      c.fillRect(0, 0, 512, 340)
      inside()
      c.restore()
      c.lineWidth = 17
      c.stroke(outline)
    }
    const ellipse = (x: number, y: number, rx: number, ry: number, fill: string) => {
      c.fillStyle = fill
      c.beginPath()
      c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
      c.fill()
    }

    // Smile: a wide cheeky grin.
    inked(new Path2D('M82 92 Q256 150 430 92 Q412 262 256 268 Q100 262 82 92 Z'), () => {
      ellipse(256, 276, 104, 62, TONGUE)
      c.fillStyle = TEETH
      c.fill(new Path2D('M70 60 L442 60 L420 152 Q256 206 92 152 Z'))
    })
    c.lineWidth = 15
    c.stroke(new Path2D('M60 104 Q74 92 84 72'))
    c.stroke(new Path2D('M452 104 Q438 92 428 72'))

    // Frown: gritted teeth.
    c.translate(0, 340)
    inked(new Path2D('M98 226 Q84 132 176 108 Q256 92 336 108 Q428 132 414 226 Q408 246 382 236 Q256 196 130 236 Q104 246 98 226 Z'), () => {
      c.fillStyle = TEETH
      c.fillRect(0, 0, 512, 340)
      c.lineWidth = 8
      c.strokeStyle = '#c9a9a4'
      for (const x of [152, 204, 256, 308, 360]) c.stroke(new Path2D(`M${x} 90 L${256 + (x - 256) * 1.1} 250`))
      c.lineWidth = 9
      c.strokeStyle = INK
      c.stroke(new Path2D('M86 190 Q256 130 426 190'))
    })

    // Open: a big shout.
    c.translate(0, 340)
    inked(new Path2D('M256 50 Q372 52 372 150 Q372 292 256 292 Q140 292 140 150 Q140 52 256 50 Z'), () => {
      ellipse(256, 286, 86, 66, TONGUE)
      c.fillStyle = TEETH
      c.fill(new Path2D('M140 30 L372 30 L360 94 Q256 124 152 94 Z'))
    })
  })
