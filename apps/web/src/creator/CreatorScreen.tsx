/**
 * Character creator UI (phase 'creator'): manual editing + photo-assisted colour suggestions.
 * Edits go to a draft (draftStore) that the 3D preview renders live; "Save & back" persists it.
 */
import { HAS_VOICES } from '../audio/voice'
import { lazy, Suspense, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import {
  ACCESSORY_SLOTS,
  APPEARANCE_DEFAULTS,
  BOTTOM_STYLES,
  BROW_STYLES,
  DISPLAY_NAME_MAX,
  FACE_SHAPES,
  HAIR_STYLES,
  PROPORTION_RANGES,
  sanitizeAppearance,
  TOP_STYLES,
  type Accessory,
  type BodyProportions,
  type CharacterAppearance,
} from '@slap/shared'
import { useGameStore } from '../state/gameStore'
import { PRESET_ROSTER } from '../scene/characters/presets'
import type { Expression } from '../scene/characters/types'
import { useCreatorDraft } from './draftStore'
import { savePlayerAppearance } from './storage'
import {
  ACCESSORY_LABELS,
  BOTTOM_LABELS,
  BROW_LABELS,
  EYE_COLORS,
  FACE_LABELS,
  HAIR_COLORS,
  HAIR_LABELS,
  OUTFIT_COLORS,
  PROPORTION_LABELS,
  randomizeAppearance,
  randomName,
  SKIN_TONES,
  TOP_LABELS,
} from './options'
import type { PhotoColours } from '../photo/PhotoAssist'
import './creator.css'

// The photo tool is only downloaded when the user opens it.
const PhotoAssist = lazy(() => import('../photo/PhotoAssist').then((m) => ({ default: m.PhotoAssist })))

const TABS = ['Body', 'Face', 'Hair', 'Outfit', 'Extras', 'Name'] as const
type Tab = (typeof TABS)[number]

const EXPRESSIONS: { id: Expression; label: string }[] = [
  { id: 'smug', label: 'Smug' },
  { id: 'happy', label: 'Happy' },
  { id: 'angry', label: 'Angry' },
  { id: 'shocked', label: 'Shocked' },
]

/** Strips control characters while typing; full sanitising happens on save. */
// eslint-disable-next-line no-control-regex
const liveName = (v: string) =>
  Array.from(v.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trimStart()).slice(0, DISPLAY_NAME_MAX).join('')

function newPlayerId() {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)
  return `player-${rnd}`
}

export function CreatorScreen() {
  const saved = useGameStore((s) => s.playerAppearance)
  const setPlayerAppearance = useGameStore((s) => s.setPlayerAppearance)
  const goToMenu = useGameStore((s) => s.goToMenu)
  const { draft, begin, end, reset, replace } = useCreatorDraft()
  const [tab, setTab] = useState<Tab>('Body')
  const [photoOpen, setPhotoOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const idBase = useId()

  useEffect(() => {
    begin(saved)
    return () => end()
    // Only on open/close; `saved` changing while open must not clobber the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Move focus into the panel once it exists (the menu behind becomes inert).
  const hasDraft = draft !== null
  useEffect(() => {
    if (hasDraft) headingRef.current?.focus()
  }, [hasDraft])

  if (!draft) return null
  const dirty = JSON.stringify(draft) !== JSON.stringify(useCreatorDraft.getState().original)

  const save = () => {
    const id = draft.id.startsWith('player-') ? draft.id : newPlayerId()
    const clean = sanitizeAppearance({ ...draft, id })
    if (!clean) return
    const ok = savePlayerAppearance(clean)
    setPlayerAppearance(clean)
    if (!ok) {
      setNotice("Couldn't save on this device (private browsing?). Your fighter is kept until you close the game.")
      window.setTimeout(goToMenu, 2600)
      return
    }
    goToMenu()
  }

  const cancel = () => goToMenu()

  const onTabKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    let next = -1
    if (d) next = (i + d + TABS.length) % TABS.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = TABS.length - 1
    if (next < 0) return
    e.preventDefault()
    setTab(TABS[next])
    tabRefs.current[next]?.focus()
  }

  const applyPhoto = (c: PhotoColours) => {
    const patch: Partial<CharacterAppearance> = {}
    if (c.skinTone) patch.skinTone = c.skinTone
    if (c.hairColor) patch.hairColor = c.hairColor
    if (c.eyeColor) patch.eyeColor = c.eyeColor
    useCreatorDraft.getState().update(patch)
    const n = Object.keys(patch).length
    setNotice(n ? `Applied ${n} colour${n === 1 ? '' : 's'} from your photo. The photo has been discarded.` : null)
  }

  return (
    <div className="creator" data-testid="creator">
      <section className="cr-panel" aria-labelledby={`${idBase}-title`} inert={photoOpen}>
        <header className="cr-head">
          <div>
            <p className="cr-kicker">Character creator</p>
            <h2 id={`${idBase}-title`} ref={headingRef} tabIndex={-1} className="cr-title">
              {draft.displayName.trim() || APPEARANCE_DEFAULTS.displayName}
            </h2>
          </div>
          <button className="cr-btn cr-btn--photo" onClick={() => setPhotoOpen(true)} title="Pick skin, hair and eye colours from a photo (stays on your device)">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h3l2-3h6l2 3h3v13H4z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            Photo colours
          </button>
        </header>

        <div className="cr-tabs" role="tablist" aria-label="Customise">
          {TABS.map((t, i) => (
            <button
              key={t}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              role="tab"
              id={`${idBase}-tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`${idBase}-panel`}
              tabIndex={tab === t ? 0 : -1}
              className="cr-tab"
              onClick={() => setTab(t)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              {t}
            </button>
          ))}
        </div>

        <div key={tab} className="cr-scroll" role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-tab-${tab}`} tabIndex={0}>
          {tab === 'Body' && <BodyTab a={draft} />}
          {tab === 'Face' && <FaceTab a={draft} />}
          {tab === 'Hair' && <HairTab a={draft} />}
          {tab === 'Outfit' && <OutfitTab a={draft} />}
          {tab === 'Extras' && <ExtrasTab a={draft} />}
          {tab === 'Name' && <NameTab a={draft} onPreset={(p) => replace(p)} />}
        </div>

        {notice && (
          <p className="cr-notice" role="status">
            {notice}
          </p>
        )}

        <footer className="cr-foot">
          <div className="cr-foot__row">
            <button className="cr-btn" onClick={() => replace(randomizeAppearance(draft))}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="4" />
                <circle cx="8" cy="8" r="1.4" className="fill" />
                <circle cx="16" cy="16" r="1.4" className="fill" />
                <circle cx="12" cy="12" r="1.4" className="fill" />
              </svg>
              Randomize
            </button>
            <button className="cr-btn" onClick={reset} disabled={!dirty}>
              Reset
            </button>
            <button className="cr-btn cr-btn--ghost" onClick={cancel}>
              Cancel
            </button>
          </div>
          <button className="btn btn--primary cr-save" onClick={save}>
            Save &amp; back
          </button>
        </footer>
      </section>

      <Stage />

      {photoOpen && (
        <Suspense fallback={null}>
          <PhotoAssist onApply={applyPhoto} onClose={() => setPhotoOpen(false)} />
        </Suspense>
      )}
    </div>
  )
}

/* ------------------------------ stage ------------------------------ */

/** Transparent drag surface over the 3D preview: drag / arrow keys rotate, expression buttons. */
function Stage() {
  const yaw = useCreatorDraft((s) => s.yaw)
  const setYaw = useCreatorDraft((s) => s.setYaw)
  const expression = useCreatorDraft((s) => s.expression)
  const setExpression = useCreatorDraft((s) => s.setExpression)
  const drag = useRef<{ x: number; yaw: number } | null>(null)

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, yaw: useCreatorDraft.getState().yaw }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    setYaw(drag.current.yaw + (e.clientX - drag.current.x) * 0.012)
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? Math.PI / 2 : Math.PI / 12
    if (e.key === 'ArrowLeft') setYaw(yaw - step)
    else if (e.key === 'ArrowRight') setYaw(yaw + step)
    else if (e.key === 'Home') setYaw(0)
    else return
    e.preventDefault()
  }
  const deg = Math.round((((yaw * 180) / Math.PI) % 360 + 360) % 360)

  return (
    <div className="cr-stage">
      <div
        className="cr-stage__drag"
        role="slider"
        tabIndex={0}
        aria-label="Rotate preview"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={deg}
        aria-valuetext={`${deg} degrees`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={() => setYaw(0)}
        onKeyDown={key}
      />
      <div className="cr-stage__bar">
        <div className="cr-seg" role="group" aria-label="Preview expression">
          {EXPRESSIONS.map((x) => (
            <button key={x.id} className="cr-seg__btn" aria-pressed={expression === x.id} onClick={() => setExpression(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        <div className="cr-seg cr-seg--turn" role="group" aria-label="Turn preview">
          <button className="cr-seg__btn" onClick={() => setYaw(yaw - Math.PI / 4)} aria-label="Turn left">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4" />
            </svg>
          </button>
          <button className="cr-seg__btn" onClick={() => setYaw(0)} aria-label="Face front">
            Front
          </button>
          <button className="cr-seg__btn" onClick={() => setYaw(yaw + Math.PI / 4)} aria-label="Turn right">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v4h-4" />
            </svg>
          </button>
        </div>
      </div>
      <p className="cr-stage__hint" aria-hidden="true">
        Drag to spin
      </p>
    </div>
  )
}

/* ------------------------------ tabs ------------------------------ */

function BodyTab({ a }: { a: CharacterAppearance }) {
  const { update, setProportion } = useCreatorDraft.getState()
  return (
    <>
      <Section title="Skin tone">
        <ColorPicker label="Skin tone" value={a.skinTone} swatches={SKIN_TONES} onChange={(skinTone) => update({ skinTone })} />
      </Section>
      <Section title="Proportions">
        {(Object.keys(PROPORTION_RANGES) as (keyof BodyProportions)[]).map((k) => (
          <Slider key={k} label={PROPORTION_LABELS[k]} value={a.proportions[k]} range={PROPORTION_RANGES[k]} onChange={(v) => setProportion(k, v)} />
        ))}
      </Section>
      <Section title="Slapping hand">
        <Chips
          name="handedness"
          options={[
            { id: 'left', label: 'Left' },
            { id: 'right', label: 'Right' },
          ]}
          value={a.handedness}
          onChange={(handedness) => update({ handedness })}
        />
      </Section>
      {HAS_VOICES && (
        <Section title="Voice">
          <Chips
            name="voice"
            options={[
              { id: 'male', label: 'Male' },
              { id: 'female', label: 'Female' },
            ]}
            value={a.voice}
            onChange={(voice) => update({ voice })}
          />
        </Section>
      )}
    </>
  )
}

function FaceTab({ a }: { a: CharacterAppearance }) {
  const { update } = useCreatorDraft.getState()
  return (
    <>
      <Section title="Face shape">
        <Chips name="face" options={FACE_SHAPES.map((id) => ({ id, label: FACE_LABELS[id] }))} value={a.faceShape} onChange={(faceShape) => update({ faceShape })} />
      </Section>
      <Section title="Eye colour">
        <ColorPicker label="Eye colour" value={a.eyeColor} swatches={EYE_COLORS} onChange={(eyeColor) => update({ eyeColor })} />
      </Section>
      <Section title="Eyebrows">
        <Chips name="brows" options={BROW_STYLES.map((id) => ({ id, label: BROW_LABELS[id] }))} value={a.browStyle} onChange={(browStyle) => update({ browStyle })} />
      </Section>
      <Section title="Facial hair & details">
        <Toggles a={a} items={['mustache', 'beard', 'freckles']} />
      </Section>
    </>
  )
}

function HairTab({ a }: { a: CharacterAppearance }) {
  const { update } = useCreatorDraft.getState()
  return (
    <>
      <Section title="Style">
        <Chips name="hair" options={HAIR_STYLES.map((id) => ({ id, label: HAIR_LABELS[id] }))} value={a.hairStyle} onChange={(hairStyle) => update({ hairStyle })} />
      </Section>
      <Section title="Colour" note="Also used for brows and facial hair.">
        <ColorPicker label="Hair colour" value={a.hairColor} swatches={HAIR_COLORS} onChange={(hairColor) => update({ hairColor })} />
      </Section>
    </>
  )
}

function OutfitTab({ a }: { a: CharacterAppearance }) {
  const { update } = useCreatorDraft.getState()
  return (
    <>
      <Section title="Top">
        <Chips name="top" options={TOP_STYLES.map((id) => ({ id, label: TOP_LABELS[id] }))} value={a.topStyle} onChange={(topStyle) => update({ topStyle })} />
        <ColorPicker label="Top colour" value={a.topColor} swatches={OUTFIT_COLORS} onChange={(topColor) => update({ topColor })} />
      </Section>
      <Section title="Bottoms">
        <Chips name="bottom" options={BOTTOM_STYLES.map((id) => ({ id, label: BOTTOM_LABELS[id] }))} value={a.bottomStyle} onChange={(bottomStyle) => update({ bottomStyle })} />
        <ColorPicker label="Bottoms colour" value={a.bottomColor} swatches={OUTFIT_COLORS} onChange={(bottomColor) => update({ bottomColor })} />
      </Section>
      <Section title="Shoes">
        <ColorPicker label="Shoe colour" value={a.shoeColor} swatches={OUTFIT_COLORS} onChange={(shoeColor) => update({ shoeColor })} />
      </Section>
      <Section title="Trim" note="Belt, wristbands, soles, hats and jersey details.">
        <ColorPicker label="Trim colour" value={a.accentColor} swatches={OUTFIT_COLORS} onChange={(accentColor) => update({ accentColor })} />
      </Section>
    </>
  )
}

function ExtrasTab({ a }: { a: CharacterAppearance }) {
  const { setAccessory, clearAccessories } = useCreatorDraft.getState()
  const slotChips = (title: string, slot: readonly Accessory[], name: string) => {
    const current = slot.find((x) => a.accessories.includes(x)) ?? 'none'
    return (
      <Section title={title}>
        <Chips
          name={name}
          options={[{ id: 'none', label: 'None' }, ...slot.map((id) => ({ id, label: ACCESSORY_LABELS[id] }))]}
          value={current}
          onChange={(v) => (v === 'none' ? clearAccessories(slot) : setAccessory(v as Accessory, true))}
        />
      </Section>
    )
  }
  return (
    <>
      {slotChips('Headwear', ACCESSORY_SLOTS[0], 'headwear')}
      {slotChips('Eyewear', ACCESSORY_SLOTS[1], 'eyewear')}
      <Section title="Bling & gear">
        <Toggles a={a} items={['hoopEarrings', 'sweatbands']} />
      </Section>
    </>
  )
}

function NameTab({ a, onPreset }: { a: CharacterAppearance; onPreset: (p: CharacterAppearance) => void }) {
  const { update } = useCreatorDraft.getState()
  const id = useId()
  const len = Array.from(a.displayName).length
  return (
    <>
      <Section title="Fighter name">
        <div className="cr-name">
          <label htmlFor={id} className="cr-sr">
            Fighter name
          </label>
          <input
            id={id}
            className="cr-input"
            value={a.displayName}
            maxLength={DISPLAY_NAME_MAX * 2}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => update({ displayName: liveName(e.currentTarget.value) })}
            onBlur={(e) => update({ displayName: sanitizeAppearance({ displayName: e.currentTarget.value })!.displayName })}
            aria-describedby={`${id}-count`}
          />
          <button className="cr-btn" onClick={() => update({ displayName: randomName(useCreatorDraft.getState().draft?.voice ?? 'male') })}>
            Random
          </button>
        </div>
        <p id={`${id}-count`} className="cr-note">
          {len}/{DISPLAY_NAME_MAX} characters · shown to your opponent
        </p>
      </Section>
      <Section title="Start from a preset" note="Replaces the whole look, including the name.">
        <div className="cr-presets">
          {PRESET_ROSTER.map((p) => (
            <button key={p.id} className="cr-preset" onClick={() => onPreset(p)}>
              <span className="cr-preset__dots" aria-hidden="true">
                <i style={{ background: p.skinTone }} />
                <i style={{ background: p.hairColor }} />
                <i style={{ background: p.topColor }} />
              </span>
              {p.displayName}
            </button>
          ))}
        </div>
      </Section>
    </>
  )
}

/* ------------------------------ controls ------------------------------ */

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className="cr-section" aria-labelledby={id}>
      <h3 id={id} className="cr-section__title">
        {title}
      </h3>
      {note && <p className="cr-note">{note}</p>}
      {children}
    </section>
  )
}

/** Single choice as styled native radios (arrow keys work out of the box). */
function Chips<T extends string>({ name, options, value, onChange }: { name: string; options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const uid = useId()
  return (
    <div className="cr-chips" role="radiogroup">
      {options.map((o) => (
        <label key={o.id} className="cr-chip">
          <input type="radio" name={`${uid}-${name}`} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  )
}

function Toggles({ a, items }: { a: CharacterAppearance; items: Accessory[] }) {
  const { setAccessory } = useCreatorDraft.getState()
  return (
    <div className="cr-chips">
      {items.map((acc) => (
        <label key={acc} className="cr-chip cr-chip--toggle">
          <input type="checkbox" checked={a.accessories.includes(acc)} onChange={(e) => setAccessory(acc, e.currentTarget.checked)} />
          <span>{ACCESSORY_LABELS[acc]}</span>
        </label>
      ))}
    </div>
  )
}

function Slider({ label, value, range, onChange }: { label: string; value: number; range: readonly [number, number]; onChange: (v: number) => void }) {
  const id = useId()
  const [lo, hi] = range
  const pct = Math.round(((value - lo) / (hi - lo)) * 100)
  return (
    <div className="cr-slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={lo}
        max={hi}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        style={{ '--pct': `${pct}%` } as CSSProperties}
        aria-valuetext={`${pct}%`}
      />
      <output htmlFor={id}>{pct}%</output>
    </div>
  )
}

function ColorPicker({ label, value, swatches, onChange }: { label: string; value: string; swatches: { hex: string; name: string }[]; onChange: (hex: string) => void }) {
  const id = useId()
  const isCustom = !swatches.some((s) => s.hex === value)
  return (
    <div className="cr-colors" role="group" aria-label={label}>
      {swatches.map((s) => (
        <button
          key={s.hex}
          className="cr-swatch"
          style={{ background: s.hex }}
          aria-label={s.name}
          aria-pressed={value === s.hex}
          title={s.name}
          onClick={() => onChange(s.hex)}
        />
      ))}
      <label className={`cr-swatch cr-swatch--custom ${isCustom ? 'is-custom' : ''}`} title="Custom colour" htmlFor={id} style={isCustom ? { background: value } : undefined}>
        <span className="cr-sr">Custom {label.toLowerCase()}</span>
        <input id={id} type="color" value={value} onChange={(e) => onChange(e.currentTarget.value.toLowerCase())} />
      </label>
    </div>
  )
}
