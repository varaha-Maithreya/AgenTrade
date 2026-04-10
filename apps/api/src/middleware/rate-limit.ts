import { Injectable, CanActivate, ExecutionContext, Logger } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ConfigService } from '@nestjs/config'

/**
 * Rate limit guard — applies per-IP rate limiting.
 * Default: 100 requests per 60 seconds.
 * Override with @Throttle() on individual controllers/handlers.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name)
  private readonly limits: Map<string, { count: number; resetAt: number }> = new Map()
  private readonly windowMs: number
  private readonly maxRequests: number
  private readonly cleanupInterval: number

  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {
    this.windowMs = this.config.get<number>('RATE_LIMIT_WINDOW_MS', 60_000)
    this.maxRequests = this.config.get<number>('RATE_LIMIT_MAX_REQUESTS', 100)
    this.cleanupInterval = this.config.get<number>('RATE_LIMIT_CLEANUP_MS', 600_000)

    // Periodically clean stale entries
    setInterval(() => this.cleanup(), this.cleanupInterval)
  }

  canActivate(context: ExecutionContext): boolean {
    // Skip rate limiting for health checks
    const skipRateLimit = this.reflector.getAllAndOverride<boolean>('skip-rate-limit', [
      context.getHandler(),
      context.getClass(),
    ])
    if (skipRateLimit) return true

    const request = context.switchToHttp().getRequest()
    const ip = this.getIp(request)
    const now = Date.now()

    let record = this.limits.get(ip)

    if (!record || now > record.resetAt) {
      record = { count: 1, resetAt: now + this.windowMs }
      this.limits.set(ip, record)
      return true
    }

    record.count++

    if (record.count > this.maxRequests) {
      this.logger.warn(`Rate limit exceeded for IP ${ip} (${record.count}/${this.maxRequests})`)
      request.rateLimit = {
        limit: this.maxRequests,
        remaining: 0,
        resetAt: record.resetAt,
        exceeded: true,
      }
      return false
    }

    request.rateLimit = {
      limit: this.maxRequests,
      remaining: this.maxRequests - record.count,
      resetAt: record.resetAt,
      exceeded: false,
    }

    return true
  }

  private getIp(request: any): string {
    return (
      request.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
      request.headers['x-real-ip'] ||
      request.connection?.remoteAddress ||
      request.socket?.remoteAddress ||
      'unknown'
    )
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [ip, record] of this.limits.entries()) {
      if (now > record.resetAt) {
        this.limits.delete(ip)
      }
    }
  }
}

/**
 * Decorator to skip rate limiting on a controller or handler.
 */
export const SkipRateLimit = () =>
  (target: any, propertyKey?: string | symbol, descriptor?: any) => {
    if (propertyKey) {
      Reflect.defineMetadata('skip-rate-limit', true, descriptor.value)
    } else {
      Reflect.defineMetadata('skip-rate-limit', true, target)
    }
  }
