import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common'
import { Observable } from 'rxjs'
import { tap } from 'rxjs/operators'
import { StructuredLogger } from './logger.service'

const SLOW_QUERY_THRESHOLD_MS = 100

@Injectable()
export class SlowQueryInterceptor implements NestInterceptor {
  private logger = new StructuredLogger('SlowQuery')

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const start = Date.now()
    const request = context.switchToHttp().getRequest()
    const method = request?.method ?? 'UNKNOWN'
    const path = request?.url ?? 'UNKNOWN'

    return next.handle().pipe(
      tap(() => {
        const duration = Date.now() - start
        if (duration > SLOW_QUERY_THRESHOLD_MS) {
          this.logger.warn(`Slow query detected: ${method} ${path} took ${duration}ms`, {
            method,
            path,
            duration,
            threshold: SLOW_QUERY_THRESHOLD_MS,
          })
        }
      }),
    )
  }
}
