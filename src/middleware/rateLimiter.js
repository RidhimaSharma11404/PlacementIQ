export class SlidingWindowRateLimiter {
  constructor({ maxRequests = 120, windowMs = 60000, nowFn = Date.now } = {}) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.nowFn = nowFn;
    this.buckets = new Map();
    this.lastPrune = nowFn();
  }

  check(key) {
    const now = this.nowFn();
    const cutoff = now - this.windowMs;
    if (now - this.lastPrune > this.windowMs) {
      for (const [k, list] of this.buckets.entries()) {
        while (list.length > 0 && list[0] <= cutoff) list.shift();
        if (list.length === 0) this.buckets.delete(k);
      }
      this.lastPrune = now;
    }

    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    while (list.length > 0 && list[0] <= cutoff) list.shift();

    if (list.length >= this.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((list[0] + this.windowMs - now) / 1000));
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAt: Math.ceil((list[0] + this.windowMs) / 1000),
        retryAfterSec,
      };
    }

    list.push(now);
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - list.length),
      resetAt: Math.ceil((list[0] + this.windowMs) / 1000),
      retryAfterSec: 0,
    };
  }
}
