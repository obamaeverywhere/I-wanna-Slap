import { CanvasTexture, SRGBColorSpace } from 'three'
import { BANGLA_FONT } from '../../game/bangla/lines'
import { GAME_NAME, LOGO_LINES, TAGLINE } from '../../game/brand'

/**
 * Procedural canvas textures. Generated at runtime, so the prototype ships
 * no external image assets and has nothing to license.
 */

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  return { c, ctx }
}

export function finish(c: HTMLCanvasElement) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

const DISPLAY_FONT = '900 {size}px "Arial Black", "Helvetica Neue", Impact, system-ui, sans-serif'
const font = (size: number) => DISPLAY_FONT.replace('{size}', String(size))

/** Circular stage mat: radial rings, a starburst and the logo. UVs map the unit square onto the disc. */
export function createStageTexture(size = 2048) {
  const { c, ctx } = makeCanvas(size, size)
  const m = size / 2

  // Base: deep teal mat with a subtle radial falloff.
  const g = ctx.createRadialGradient(m, m, 0, m, m, m)
  g.addColorStop(0, '#1d6f7a')
  g.addColorStop(0.7, '#124a58')
  g.addColorStop(1, '#0b2e3b')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  // Starburst rays.
  ctx.save()
  ctx.translate(m, m)
  for (let i = 0; i < 24; i++) {
    ctx.rotate((Math.PI * 2) / 24)
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)'
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(m, -m * 0.13)
    ctx.lineTo(m, m * 0.13)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  // Rings.
  const ring = (r: number, w: number, color: string) => {
    ctx.beginPath()
    ctx.arc(m, m, r * m, 0, Math.PI * 2)
    ctx.lineWidth = w * m
    ctx.strokeStyle = color
    ctx.stroke()
  }
  ring(0.94, 0.05, '#ff5a3c')
  ring(0.885, 0.012, '#fff3e0')
  ring(0.42, 0.012, 'rgba(255,243,224,0.55)')

  // Centre logo.
  ctx.save()
  ctx.translate(m, m)
  ctx.rotate(-0.08)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.font = font(size * 0.105)
  ctx.lineWidth = size * 0.016
  ctx.strokeStyle = '#0b1a24'
  ctx.strokeText(LOGO_LINES[0], 0, -size * 0.085)
  ctx.fillStyle = '#fff3e0'
  ctx.fillText(LOGO_LINES[0], 0, -size * 0.085)
  ctx.font = font(size * 0.15)
  ctx.lineWidth = size * 0.02
  ctx.strokeText(LOGO_LINES[1], 0, size * 0.04)
  ctx.fillStyle = '#ffd23f'
  ctx.fillText(LOGO_LINES[1], 0, size * 0.04)
  ctx.restore()

  // Starting marks for each fighter.
  for (const x of [-0.42, 0.42]) {
    ctx.fillStyle = 'rgba(255,243,224,0.7)'
    ctx.fillRect(m + x * m - size * 0.004, m - size * 0.06, size * 0.008, size * 0.12)
  }

  // Scuffs for a used, lived-in feel.
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2
    const r = Math.sqrt(Math.random()) * m * 0.9
    ctx.fillStyle = `rgba(0,0,0,${0.02 + Math.random() * 0.05})`
    ctx.beginPath()
    ctx.ellipse(m + Math.cos(a) * r, m + Math.sin(a) * r, 6 + Math.random() * 30, 2 + Math.random() * 6, Math.random() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  return finish(c)
}

/** Big-screen graphic behind the stage. Rendered emissive. Redrawn once the Bangla font is in. */
export function createScreenTexture(w = 2048, h = 640) {
  const { c, ctx } = makeCanvas(w, h)
  const tex = finish(c)
  const draw = () => {
    drawScreen(ctx, w, h)
    tex.needsUpdate = true
  }
  draw()
  void document.fonts?.load(`800 100px ${BANGLA_FONT}`, TAGLINE).then(draw, () => {})
  return tex
}

function drawScreen(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#ff3d6e')
  g.addColorStop(0.5, '#ff7a3d')
  g.addColorStop(1, '#ffd23f')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  // Halftone dots.
  for (let y = 0; y < h; y += 24) {
    for (let x = (y / 24) % 2 ? 12 : 0; x < w; x += 24) {
      const r = 3 + 5 * (x / w)
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.font = font(h * 0.42)
  ctx.lineWidth = h * 0.05
  ctx.strokeStyle = '#1a0b26'
  ctx.strokeText(GAME_NAME, w / 2, h * 0.47)
  ctx.fillStyle = '#fff8ec'
  ctx.fillText(GAME_NAME, w / 2, h * 0.47)
  ctx.font = `800 ${h * 0.15}px ${BANGLA_FONT}`
  ctx.fillStyle = '#1a0b26'
  ctx.fillText(`★  ${TAGLINE}  ★`, w / 2, h * 0.84)

  // Scanlines.
  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)'
    ctx.fillRect(0, y, w, 1)
  }
}

/** Vertical gradient for light shafts: bright at the top, fading to nothing. */
export function createBeamTexture() {
  const { c, ctx } = makeCanvas(4, 256)
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.25)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  return finish(c)
}
