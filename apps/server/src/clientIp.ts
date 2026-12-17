/**
 * Works out which player address a request came from. Every per-IP limit depends on this being right:
 * too little trust and all players share the proxy's address, too much and clients can forge theirs.
 */
import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'

export interface ClientIpOptions {
  /** Lowercase header that the host's edge always overwrites (e.g. Cloudflare's cf-connecting-ip), or null. */
  header: string | null
  /** Trusted X-Forwarded-For hops, counted from the right (0 = ignore the header). */
  trustProxy: number
}

/** Where the address came from. `socket` behind a proxy means every player shares one address. */
export type IpSource = 'header' | 'forwarded' | 'socket'

export interface ClientIp {
  /** Rate-limit key. IPv6 is grouped by /64, because one customer normally controls a whole /64. */
  key: string
  source: IpSource
}

export function clientIp(req: Pick<IncomingMessage, 'headers' | 'socket'>, opts: ClientIpOptions): ClientIp {
  if (opts.header) {
    const v = req.headers[opts.header]
    if (typeof v === 'string' && isIP(v.trim())) return { key: ipKey(v.trim()), source: 'header' }
  }
  if (opts.trustProxy > 0) {
    const xff = req.headers['x-forwarded-for']
    const list = (Array.isArray(xff) ? xff.join(',') : (xff ?? '')).split(',').map((s) => s.trim())
    const ip = list[list.length - opts.trustProxy]
    if (ip && isIP(ip)) return { key: ipKey(ip), source: 'forwarded' }
  }
  return { key: ipKey(req.socket?.remoteAddress ?? ''), source: 'socket' }
}

/** IPv4 (also when mapped into IPv6) stays whole; IPv6 is reduced to its /64 network. */
export function ipKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]!
  if (isIP(ip) !== 6) return ip
  const [head = '', tail] = ip.split('%')[0]!.toLowerCase().split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  // An embedded IPv4 tail counts as two groups; only the first four groups matter here.
  const rightGroups = right.length + (right.at(-1)?.includes('.') ? 1 : 0)
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - rightGroups)
  const groups = [...left, ...Array<string>(zeros).fill('0'), ...right]
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64'
}
