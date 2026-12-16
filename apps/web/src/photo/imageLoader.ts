/**
 * On-device photo loading for colour suggestions.
 *
 * Privacy rules enforced here:
 *  - Nothing is uploaded: there is no network code in this module.
 *  - Nothing is persisted: the photo only ever lives in an in-memory canvas owned by the caller.
 *  - The full-resolution decode is closed immediately after downscaling; object URLs (fallback
 *    path only) are revoked in `finally`.
 *
 * Safety: MIME + magic bytes must agree, file size ≤ 10 MB, and the pixel dimensions are read
 * from the file header BEFORE decoding, so a small "decompression bomb" is rejected cheaply.
 */

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type AcceptedType = (typeof ACCEPTED_TYPES)[number]
export const MAX_FILE_BYTES = 10 * 1024 * 1024
/** Longest side allowed in the original file. */
export const MAX_SOURCE_DIMENSION = 8192
export const MAX_SOURCE_PIXELS = 40_000_000
export const MIN_SOURCE_DIMENSION = 32
/** Longest side of the working copy we sample from. */
export const WORKING_DIMENSION = 1024

export class PhotoError extends Error {}

export interface LoadedPhoto {
  /** Downscaled working copy. Call releasePhoto() when finished. */
  canvas: HTMLCanvasElement
  width: number
  height: number
  /** Short label for the UI ("Photo 1"); never the original file name. */
  label: string
}

function sniffType(b: Uint8Array): AcceptedType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'image/png'
  const ascii = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n))
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp'
  return null
}

/** Reads width/height from the image header without decoding pixels. */
export function readHeaderDimensions(type: AcceptedType, b: Uint8Array): { w: number; h: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  try {
    if (type === 'image/png') {
      // IHDR is the first chunk: width/height big-endian at bytes 16..23.
      return { w: dv.getUint32(16), h: dv.getUint32(20) }
    }
    if (type === 'image/webp') {
      const chunk = String.fromCharCode(...b.subarray(12, 16))
      if (chunk === 'VP8X') return { w: 1 + (dv.getUint16(24, true) | (b[26] << 16)), h: 1 + (dv.getUint16(27, true) | (b[29] << 16)) }
      if (chunk === 'VP8L') {
        const bits = dv.getUint32(21, true)
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }
      }
      if (chunk === 'VP8 ') return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff }
      return null
    }
    // JPEG: walk the marker segments to the first SOFn frame header.
    let o = 2
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) return null
      const marker = b[o + 1]
      if (marker === 0xff) {
        o++
        continue
      }
      const len = dv.getUint16(o + 2)
      const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isSOF) return { h: dv.getUint16(o + 5), w: dv.getUint16(o + 7) }
      if (len < 2) return null
      o += 2 + len
    }
    return null
  } catch {
    return null
  }
}

/** Validates a picked file and returns a downscaled in-memory working copy. */
export async function loadPhoto(file: File, label: string): Promise<LoadedPhoto> {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) throw new PhotoError('Please choose a JPEG, PNG or WebP image.')
  if (file.size === 0) throw new PhotoError('That file is empty.')
  if (file.size > MAX_FILE_BYTES) throw new PhotoError('That photo is over 10 MB. Please pick a smaller one.')

  // Header: enough for PNG/WebP; JPEG metadata (EXIF thumbnails) can push SOF further in.
  const head = new Uint8Array(await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer())
  const sniffed = sniffType(head)
  if (!sniffed || sniffed !== file.type) throw new PhotoError("That file doesn't look like the image type it claims to be.")
  let dims = readHeaderDimensions(sniffed, head)
  // Large metadata blocks (EXIF/XMP/ICC) can push a JPEG's frame header past the first chunk:
  // fall back to scanning the whole (≤ 10 MB) file.
  if (!dims && sniffed === 'image/jpeg' && file.size > head.length) {
    dims = readHeaderDimensions(sniffed, new Uint8Array(await file.arrayBuffer()))
  }
  if (!dims || dims.w < MIN_SOURCE_DIMENSION || dims.h < MIN_SOURCE_DIMENSION) throw new PhotoError("We couldn't read that image. Try another photo.")
  if (dims.w > MAX_SOURCE_DIMENSION || dims.h > MAX_SOURCE_DIMENSION || dims.w * dims.h > MAX_SOURCE_PIXELS) {
    throw new PhotoError(`That image is too large (max ${MAX_SOURCE_DIMENSION}px on a side).`)
  }

  const source = await decode(file)
  try {
    const sw = 'naturalWidth' in source ? source.naturalWidth : source.width
    const sh = 'naturalHeight' in source ? source.naturalHeight : source.height
    if (!sw || !sh || sw > MAX_SOURCE_DIMENSION || sh > MAX_SOURCE_DIMENSION) throw new PhotoError("We couldn't read that image. Try another photo.")
    const k = Math.min(1, WORKING_DIMENSION / Math.max(sw, sh))
    const w = Math.max(1, Math.round(sw * k))
    const h = Math.max(1, Math.round(sh * k))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new PhotoError('Your browser could not process the photo.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, w, h)
    return { canvas, width: w, height: h, label }
  } finally {
    if ('close' in source) source.close()
  }
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      throw new PhotoError("We couldn't decode that image. Try another photo.")
    }
  }
  // Fallback: an object URL that is revoked as soon as decoding finishes.
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } catch {
    throw new PhotoError("We couldn't decode that image. Try another photo.")
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Frees the working copy's pixel memory. */
export function releasePhoto(p: LoadedPhoto): void {
  p.canvas.width = 0
  p.canvas.height = 0
}
