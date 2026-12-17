/** Crowd props drawn at runtime: Bangla signs and the Bangladesh flag. */
import { BANGLA_FONT } from '../../../game/bangla/lines'
import { finish, makeCanvas } from '../textures'

export const SIGNS = [
  { text: 'জোরে মার!', bg: '#ffd23f', ink: '#b3122f' },
  { text: 'ঠাস ঠাস!', bg: '#fff3e0', ink: '#d9243d' },
  { text: 'মামা জিতবো!', bg: '#38e1ff', ink: '#120a1f' },
  { text: 'বাংলাদেশ', bg: '#006a4e', ink: '#ffffff' },
  { text: 'আরেকটা দে!', bg: '#ff8fc8', ink: '#3a0d2e' },
  { text: 'থাপ্পড় চাই!', bg: '#fff3e0', ink: '#24305e' },
] as const

const W = 512
const H = 256

/** One sign per row, first sign at the bottom (texture v runs upward). Redrawn once the Bangla font is in. */
export function createSignTexture() {
  const { c, ctx } = makeCanvas(W, H * SIGNS.length)
  const tex = finish(c)
  const draw = () => {
    SIGNS.forEach((s, i) => {
      const y = H * (SIGNS.length - 1 - i)
      ctx.fillStyle = s.bg
      ctx.fillRect(0, y, W, H)
      ctx.strokeStyle = s.ink
      ctx.lineWidth = 16
      ctx.strokeRect(14, y + 14, W - 28, H - 28)
      ctx.fillStyle = s.ink
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.font = `800 100px ${BANGLA_FONT}`
      const px = Math.min(128, (100 * (W - 90)) / ctx.measureText(s.text).width)
      ctx.font = `800 ${px}px ${BANGLA_FONT}`
      ctx.fillText(s.text, W / 2, y + H / 2 + px * 0.3)
    })
    tex.needsUpdate = true
  }
  draw()
  void document.fonts?.load(`800 100px ${BANGLA_FONT}`, SIGNS[0].text).then(draw, () => {})
  return tex
}

/** Bottle green with the red disc slightly toward the pole. The right edge is the bamboo pole's colour. */
export function createFlagTexture() {
  const { c, ctx } = makeCanvas(272, 160)
  ctx.fillStyle = '#006a4e'
  ctx.fillRect(0, 0, 256, 160)
  ctx.fillStyle = '#f42a41'
  ctx.beginPath()
  ctx.arc(256 * 0.45, 80, 256 * 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#b98b4e'
  ctx.fillRect(256, 0, 16, 160)
  return finish(c)
}
/** Share of the texture width used by the cloth. */
export const FLAG_CLOTH_U = 256 / 272
