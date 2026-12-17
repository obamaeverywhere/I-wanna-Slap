/** Server configuration from environment variables (see docs/systems/server.md). */
import { RECONNECT_GRACE_SECONDS } from '@slap/shared'
import type { PlayerCountStore } from './playerCount'

export const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://localhost:4173', 'https://obamaeverywhere.github.io']

export interface ServerConfig {
  port: number
  /** CORS / Origin allowlist (exact origins, no trailing slash). */
  origins: string[]
  graceSeconds: number
  idleTtlSeconds: number
  /** Room create/join/resume attempts allowed per IP per minute. */
  roomAttemptsPerMinute: number
  /** Number of trusted reverse proxies in front of the server (0 = use the socket address). */
  trustProxy: number
  /** Header holding the real client IP, set by the host's edge (null = not used). */
  clientIpHeader: string | null
  maxRooms: number
  /** Open connections allowed in total and per client IP. */
  maxConnections: number
  maxConnectionsPerIp: number
  /** Where the number of players is kept (null = not set up, so the menu shows no number). */
  playerCountStore: PlayerCountStore | null
}

function int(v: string | undefined, fallback: number, min: number, max: number): number {
  if (v === undefined || v.trim() === '') return fallback
  const n = Number(v)
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`invalid integer config value: ${v}`)
  return n
}

export function parseOrigins(v: string | undefined): string[] {
  if (v === undefined || v.trim() === '') return [...DEFAULT_ORIGINS]
  return v
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
}

function playerCountStore(env: NodeJS.ProcessEnv): PlayerCountStore | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim()
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim()
  if (!url && !token) return null
  if (!token || !url?.startsWith('https://')) {
    console.warn('[slap-server] player count is off: UPSTASH_REDIS_REST_URL (https://...) and UPSTASH_REDIS_REST_TOKEN are both needed')
    return null
  }
  return { url, token }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: int(env.PORT, 3001, 0, 65535),
    origins: parseOrigins(env.CLIENT_ORIGINS),
    graceSeconds: int(env.RECONNECT_GRACE_SECONDS, RECONNECT_GRACE_SECONDS, 1, 3600),
    idleTtlSeconds: int(env.ROOM_IDLE_TTL_SECONDS, 30 * 60, 10, 24 * 3600),
    roomAttemptsPerMinute: int(env.ROOM_ATTEMPTS_PER_MINUTE, 10, 1, 10_000),
    trustProxy: int(env.TRUST_PROXY, 0, 0, 10),
    // Render sits behind Cloudflare, which always overwrites this header, so players cannot forge it.
    // Render's own X-Forwarded-For ends with a proxy address, which would lump all players together.
    clientIpHeader: env.CLIENT_IP_HEADER?.trim().toLowerCase() || (env.RENDER === 'true' ? 'cf-connecting-ip' : null),
    maxRooms: int(env.MAX_ROOMS, 300, 1, 1_000_000),
    maxConnections: int(env.MAX_CONNECTIONS, 600, 2, 1_000_000),
    maxConnectionsPerIp: int(env.MAX_CONNECTIONS_PER_IP, 30, 2, 1_000_000),
    playerCountStore: playerCountStore(env),
  }
}
