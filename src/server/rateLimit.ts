import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from './auth.ts';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(windowMs: number, maxRequests: number) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;

    this.cleanupTimer = setInterval(() => this.prune(), Math.max(windowMs, 60_000));
    this.cleanupTimer.unref?.();
  }

  consume(key: string, now = Date.now()): RateLimitResult {
    const windowStart = now - this.windowMs;
    const timestamps = (this.buckets.get(key) || []).filter(ts => ts > windowStart);

    if (timestamps.length >= this.maxRequests) {
      const oldestInWindow = timestamps[0];
      const retryAfterMs = Math.max(1000, oldestInWindow + this.windowMs - now);
      this.buckets.set(key, timestamps);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
      retryAfterSec: 0,
    };
  }

  private prune(now = Date.now()): void {
    const windowStart = now - this.windowMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const active = timestamps.filter(ts => ts > windowStart);
      if (active.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, active);
      }
    }
  }
}

export function createRateLimitMiddleware(
  limiter: SlidingWindowRateLimiter,
  errorMessage = 'Rate limit exceeded. Please wait before sending another request.'
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const userKey = req.authUser?.uid ? `uid:${req.authUser.uid}` : `ip:${req.ip || 'unknown'}`;
    const result = limiter.consume(userKey);

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: `${errorMessage} Retry in ${result.retryAfterSec}s.`,
        code: 'RATE_LIMITED',
        retryAfterSec: result.retryAfterSec,
      });
      return;
    }

    next();
  };
}
