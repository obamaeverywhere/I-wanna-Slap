/**
 * How many people have played, for the number on the menu. Kept in a small Redis store reached over HTTPS
 * (Upstash), because the free host forgets everything whenever the server restarts. Only the total is
 * stored: no names, addresses or ids.
 */
export interface PlayerCount {
  /** Current total, or null when it is not known (store unreachable). */
  get(): Promise<number | null>
  /** Counts one more player. Returns the new total, or null if it could not be saved. */
  add(): Promise<number | null>
}

export interface PlayerCountStore {
  url: string
  token: string
}

const KEY = 'players'
const TIMEOUT_MS = 5000
/** After a failed read, wait this long before asking the store again. */
const RETRY_MS = 30_000

export function createPlayerCount(store: PlayerCountStore, log: (m: string) => void, fetcher: typeof fetch = fetch): PlayerCount {
  let total: number | null = null
  let reading: Promise<number | null> | null = null
  let retryAt = 0

  async function run(...command: string[]): Promise<number | null> {
    try {
      const res = await fetcher(store.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${store.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (!res.ok) throw new Error(`status ${res.status}`)
      const n = Number(((await res.json()) as { result?: unknown }).result ?? 0)
      if (!Number.isSafeInteger(n) || n < 0) throw new Error('unexpected reply')
      // Replies can arrive out of order; the total only ever grows.
      total = Math.max(total ?? 0, n)
      return total
    } catch (err) {
      log(`player count ${command[0]} failed: ${err instanceof Error ? err.message : 'unknown'}`)
      return null
    }
  }

  return {
    get() {
      if (total !== null || Date.now() < retryAt) return Promise.resolve(total)
      reading ??= run('GET', KEY).then((n) => {
        reading = null
        if (n === null) retryAt = Date.now() + RETRY_MS
        return n
      })
      return reading
    },
    add: () => run('INCR', KEY),
  }
}
