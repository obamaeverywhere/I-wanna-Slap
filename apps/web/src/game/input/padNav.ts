/**
 * Menu navigation for game controllers: the D-pad / stick moves focus to the nearest control in
 * that direction on screen, A activates it, B goes back. Works on any screen without per-screen
 * code: it only looks at what is focusable and visible, inside the topmost open dialog if any.
 *
 * Screens can mark their "back" control with data-pad-back; without one, B sends Escape (which
 * closes the pause menu and the photo dialog).
 */

const FOCUSABLE = [
  'button:not(:disabled)',
  'a[href]',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** The area controls are picked from: the topmost open modal dialog, else the whole page. */
export function navScope(): HTMLElement {
  const modals = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]')).filter(isShown)
  return modals[modals.length - 1] ?? document.body
}

function isShown(el: HTMLElement): boolean {
  if (el.closest('[inert], [aria-hidden="true"]')) return false
  const rects = el.getClientRects()
  if (!rects.length) return false
  const r = rects[0]!
  if (r.width < 2 || r.height < 2) return false
  const cs = getComputedStyle(el)
  if (cs.visibility === 'hidden' || cs.display === 'none') return false
  // Can't be clicked (pointer-events is inherited, so this also covers a faded-out menu; the match
  // overlay is click-through itself but its buttons turn clicks back on).
  if (cs.pointerEvents === 'none') return false
  // Faded out by a parent.
  for (let p: HTMLElement | null = el; p; p = p.parentElement) if (getComputedStyle(p).opacity === '0') return false
  return true
}

export function navCandidates(scope = navScope()): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    // Scroll panels are focusable for keyboard users but are not something to "press".
    (el) => el.getAttribute('role') !== 'tabpanel' && isShown(el),
  )
}

/** The control that has focus, if it is one the pad may use right now. */
export function currentControl(scope = navScope()): HTMLElement | null {
  const a = document.activeElement
  if (!(a instanceof HTMLElement) || a === document.body || !scope.contains(a)) return null
  return navCandidates(scope).includes(a) ? a : null
}

/** Where focus goes when the pad first touches a screen: the main action. */
export function defaultControl(scope = navScope()): HTMLElement | null {
  const c = navCandidates(scope)
  return c.find((el) => el.matches('.btn--primary')) ?? c.find((el) => el.tagName === 'BUTTON') ?? c[0] ?? null
}

export function focusControl(el: HTMLElement) {
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

export type NavDir = 'up' | 'down' | 'left' | 'right'

/**
 * Picks the nearest control in a direction. Distance along the direction counts once, sideways
 * drift counts double, so moving "down" prefers the control straight below over one far off to the side.
 */
export function nearestInDirection(from: DOMRect, dir: NavDir, candidates: readonly { el: HTMLElement; rect: DOMRect }[]) {
  const fx = from.left + from.width / 2
  const fy = from.top + from.height / 2
  let best: HTMLElement | null = null
  let bestScore = Infinity
  for (const { el, rect } of candidates) {
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    let along: number
    let side: number
    if (dir === 'down') {
      along = rect.top - from.bottom
      side = Math.abs(cx - fx)
      if (cy <= fy + 1) continue
    } else if (dir === 'up') {
      along = from.top - rect.bottom
      side = Math.abs(cx - fx)
      if (cy >= fy - 1) continue
    } else if (dir === 'right') {
      along = rect.left - from.right
      side = Math.abs(cy - fy)
      if (cx <= fx + 1) continue
    } else {
      along = from.left - rect.right
      side = Math.abs(cy - fy)
      if (cx >= fx - 1) continue
    }
    const score = Math.max(0, along) + side * 2
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  return best
}

/** Nudges a focused slider. Returns false when the focus isn't a slider. */
function nudgeSlider(el: HTMLElement, dir: NavDir): boolean {
  if (!(el instanceof HTMLInputElement) || el.type !== 'range' || (dir !== 'left' && dir !== 'right')) return false
  const min = Number(el.min || 0)
  const max = Number(el.max || 100)
  const step = (max - min) / 20
  const v = Math.min(max, Math.max(min, Number(el.value) + (dir === 'right' ? step : -step)))
  // React tracks the value itself; set it through the native setter so onChange fires.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, String(v))
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}

/** Moves focus one step. Returns true if anything happened. */
export function navigate(dir: NavDir): boolean {
  const scope = navScope()
  const cur = currentControl(scope)
  if (!cur) {
    const d = defaultControl(scope)
    if (d) focusControl(d)
    return !!d
  }
  if (nudgeSlider(cur, dir)) return true
  const from = cur.getBoundingClientRect()
  const cands = navCandidates(scope)
    .filter((el) => el !== cur)
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
  const next = nearestInDirection(from, dir, cands)
  if (next) focusControl(next)
  return !!next
}

/** A: presses the focused control (or first focuses the main one). */
export function activate(): boolean {
  const scope = navScope()
  const cur = currentControl(scope)
  if (!cur) {
    const d = defaultControl(scope)
    if (d) focusControl(d)
    return !!d
  }
  if (cur instanceof HTMLInputElement && cur.type === 'range') return false
  if (cur instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'color'].includes(cur.type)) {
    // A text field: send Enter, which is what the field's own keyboard handling expects.
    cur.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))
    return true
  }
  cur.click()
  return true
}

/** B: the screen's back control, or Escape. */
export function goBack() {
  const scope = navScope()
  const back = Array.from(scope.querySelectorAll<HTMLElement>('[data-pad-back]')).find((el) => isShown(el) && !(el as HTMLButtonElement).disabled)
  if (back) {
    back.click()
    return
  }
  const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
}
