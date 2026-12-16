/**
 * Photo-assisted colour suggestions (on-device only).
 * The user picks 1–3 photos, taps points to sample skin / hair / eye colour (with a magnifier),
 * optionally auto-detects the skin tone, and applies the colours to the creator draft.
 * Photos live only in memory while this dialog is open and are wiped when it closes.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ACCEPTED_TYPES, loadPhoto, PhotoError, releasePhoto, type LoadedPhoto } from './imageLoader'
import { rgbToHex, samplePatch, suggestSkinTone } from './colorSampling'
import './photo.css'

export type SampleTarget = 'skin' | 'hair' | 'eyes'
export interface PhotoColours {
  skinTone?: string
  hairColor?: string
  eyeColor?: string
}

const TARGETS: { id: SampleTarget; label: string; hint: string; radius: number }[] = [
  { id: 'skin', label: 'Skin', hint: 'Tap a cheek or forehead in even light', radius: 5 },
  { id: 'hair', label: 'Hair', hint: 'Tap a mid-tone part of the hair', radius: 3 },
  { id: 'eyes', label: 'Eyes', hint: 'Zoom in with the magnifier and tap the iris', radius: 1 },
]
const MAX_PHOTOS = 3
const LOUPE = 132
const LOUPE_ZOOM = 8

interface Sample {
  hex: string
  photo: number
  x: number
  y: number
  auto?: boolean
}

export function PhotoAssist({ onApply, onClose }: { onApply: (c: PhotoColours) => void; onClose: () => void }) {
  const titleId = useId()
  const [photos, setPhotos] = useState<LoadedPhoto[]>([])
  const [active, setActive] = useState(0)
  const [target, setTarget] = useState<SampleTarget>('skin')
  const [samples, setSamples] = useState<Partial<Record<SampleTarget, Sample>>>({})
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [reticle, setReticle] = useState<{ x: number; y: number } | null>(null)
  const [loupeAt, setLoupeAt] = useState<{ left: number; top: number } | null>(null)

  const viewRef = useRef<HTMLCanvasElement>(null)
  const loupeRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const pixels = useRef(new Map<LoadedPhoto, ImageData>())
  const photosRef = useRef<LoadedPhoto[]>([])
  const photoCounter = useRef(0)
  photosRef.current = photos

  const photo = photos[active] as LoadedPhoto | undefined

  const imageData = useCallback((p: LoadedPhoto) => {
    let d = pixels.current.get(p)
    if (!d) {
      d = p.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, p.width, p.height)
      pixels.current.set(p, d)
    }
    return d
  }, [])

  // Wipe everything when the dialog closes (or the creator unmounts).
  useEffect(() => {
    const map = pixels.current
    return () => {
      photosRef.current.forEach(releasePhoto)
      photosRef.current = []
      map.clear()
      if (fileRef.current) fileRef.current.value = ''
    }
  }, [])

  // Focus the dialog on open; Escape closes; keep Tab inside the dialog.
  useEffect(() => {
    dialogRef.current?.focus()
  }, [])
  const onDialogKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
    } else if (e.key === 'Tab' && dialogRef.current) {
      const f = dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), canvas[tabindex], [tabindex="0"]')
      if (!f.length) return
      const first = f[0]
      const last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  /* ------------------------------ drawing ------------------------------ */

  const draw = useCallback(() => {
    const c = viewRef.current
    if (!c || !photo) return
    if (c.width !== photo.width || c.height !== photo.height) {
      c.width = photo.width
      c.height = photo.height
    }
    const ctx = c.getContext('2d')!
    ctx.drawImage(photo.canvas, 0, 0)
    const k = Math.max(photo.width, photo.height) / 600
    for (const t of TARGETS) {
      const s = samples[t.id]
      if (!s || s.photo !== active) continue
      ctx.lineWidth = 3 * k
      ctx.strokeStyle = '#120a1f'
      ctx.fillStyle = s.hex
      ctx.beginPath()
      ctx.arc(s.x, s.y, 9 * k, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.font = `800 ${13 * k}px system-ui, sans-serif`
      ctx.lineWidth = 4 * k
      ctx.strokeText(t.label, s.x + 13 * k, s.y + 4 * k)
      ctx.fillStyle = '#fff3e0'
      ctx.fillText(t.label, s.x + 13 * k, s.y + 4 * k)
    }
    if (reticle) {
      const r = (TARGETS.find((t) => t.id === target)!.radius + 0.5) * Math.max(1, k)
      ctx.lineWidth = 2 * k
      ctx.strokeStyle = '#ffd23f'
      ctx.strokeRect(reticle.x - r - 3 * k, reticle.y - r - 3 * k, 2 * r + 6 * k, 2 * r + 6 * k)
    }
  }, [photo, samples, active, reticle, target])

  useEffect(draw, [draw])

  const drawLoupe = useCallback(
    (x: number, y: number) => {
      const l = loupeRef.current
      if (!l || !photo) return
      const ctx = l.getContext('2d')!
      const src = LOUPE / LOUPE_ZOOM
      ctx.imageSmoothingEnabled = false
      ctx.fillStyle = '#120a1f'
      ctx.fillRect(0, 0, LOUPE, LOUPE)
      ctx.drawImage(photo.canvas, x - src / 2, y - src / 2, src, src, 0, 0, LOUPE, LOUPE)
      const r = TARGETS.find((t) => t.id === target)!.radius
      const box = (2 * r + 1) * LOUPE_ZOOM
      ctx.lineWidth = 2
      ctx.strokeStyle = '#120a1f'
      ctx.strokeRect(LOUPE / 2 - box / 2 - 1, LOUPE / 2 - box / 2 - 1, box + 2, box + 2)
      ctx.strokeStyle = '#ffd23f'
      ctx.strokeRect(LOUPE / 2 - box / 2, LOUPE / 2 - box / 2, box, box)
    },
    [photo, target],
  )

  /* ------------------------------ files ------------------------------ */

  const addFiles = async (files: FileList | File[] | null) => {
    if (!files) return
    const list = Array.from(files)
    setError(null)
    const room = MAX_PHOTOS - photosRef.current.length
    if (room <= 0) {
      setError(`You can use up to ${MAX_PHOTOS} photos. Remove one first.`)
      return
    }
    if (list.length > room) setError(`You can use up to ${MAX_PHOTOS} photos, so only ${room === 1 ? 'the first one was' : `the first ${room} were`} added.`)
    setBusy(true)
    const added: LoadedPhoto[] = []
    for (const f of list.slice(0, room)) {
      try {
        added.push(await loadPhoto(f, `Photo ${photoCounter.current + 1}`))
        photoCounter.current++
      } catch (e) {
        setError(e instanceof PhotoError ? e.message : "We couldn't open that photo.")
      }
    }
    if (fileRef.current) fileRef.current.value = '' // drop the File references
    setBusy(false)
    if (added.length) {
      const next = [...photosRef.current, ...added]
      setPhotos(next)
      setActive(next.length - added.length)
      setReticle(null)
      setStatus(`${added.length} photo${added.length === 1 ? '' : 's'} ready. ${TARGETS.find((t) => t.id === target)!.hint}.`)
    }
  }

  const removePhoto = (i: number) => {
    const p = photos[i]
    if (!p) return
    pixels.current.delete(p)
    releasePhoto(p)
    const next = photos.filter((_, j) => j !== i)
    setPhotos(next)
    setActive((a) => Math.max(0, Math.min(a > i ? a - 1 : a, next.length - 1)))
    // Samples taken from the removed photo stay (they are just colours), but re-index the others.
    setSamples((s) => {
      const out: typeof s = {}
      for (const [k, v] of Object.entries(s) as [SampleTarget, Sample][]) {
        if (v.photo === i) out[k] = { ...v, photo: -1 }
        else out[k] = { ...v, photo: v.photo > i ? v.photo - 1 : v.photo }
      }
      return out
    })
    setReticle(null)
  }

  /* ------------------------------ sampling ------------------------------ */

  const toImage = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget
    const rect = c.getBoundingClientRect()
    return {
      x: Math.min(c.width - 1, Math.max(0, ((e.clientX - rect.left) / rect.width) * c.width)),
      y: Math.min(c.height - 1, Math.max(0, ((e.clientY - rect.top) / rect.height) * c.height)),
      left: e.clientX - rect.left,
      top: e.clientY - rect.top,
    }
  }

  const sampleAt = (x: number, y: number) => {
    if (!photo) return
    const t = TARGETS.find((tt) => tt.id === target)!
    const hex = rgbToHex(samplePatch(imageData(photo), x, y, t.radius))
    setSamples((s) => ({ ...s, [target]: { hex, photo: active, x, y } }))
    setStatus(`${t.label} colour sampled: ${hex}.`)
    // Advance to the next colour still missing.
    const nextMissing = TARGETS.find((tt) => tt.id !== target && !samples[tt.id])
    if (nextMissing) setTarget(nextMissing.id)
  }

  const showLoupe = (x: number, y: number, left: number, top: number, touch: boolean) => {
    setReticle({ x, y })
    setLoupeAt({ left, top: touch ? top - LOUPE - 40 : top })
    drawLoupe(x, y)
  }

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toImage(e)
    showLoupe(p.x, p.y, p.left, p.top, e.pointerType !== 'mouse')
  }
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== 'mouse' && !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const p = toImage(e)
    showLoupe(p.x, p.y, p.left, p.top, e.pointerType !== 'mouse')
  }
  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    const p = toImage(e)
    sampleAt(p.x, p.y)
    if (e.pointerType !== 'mouse') setLoupeAt(null)
  }
  const onPointerLeave = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') setLoupeAt(null)
  }

  // Keyboard sampling: arrows move the reticle (Shift = bigger steps), Enter/Space samples.
  const onCanvasKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!photo) return
    const c = e.currentTarget
    const cur = reticle ?? { x: photo.width / 2, y: photo.height / 2 }
    const step = (e.shiftKey ? 24 : 4) * Math.max(1, photo.width / 600)
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const rect = c.getBoundingClientRect()
    const toCss = (x: number, y: number) => ({ left: (x / photo.width) * rect.width, top: (y / photo.height) * rect.height })
    if (d[e.key]) {
      e.preventDefault()
      const x = Math.min(photo.width - 1, Math.max(0, cur.x + d[e.key][0]))
      const y = Math.min(photo.height - 1, Math.max(0, cur.y + d[e.key][1]))
      const css = toCss(x, y)
      showLoupe(x, y, css.left, css.top, false)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      sampleAt(cur.x, cur.y)
    }
  }

  const autoSkin = () => {
    if (!photo) return
    const s = suggestSkinTone(imageData(photo))
    if (!s) {
      setStatus("We couldn't find enough skin-coloured pixels in this photo. Tap a cheek instead.")
      return
    }
    const hex = rgbToHex(s.color)
    setSamples((cur) => ({ ...cur, skin: { hex, photo: active, x: s.at.x, y: s.at.y, auto: true } }))
    setStatus(
      s.coverage < 0.04
        ? `Suggested skin tone ${hex} (low confidence: only a little skin found; tap a cheek to refine).`
        : `Suggested skin tone ${hex}. Tap the photo to refine it.`,
    )
    if (target === 'skin') setTarget(samples.hair ? 'eyes' : 'hair')
  }

  const apply = () => {
    onApply({ skinTone: samples.skin?.hex, hairColor: samples.hair?.hex, eyeColor: samples.eyes?.hex })
    onClose()
  }

  const sampleCount = Object.keys(samples).length

  return (
    <div className="photo-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        className="photo-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onDialogKey}
      >
        <header className="photo-dialog__head">
          <h2 id={titleId}>Colours from a photo</h2>
          <button className="photo-x" onClick={onClose} aria-label="Close photo colours">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <p className="photo-privacy">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5z" />
          </svg>
          <span>
            Your photo never leaves this device. We use it only to suggest colours — a true 3D likeness needs a custom modelled character.
          </span>
        </p>

        <div className="photo-body">
          <div className="photo-stage">
            {photo ? (
              <div className="photo-view">
                <canvas
                  ref={viewRef}
                  className="photo-canvas"
                  tabIndex={0}
                  role="img"
                  aria-label={`${photo.label}. Tap a point to sample ${target} colour. Keyboard: arrow keys move the picker, Enter samples.`}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerLeave}
                  onKeyDown={onCanvasKey}
                  onBlur={() => setLoupeAt(null)}
                />
                <canvas
                  ref={loupeRef}
                  className="photo-loupe"
                  width={LOUPE}
                  height={LOUPE}
                  aria-hidden="true"
                  style={loupeAt ? { left: loupeAt.left, top: loupeAt.top } : { display: 'none' }}
                />
              </div>
            ) : (
              <label
                className="photo-drop"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  void addFiles(e.dataTransfer.files)
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 7h3l2-3h6l2 3h3v13H4z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <strong>Choose up to 3 photos</strong>
                <span>JPEG, PNG or WebP · max 10 MB each · a clear, evenly lit face works best</span>
                <input
                  ref={fileRef}
                  type="file"
                  accept={ACCEPTED_TYPES.join(',')}
                  multiple
                  className="photo-file"
                  onChange={(e) => void addFiles(e.currentTarget.files)}
                  disabled={busy}
                  data-testid="photo-input"
                />
              </label>
            )}

            {photos.length > 0 && (
              <div className="photo-thumbs" role="group" aria-label="Your photos">
                {photos.map((p, i) => (
                  <span key={i} className={`photo-thumb ${i === active ? 'is-active' : ''}`}>
                    <button onClick={() => setActive(i)} aria-pressed={i === active}>
                      {p.label}
                    </button>
                    <button className="photo-thumb__x" onClick={() => removePhoto(i)} aria-label={`Remove ${p.label}`}>
                      ×
                    </button>
                  </span>
                ))}
                {photos.length < MAX_PHOTOS && (
                  <label className="photo-thumb photo-thumb--add">
                    + Add photo
                    <input
                      type="file"
                      accept={ACCEPTED_TYPES.join(',')}
                      multiple
                      className="photo-file"
                      onChange={(e) => {
                        void addFiles(e.currentTarget.files)
                        e.currentTarget.value = ''
                      }}
                      disabled={busy}
                    />
                  </label>
                )}
              </div>
            )}
          </div>

          <aside className="photo-side">
            <fieldset className="photo-targets">
              <legend>What are you picking?</legend>
              {TARGETS.map((t) => {
                const s = samples[t.id]
                return (
                  <label key={t.id} className={`photo-target ${target === t.id ? 'is-active' : ''}`}>
                    <input type="radio" name="photo-target" value={t.id} checked={target === t.id} onChange={() => setTarget(t.id)} />
                    <span className="photo-target__swatch" style={{ background: s?.hex ?? 'transparent' }} data-empty={!s} />
                    <span className="photo-target__text">
                      <strong>{t.label}</strong>
                      <small>{s ? `${s.hex}${s.auto ? ' · auto' : ''}` : 'Not picked yet'}</small>
                    </span>
                  </label>
                )
              })}
            </fieldset>
            <p className="photo-hint">{photo ? TARGETS.find((t) => t.id === target)!.hint + '.' : 'Add a photo to start picking colours.'}</p>
            <button className="cr-btn" onClick={autoSkin} disabled={!photo}>
              Auto-detect skin tone
            </button>
            <p className="photo-status" role="status" aria-live="polite">
              {busy ? 'Processing on your device…' : status}
            </p>
            {error && (
              <p className="photo-error" role="alert">
                {error}
              </p>
            )}
            <div className="photo-actions">
              <button className="cr-btn cr-btn--primary" onClick={apply} disabled={sampleCount === 0}>
                Apply {sampleCount > 0 ? `${sampleCount} colour${sampleCount === 1 ? '' : 's'}` : 'colours'}
              </button>
              <button className="cr-btn cr-btn--ghost" onClick={onClose}>
                Cancel &amp; forget photos
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
