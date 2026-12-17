/**
 * Per-tab session persistence (sessionStorage) and the `?room=CODE` address-bar parameter.
 * The site runs under a sub-path (GitHub Pages `/I-wanna-Slap/`), so URLs are always built from the
 * current location, never from `/`.
 */
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@slap/shared'

const STORAGE_KEY = 'slap.online.session'

export interface StoredSession {
  roomCode: string
  playerToken: string
}

export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<StoredSession>
    if (typeof v.roomCode === 'string' && typeof v.playerToken === 'string') return { roomCode: v.roomCode, playerToken: v.playerToken }
  } catch {
    /* storage unavailable or corrupted */
  }
  return null
}

export function saveSession(s: StoredSession) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* private mode etc.: reconnect after reload won't work, everything else does */
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

/** Keeps only room-code characters, uppercased (paste-friendly: strips spaces, dashes, whole URLs' noise). */
export function normalizeRoomCode(input: string): string {
  // A pasted invite link: take its ?room= value.
  const fromUrl = /[?&]room=([^&#\s]+)/i.exec(input)
  // Valid codes are plain letters and digits, so no decoding is needed (and a broken %-escape can't throw).
  const src = fromUrl ? (fromUrl[1] ?? '') : input
  let out = ''
  for (const ch of src.toUpperCase()) {
    if (ROOM_CODE_ALPHABET.includes(ch)) out += ch
    if (out.length >= ROOM_CODE_LENGTH) break
  }
  return out
}

export function isValidRoomCode(code: string): boolean {
  return code.length === ROOM_CODE_LENGTH && [...code].every((c) => ROOM_CODE_ALPHABET.includes(c))
}

/** The raw `?room=` value of the current address, if any. */
export function getUrlRoomParam(): string | null {
  return new URLSearchParams(window.location.search).get('room')
}

/** Sets or removes `?room=CODE` in the address bar without navigating (keeps path, other params and hash). */
export function setUrlRoom(code: string | null) {
  const url = new URL(window.location.href)
  if (code) url.searchParams.set('room', code)
  else url.searchParams.delete('room')
  const next = url.pathname + url.search + url.hash
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(window.history.state, '', next)
  }
}

/** Shareable invite link for a room, relative to wherever the game is hosted. */
export function inviteLink(code: string): string {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('room', code)
  return url.toString()
}
