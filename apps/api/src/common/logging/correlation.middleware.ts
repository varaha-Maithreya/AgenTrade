import { Injectable, NestMiddleware } from '@nestjs/common'
import { Request, Response, NextFunction } from 'express'
import { v4 as uuidv4 } from 'uuid'

@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const correlationId = req.headers['x-request-id'] || req.headers['x-correlation-id'] || uuidv4()
    
    // Store in request for downstream use
    req['correlationId'] = correlationId
    
    // Ensure it's in the response headers
    res.setHeader('x-request-id', correlationId)
    
    next()
  }
}
