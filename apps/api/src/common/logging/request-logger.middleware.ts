import { Injectable, NestMiddleware } from '@nestjs/common'
import { Request, Response, NextFunction } from 'express'
import { StructuredLogger } from './logger.service'

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private logger = new StructuredLogger('RequestLogger')

  use(req: Request, res: Response, next: NextFunction): void {
    const { method, originalUrl, ip } = req
    const start = Date.now()

    const requestId = (req['correlationId'] as string) || (req.headers['x-request-id'] as string | undefined)

    this.logger.log(`${method} ${originalUrl}`, {
      method,
      path: originalUrl,
      ip,
      requestId,
    })

    const originalEnd = res.end

    res.end = function (this: Response, ...args: unknown[]): ReturnType<typeof res.end> {
      const duration = Date.now() - start
      const statusCode = res.statusCode

      const logEntry: Record<string, unknown> = {
        method,
        path: originalUrl,
        statusCode,
        duration,
        ip,
      }

      if (requestId) {
        logEntry.requestId = requestId
      }

      if (statusCode >= 500) {
        new StructuredLogger('RequestLogger').error(
          `${method} ${originalUrl} ${statusCode} - ${duration}ms`,
          logEntry,
        )
      } else if (statusCode >= 400) {
        new StructuredLogger('RequestLogger').warn(
          `${method} ${originalUrl} ${statusCode} - ${duration}ms`,
          logEntry,
        )
      } else {
        new StructuredLogger('RequestLogger').log(
          `${method} ${originalUrl} ${statusCode} - ${duration}ms`,
          logEntry,
        )
      }

      return originalEnd.apply(this, args)
    }

    next()
  }
}
