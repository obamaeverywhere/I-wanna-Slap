/**
 * Canvas textures for the rooftop, tea stall and wedding arenas. Drawn at runtime like the stadium's,
 * so there are no image files to download or license.
 */
import { RepeatWrapping, type CanvasTexture } from 'three'
import { BANGLA_FONT } from '../../game/bangla/lines'
import { finish, makeCanvas } from './textures'

/** Seeded random, so a scene looks the same every time it is built. */
export function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function repeat(t: CanvasTexture, x: number, y: number) {
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(x, y)
  return t
}

/** Vertical sky gradient for the inside of a dome (v = 0 at the bottom). */
export function createSkyTexture(stops: [number, string][], sun?: { u: number; v: number; r: number; color: string }) {
  const { c, ctx } = makeCanvas(1024, 512)
  const g = ctx.createLinearGradient(0, 512, 0, 0)
  for (const [at, col] of stops) g.addColorStop(at, col)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 1024, 512)
  if (sun) {
    const x = sun.u * 1024
    const y = 512 - sun.v * 512
    const glow = ctx.createRadialGradient(x, y, 0, x, y, sun.r * 6)
    glow.addColorStop(0, sun.color)
    glow.addColorStop(0.18, sun.color + 'aa')
    glow.addColorStop(1, sun.color + '00')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 1024, 512)
    ctx.fillStyle = '#fff6d8'
    ctx.beginPath()
    ctx.arc(x, y, sun.r, 0, Math.PI * 2)
    ctx.fill()
  }
  // A few soft cloud streaks.
  const rnd = seeded(7)
  ctx.globalAlpha = 0.18
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = rnd() < 0.5 ? '#ffd6c0' : '#c9a0d8'
    ctx.beginPath()
    ctx.ellipse(rnd() * 1024, 150 + rnd() * 260, 60 + rnd() * 140, 6 + rnd() * 10, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  return finish(c)
}

/** Weathered roof concrete: grey speckle, damp stains and a few cracks. */
export function createConcreteTexture(tint = '#8c8580') {
  const { c, ctx } = makeCanvas(1024, 1024)
  ctx.fillStyle = tint
  ctx.fillRect(0, 0, 1024, 1024)
  const rnd = seeded(11)
  for (let i = 0; i < 9000; i++) {
    const v = rnd()
    ctx.fillStyle = v < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)'
    ctx.fillRect(rnd() * 1024, rnd() * 1024, 2 + rnd() * 3, 2 + rnd() * 3)
  }
  for (let i = 0; i < 18; i++) {
    const x = rnd() * 1024
    const y = rnd() * 1024
    const g = ctx.createRadialGradient(x, y, 0, x, y, 40 + rnd() * 120)
    g.addColorStop(0, 'rgba(40,35,30,0.22)')
    g.addColorStop(1, 'rgba(40,35,30,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 1024, 1024)
  }
  ctx.strokeStyle = 'rgba(30,25,22,0.35)'
  ctx.lineWidth = 2
  for (let i = 0; i < 7; i++) {
    let x = rnd() * 1024
    let y = rnd() * 1024
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let k = 0; k < 6; k++) ctx.lineTo((x += (rnd() - 0.5) * 90), (y += (rnd() - 0.5) * 90))
    ctx.stroke()
  }
  // Tile joints.
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'
  ctx.lineWidth = 3
  for (let k = 0; k <= 4; k++) {
    ctx.beginPath()
    ctx.moveTo(k * 256, 0)
    ctx.lineTo(k * 256, 1024)
    ctx.moveTo(0, k * 256)
    ctx.lineTo(1024, k * 256)
    ctx.stroke()
  }
  return repeat(finish(c), 6, 6)
}

/**
 * A round woven floor mat (pati): rings of red, green and natural cane strips with a diamond
 * border, mapped onto the fighting disc.
 */
export function createPatiTexture(size = 1024) {
  const { c, ctx } = makeCanvas(size, size)
  const m = size / 2
  const rings = ['#c9a96a', '#b3262e', '#c9a96a', '#1d6b45', '#d8bb7c', '#b3262e', '#c9a96a', '#e0c68c']
  rings.forEach((col, i) => {
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(m, m, m * (1 - i / rings.length), 0, Math.PI * 2)
    ctx.fill()
  })
  // Weave: fine cross-hatching over everything.
  ctx.globalAlpha = 0.16
  ctx.strokeStyle = '#3a2410'
  ctx.lineWidth = 2
  for (let k = -size; k < size * 2; k += 10) {
    ctx.beginPath()
    ctx.moveTo(k, 0)
    ctx.lineTo(k + size, size)
    ctx.moveTo(k, size)
    ctx.lineTo(k + size, 0)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  // Diamond band near the rim and the centre star.
  const band = m * 0.8
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2
    ctx.save()
    ctx.translate(m + Math.cos(a) * band, m + Math.sin(a) * band)
    ctx.rotate(a)
    ctx.fillStyle = i % 2 ? '#1d6b45' : '#b3262e'
    ctx.beginPath()
    ctx.moveTo(0, -18)
    ctx.lineTo(14, 0)
    ctx.lineTo(0, 18)
    ctx.lineTo(-14, 0)
    ctx.fill()
    ctx.restore()
  }
  ctx.fillStyle = '#b3262e'
  ctx.beginPath()
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? m * 0.08 : m * 0.2
    const a = (i / 16) * Math.PI * 2
    ctx.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r)
  }
  ctx.fill()
  return finish(c)
}

/** Building facade: rows of windows, some lit warm, some blue TV-glow, most dark. */
export function createWindowsTexture(seed: number, wall = '#2a2335') {
  const { c, ctx } = makeCanvas(256, 512)
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, 256, 512)
  const rnd = seeded(seed)
  for (let y = 18; y < 500; y += 42) {
    for (let x = 14; x < 240; x += 46) {
      const v = rnd()
      ctx.fillStyle = v < 0.28 ? '#ffcf7a' : v < 0.36 ? '#9fc8ff' : v < 0.42 ? '#ffe9b8' : '#14101c'
      ctx.fillRect(x, y, 30, 24)
      if (v < 0.42 && rnd() < 0.5) {
        // Grille over lit windows.
        ctx.fillStyle = 'rgba(20,14,24,0.55)'
        for (let k = 1; k < 4; k++) ctx.fillRect(x + k * 7.5, y, 2, 24)
      }
    }
  }
  return finish(c)
}

/** Night road: asphalt speckle, a faded centre line and a chalk ring for the fight. */
export function createRoadTexture() {
  const { c, ctx } = makeCanvas(1024, 1024)
  ctx.fillStyle = '#4a484e'
  ctx.fillRect(0, 0, 1024, 1024)
  const rnd = seeded(23)
  for (let i = 0; i < 14000; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)'
    ctx.fillRect(rnd() * 1024, rnd() * 1024, 2, 2)
  }
  for (let i = 0; i < 10; i++) {
    const x = rnd() * 1024
    const y = rnd() * 1024
    const g = ctx.createRadialGradient(x, y, 0, x, y, 30 + rnd() * 90)
    g.addColorStop(0, 'rgba(10,10,14,0.4)')
    g.addColorStop(1, 'rgba(10,10,14,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 1024, 1024)
  }
  // Cracks and tar patches.
  for (let i = 0; i < 9; i++) {
    let x = rnd() * 1024
    let y = rnd() * 1024
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'
    ctx.lineWidth = 1.5 + rnd() * 2
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let k = 0; k < 10; k++) ctx.lineTo((x += (rnd() - 0.4) * 50), (y += (rnd() - 0.5) * 50))
    ctx.stroke()
  }
  return repeat(finish(c), 5, 5)
}

/** Painted rickshaw back panel: bright border, flowers, a pair of birds. Original pattern. */
export function createRickshawArtTexture() {
  const { c, ctx } = makeCanvas(512, 256)
  ctx.fillStyle = '#1b3f9e'
  ctx.fillRect(0, 0, 512, 256)
  const stripes = ['#ffd23f', '#e3262e', '#18a058', '#ff8fc8']
  stripes.forEach((col, i) => {
    ctx.strokeStyle = col
    ctx.lineWidth = 8
    ctx.strokeRect(6 + i * 9, 6 + i * 9, 500 - i * 18, 244 - i * 18)
  })
  const flower = (x: number, y: number, r: number, col: string) => {
    ctx.fillStyle = col
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      ctx.beginPath()
      ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.8, r * 0.45, a, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#ffd23f'
    ctx.beginPath()
    ctx.arc(x, y, r * 0.55, 0, Math.PI * 2)
    ctx.fill()
  }
  flower(110, 128, 26, '#e3262e')
  flower(402, 128, 26, '#ff8fc8')
  flower(256, 70, 16, '#ffffff')
  flower(256, 186, 16, '#ffffff')
  // Two birds facing each other.
  const bird = (x: number, dir: number) => {
    ctx.fillStyle = '#18a058'
    ctx.beginPath()
    ctx.ellipse(x, 130, 34, 18, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + dir * 30, 112, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffd23f'
    ctx.beginPath()
    ctx.moveTo(x + dir * 40, 110)
    ctx.lineTo(x + dir * 54, 116)
    ctx.lineTo(x + dir * 40, 120)
    ctx.fill()
    ctx.fillStyle = '#e3262e'
    ctx.beginPath()
    ctx.moveTo(x - dir * 30, 128)
    ctx.lineTo(x - dir * 70, 108)
    ctx.lineTo(x - dir * 66, 146)
    ctx.fill()
  }
  bird(200, 1)
  bird(312, -1)
  return finish(c)
}

/** A shop signboard with Bangla text. Redrawn once the Bangla font has loaded. */
export function createSignboardTexture(text: string, bg: string, ink: string, sub?: string, w = 1024, h = 256) {
  const { c, ctx } = makeCanvas(w, h)
  const tex = finish(c)
  const draw = () => {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = ink
    ctx.lineWidth = 10
    ctx.strokeRect(12, 12, w - 24, h - 24)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    const main = sub ? h * 0.42 : h * 0.55
    ctx.font = `800 100px ${BANGLA_FONT}`
    const px = Math.min(main, (100 * (w - 80)) / ctx.measureText(text).width)
    ctx.font = `800 ${px}px ${BANGLA_FONT}`
    ctx.fillText(text, w / 2, sub ? h * 0.52 : h / 2 + px * 0.32)
    if (sub) {
      ctx.font = `700 ${h * 0.17}px ${BANGLA_FONT}`
      ctx.fillText(sub, w / 2, h * 0.82)
    }
    tex.needsUpdate = true
  }
  draw()
  void document.fonts?.load(`800 100px ${BANGLA_FONT}`, text).then(draw, () => {})
  return tex
}

/** Rolling shutter: grey ribs with a little rust. */
export function createShopInteriorTexture(kind: 'tailor' | 'hotel' | 'salon') {
  const W = 1024
  const H = 464
  const { c, ctx } = makeCanvas(W, H)
  const rnd = seeded(kind.length * 7 + 3)
  const rect = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col
    ctx.fillRect(x, y, w, h)
  }
  // Lit back wall and a darker floor, bright in the middle under the tube light.
  rect(0, 0, W, H, { tailor: '#c99a5c', hotel: '#a9c4b0', salon: '#c98aa0' }[kind])
  rect(0, H - 70, W, 70, '#5a3a28')
  if (kind === 'tailor') {
    // Hanging shirts and panjabis above shelves of folded cloth.
    rect(30, 60, W - 60, 6, '#4a3020')
    for (let i = 0; i < 15; i++) {
      const x = 48 + i * 63
      const h = 120 + rnd() * 50
      ctx.fillStyle = ['#d9243d', '#f4f1ea', '#1f7a4a', '#2a5fae', '#ffd23f', '#7a3f8a'][Math.floor(rnd() * 6)]!
      ctx.beginPath()
      ctx.moveTo(x + 18, 66)
      ctx.lineTo(x + 34, 66)
      ctx.lineTo(x + 54, 92)
      ctx.lineTo(x + 44, 104)
      ctx.lineTo(x + 44, 66 + h)
      ctx.lineTo(x + 8, 66 + h)
      ctx.lineTo(x + 8, 104)
      ctx.lineTo(x - 2, 92)
      ctx.fill()
      rect(x + 25, 66, 2, h * 0.5, 'rgba(0,0,0,0.25)')
    }
    for (let y = 270; y < 390; y += 58) {
      rect(20, y + 46, W - 40, 8, '#4a3020')
      for (let x = 30; x < W - 60; x += 58) for (let k = 0; k < 3; k++) rect(x, y + 4 + k * 14, 50, 12, `hsl(${Math.floor(rnd() * 360)} 55% ${38 + rnd() * 25}%)`)
    }
  } else if (kind === 'hotel') {
    for (let x = 0; x < W; x += 40) for (let y = 190; y < H - 70; y += 40) rect(x + 1, y + 1, 38, 38, (x / 40 + (y - 190) / 40) % 2 ? '#e8efe6' : '#cfe0d4')
    // Menu board, framed picture, tables with plates and pots on the counter.
    rect(80, 40, 230, 120, '#1c3a2c')
    for (let k = 0; k < 5; k++) rect(100, 58 + k * 20, 110 + rnd() * 80, 6, '#f0ead0')
    rect(700, 46, 150, 104, '#7a4a2a')
    rect(712, 58, 126, 80, '#6ab0d8')
    rect(712, 104, 126, 34, '#2f8a4a')
    for (let i = 0; i < 4; i++) {
      const x = 40 + i * 250
      rect(x, 330, 190, 14, '#8a5a34')
      rect(x + 14, 344, 10, 90, '#5a3a20')
      rect(x + 166, 344, 10, 90, '#5a3a20')
      ctx.fillStyle = '#c4c8cc'
      ctx.beginPath()
      ctx.ellipse(x + 95, 306, 44, 26, 0, 0, Math.PI * 2)
      ctx.fill()
      rect(x + 48, 276, 94, 10, '#eef0f2')
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const x = 40 + i * 250
      rect(x, 60, 180, 190, '#6a4030')
      const g = ctx.createLinearGradient(x, 70, x + 160, 240)
      g.addColorStop(0, '#e8f4fa')
      g.addColorStop(1, '#8fb4c8')
      ctx.fillStyle = g
      ctx.fillRect(x + 10, 70, 160, 170)
      rect(x, 262, 180, 12, '#f0e6dc')
      for (let k = 0; k < 6; k++) rect(x + 12 + k * 27, 234 + rnd() * 8, 12, 28, `hsl(${Math.floor(rnd() * 360)} 60% 50%)`)
      rect(x + 50, 290, 80, 80, '#b3122f')
      rect(x + 40, 366, 100, 24, '#8a0f24')
      rect(x + 84, 390, 12, 50, '#9aa0a8')
    }
  }
  // Tube light and falloff toward the edges.
  rect(W / 2 - 130, 14, 260, 12, '#fffdf0')
  const v = ctx.createRadialGradient(W / 2, 40, 60, W / 2, 200, 620)
  v.addColorStop(0, 'rgba(255,236,190,0.28)')
  v.addColorStop(0.5, 'rgba(60,20,10,0.12)')
  v.addColorStop(1, 'rgba(20,6,10,0.72)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, W, H)
  return finish(c)
}

export function createShutterTexture() {
  const { c, ctx } = makeCanvas(256, 256)
  ctx.fillStyle = '#5b5e66'
  ctx.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)'
    ctx.fillRect(0, y, 256, 2)
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.fillRect(0, y + 3, 256, 1)
  }
  const rnd = seeded(5)
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(140,70,30,${0.08 + rnd() * 0.14})`
    ctx.fillRect(rnd() * 256, rnd() * 256, 10 + rnd() * 40, 3 + rnd() * 8)
  }
  return finish(c)
}

/** Corrugated tin roof sheet. */
export function createTinTexture() {
  const { c, ctx } = makeCanvas(256, 128)
  const g = ctx.createLinearGradient(0, 0, 32, 0)
  g.addColorStop(0, '#6f7680')
  g.addColorStop(0.5, '#a9b0b8')
  g.addColorStop(1, '#6f7680')
  ctx.fillStyle = g
  for (let x = 0; x < 256; x += 32) {
    ctx.save()
    ctx.translate(x, 0)
    ctx.fillRect(0, 0, 32, 128)
    ctx.restore()
  }
  const rnd = seeded(3)
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = `rgba(150,80,40,${0.1 + rnd() * 0.2})`
    ctx.fillRect(rnd() * 256, rnd() * 128, 8 + rnd() * 30, 4 + rnd() * 10)
  }
  return repeat(finish(c), 3, 1)
}

/** Wedding tent canopy: wide alternating stripes with a scalloped trim. */
export function createCanopyTexture(colors = ['#d9243d', '#ffd23f', '#d9243d', '#1fa060']) {
  const { c, ctx } = makeCanvas(1024, 256)
  const w = 1024 / (colors.length * 4)
  for (let i = 0; i < colors.length * 4; i++) {
    ctx.fillStyle = colors[i % colors.length]!
    ctx.fillRect(i * w, 0, w, 256)
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  for (let i = 0; i < colors.length * 4; i++) ctx.fillRect(i * w + w * 0.1, 0, 3, 256)
  return finish(c)
}

/** Patterned rug (dhurrie): red field, bands and diamonds. */
export function createRugTexture() {
  const { c, ctx } = makeCanvas(1024, 1024)
  const m = 512
  ctx.fillStyle = '#9e1b32'
  ctx.fillRect(0, 0, 1024, 1024)
  const ring = (r: number, w: number, col: string) => {
    ctx.strokeStyle = col
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.arc(m, m, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ring(500, 22, '#ffd23f')
  ring(468, 10, '#1f6e4a')
  ring(330, 14, '#ffd23f')
  ring(150, 10, '#ffd23f')
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    ctx.save()
    ctx.translate(m + Math.cos(a) * 400, m + Math.sin(a) * 400)
    ctx.rotate(a)
    ctx.fillStyle = i % 2 ? '#ffd23f' : '#f4f1ea'
    ctx.beginPath()
    ctx.moveTo(0, -30)
    ctx.lineTo(22, 0)
    ctx.lineTo(0, 30)
    ctx.lineTo(-22, 0)
    ctx.fill()
    ctx.restore()
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    ctx.fillStyle = '#f4f1ea'
    ctx.beginPath()
    ctx.ellipse(m + Math.cos(a) * 80, m + Math.sin(a) * 80, 52, 22, a, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#ffd23f'
  ctx.beginPath()
  ctx.arc(m, m, 40, 0, Math.PI * 2)
  ctx.fill()
  return finish(c)
}

/** Polished marble floor tiles. */
export function createMarbleTexture() {
  const { c, ctx } = makeCanvas(512, 512)
  ctx.fillStyle = '#e9ddd0'
  ctx.fillRect(0, 0, 512, 512)
  const rnd = seeded(31)
  ctx.strokeStyle = 'rgba(120,100,90,0.22)'
  for (let i = 0; i < 26; i++) {
    ctx.lineWidth = 1 + rnd() * 2
    let x = rnd() * 512
    let y = rnd() * 512
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let k = 0; k < 8; k++) ctx.lineTo((x += (rnd() - 0.4) * 60), (y += (rnd() - 0.5) * 40))
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(90,70,60,0.35)'
  ctx.lineWidth = 3
  ctx.strokeRect(0, 0, 512, 512)
  ctx.beginPath()
  ctx.moveTo(256, 0)
  ctx.lineTo(256, 512)
  ctx.moveTo(0, 256)
  ctx.lineTo(512, 256)
  ctx.stroke()
  return repeat(finish(c), 8, 8)
}

/** A printed check or stripe cloth (gamcha, lungi), for washing lines. */
export function createClothTexture(a: string, b: string, check: boolean) {
  const { c, ctx } = makeCanvas(128, 128)
  ctx.fillStyle = a
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = b
  for (let k = 0; k < 128; k += 32) {
    ctx.globalAlpha = 0.85
    ctx.fillRect(k, 0, 10, 128)
    if (check) ctx.fillRect(0, k, 128, 10)
  }
  ctx.globalAlpha = 1
  return finish(c)
}
