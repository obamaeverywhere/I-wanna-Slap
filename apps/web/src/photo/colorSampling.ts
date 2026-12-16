/**
 * Colour sampling helpers (pure functions over ImageData, no DOM side-effects).
 */

export type Rgb = [number, number, number]

export function rgbToHex([r, g, b]: Rgb): string {
  const h = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b

/**
 * Robust average of a square patch centred on (x, y): drops the brightest and darkest
 * 20% (specular highlights, shadows, stray hairs) before averaging.
 */
export function samplePatch(img: ImageData, x: number, y: number, radius: number): Rgb {
  const px: Rgb[] = []
  const cx = Math.round(x)
  const cy = Math.round(y)
  for (let j = cy - radius; j <= cy + radius; j++) {
    if (j < 0 || j >= img.height) continue
    for (let i = cx - radius; i <= cx + radius; i++) {
      if (i < 0 || i >= img.width) continue
      const o = (j * img.width + i) * 4
      px.push([img.data[o], img.data[o + 1], img.data[o + 2]])
    }
  }
  if (!px.length) return [0, 0, 0]
  px.sort((a, b) => luma(...a) - luma(...b))
  const trim = px.length >= 9 ? Math.floor(px.length * 0.2) : 0
  const kept = px.slice(trim, px.length - trim)
  const sum = kept.reduce<Rgb>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0])
  return [sum[0] / kept.length, sum[1] / kept.length, sum[2] / kept.length]
}

/** Classic RGB + YCbCr skin-pixel rule (works across light and deep skin tones in reasonable light). */
export function isSkinLike(r: number, g: number, b: number): boolean {
  const y = 0.299 * r + 0.587 * g + 0.114 * b
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
  return y > 35 && cr > 135 && cr < 180 && cb > 85 && cb < 135 && r > g && r > b && r - Math.min(g, b) > 10
}

export interface SkinSuggestion {
  color: Rgb
  /** Share of sampled pixels that looked like skin (0..1); low values mean "not confident". */
  coverage: number
  /** Image-space point of a representative pixel (to show where it came from). */
  at: { x: number; y: number }
}

/**
 * Automatic skin-tone suggestion: classifies pixels on a grid, weights the image centre
 * (where faces usually are) and returns the median-luminance band of the skin pixels.
 */
export function suggestSkinTone(img: ImageData): SkinSuggestion | null {
  const step = Math.max(1, Math.floor(Math.sqrt((img.width * img.height) / 40000)))
  const skin: { p: Rgb; x: number; y: number; w: number }[] = []
  let total = 0
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      total++
      const o = (y * img.width + x) * 4
      const r = img.data[o]
      const g = img.data[o + 1]
      const b = img.data[o + 2]
      if (!isSkinLike(r, g, b)) continue
      const dx = x / img.width - 0.5
      const dy = y / img.height - 0.45
      skin.push({ p: [r, g, b], x, y, w: 1 / (1 + 8 * (dx * dx + dy * dy)) })
    }
  }
  if (skin.length < 20) return null
  skin.sort((a, b) => luma(...a.p) - luma(...b.p))
  // Middle 40% by luminance avoids highlights and shadowed skin.
  const band = skin.slice(Math.floor(skin.length * 0.3), Math.ceil(skin.length * 0.7))
  let wsum = 0
  const acc: Rgb = [0, 0, 0]
  for (const s of band) {
    acc[0] += s.p[0] * s.w
    acc[1] += s.p[1] * s.w
    acc[2] += s.p[2] * s.w
    wsum += s.w
  }
  const mid = band[Math.floor(band.length / 2)]
  return { color: [acc[0] / wsum, acc[1] / wsum, acc[2] / wsum], coverage: skin.length / total, at: { x: mid.x, y: mid.y } }
}
