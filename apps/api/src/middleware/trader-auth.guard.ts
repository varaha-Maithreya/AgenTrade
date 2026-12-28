import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHash, timingSafeEqual } from 'crypto'

const digest = (v: string) => createHash('sha256').update(v).digest()

/**
 * TraderAuthGuard ensures that requests are authenticated via the
 * X-TRADER-KEY header (the web proxy adds it server-side).
 * 
 * Designed for professional terminal security where high performance is required
 * without the overhead of full JWT session management.
 */
@Injectable()
export class TraderAuthGuard implements CanActivate {
  constructor(private config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest()
    
    // 1. Skip auth for health checks and OPTIONS preflight
    if (request.url === '/health' || request.url === '/api/health') {
      return true
    }
    if (request.method === 'OPTIONS') {
      return true
    }

    const traderKey = this.config.get<string>('TRADER_API_KEY')

    // If no key is configured, we default to protected mode (deny all) 
    // unless it's a development environment
    if (!traderKey) {
      if (process.env.NODE_ENV === 'development') return true
      throw new UnauthorizedException('TRADER_API_KEY not configured on server')
    }

    const providedKey = request.headers['x-trader-key']

    // Constant-time comparison so the key can't be guessed byte by byte
    if (typeof providedKey === 'string' && timingSafeEqual(digest(providedKey), digest(traderKey))) {
      return true
    }

    throw new UnauthorizedException('Invalid or missing X-TRADER-KEY')
  }
}
