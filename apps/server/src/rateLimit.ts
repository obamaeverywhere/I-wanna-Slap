/**
 * Token-bucket rate limiting with an injectable clock (milliseconds).
 * Used for per-seat intent limits, per-IP room attempt limits and per-socket event floods.
 */

export type Clock = () => number

export class TokenBucket {
  private tokens: number
  private last: number

  constructor(
    private readonly capacity: number,
    /** Tokens added per second. */
    private readonly refillPerSecond: number,
    private readonly now: Clock,
  ) {
    this.tokens = capacity
    this.last = now()
  }

  /** Consumes one token if available. */
  take(): boolean {
    this.refill()
    if (this.tokens >= 1) {
      this.tokens -= 1
      return true
    }
    return false
  }

  /** True when the bucket is full again (nothing to remember for this key). */
  isFull(): boolean {
    this.refill()
    return this.tokens >= this.capacity
  }

  private refill(): void {
    const t = this.now()
    const elapsed = Math.max(0, t - this.last) / 1000
    this.last = t
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond)
  }
}

/** One bucket per key (e.g. client IP). Full buckets are pruned so the map cannot grow forever. */
export class KeyedRateLimiter {
  private readonly buckets = new Map<string, TokenBucket>()

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
    private readonly now: Clock,
    private readonly maxKeys = 50_000,
  ) {}

  take(key: string): boolean {
    let b = this.buckets.get(key)
    if (!b) {
      if (this.buckets.size >= this.maxKeys) this.prune()
      // Under a key-flood that the prune could not relieve, fail closed.
      if (this.buckets.size >= this.maxKeys) return false
      b = new TokenBucket(this.capacity, this.refillPerSecond, this.now)
      this.buckets.set(key, b)
    }
    return b.take()
  }

  prune(): void {
    for (const [k, b] of this.buckets) if (b.isFull()) this.buckets.delete(k)
  }

  get size(): number {
    return this.buckets.size
  }
}
