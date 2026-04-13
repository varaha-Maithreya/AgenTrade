import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common'
import { Observable } from 'rxjs'
import { v4 as uuidv4 } from 'uuid'

export const CORRELATION_ID_HEADER = 'x-request-id'

@Injectable()
export class CorrelationInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CorrelationInterceptor.name)

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest()
    
    let correlationId = request.headers[CORRELATION_ID_HEADER] as string
    
    if (!correlationId) {
      correlationId = uuidv4()
    }

    request.headers[CORRELATION_ID_HEADER] = correlationId
    
    const response = context.switchToHttp().getResponse()
    response.setHeader(CORRELATION_ID_HEADER, correlationId)

    this.logger.debug(`Request ${correlationId} - ${request.method} ${request.url}`)

    return next.handle()
  }
}