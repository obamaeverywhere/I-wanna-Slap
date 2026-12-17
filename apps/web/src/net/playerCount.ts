/**
 * "N people have played" on the menu. The server keeps the total; a browser adds itself once, when its first
 * match starts. Until the total is known the last one seen is shown, or nothing at all.
 */
import { create } from 'zustand'
import { SERVER_URL } from '../config'
import { useGameStore } from '../state/gameStore'

const TOTAL_KEY = 'iwannaslap.players'
/** 'due' = has played but the server has not counted it yet, 'done' = counted. */
const ME_KEY = 'iwannaslap.counted'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
/** False when the browser blocks storage; such a browser is never counted, or it would count every visit. */
function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const cached = Number(read(TOTAL_KEY))

export const usePlayerCount = create<{ players: number | null }>(() => ({ players: valid(cached) ? cached : null }))

async function ask(method: 'GET' | 'POST'): Promise<boolean> {
  try {
    const res = await fetch(`${SERVER_URL!.replace(/\/+$/, '')}/players`, { method })
    if (!res.ok) return false
    const { players } = (await res.json()) as { players?: unknown }
    if (!valid(players)) return false
    usePlayerCount.setState({ players })
    write(TOTAL_KEY, String(players))
    return true
  } catch {
    return false // server asleep or offline: the menu keeps the last total
  }
}

let sending = false
async function countMe() {
  if (sending || read(ME_KEY) !== 'due') return
  sending = true
  if (await ask('POST')) write(ME_KEY, 'done')
  sending = false
}

let started = false
export function startPlayerCount(): void {
  if (started || !SERVER_URL) return
  started = true
  if (read(ME_KEY) === 'due') void countMe()
  else void ask('GET')
  useGameStore.subscribe((s, prev) => {
    if (s.phase === prev.phase) return
    // Automated test browsers are not people.
    if (s.phase === 'match' && read(ME_KEY) === null && !navigator.webdriver) write(ME_KEY, 'due')
    void countMe() // also retries when coming back to the menu
  })
}
