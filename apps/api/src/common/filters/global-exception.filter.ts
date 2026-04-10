import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common'
import { Request, Response } from 'express'

interface ErrorResponse {
  statusCode: number
  error: string
  message: string | string[]
  timestamp: string
  path: string
  requestId?: string
}

/**
 * Global exception filter that standardizes all error responses.
 * Catches HttpException, ValidationException, and any unhandled errors.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name)

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse<Response>()
    const request = ctx.getRequest<Request>()

    let statusCode: number
    let error: string
    let message: string | string[]

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus()
      const body = exception.getResponse()

      if (typeof body === 'string') {
        error = body
        message = body
      } else if (typeof body === 'object' && body !== null) {
        error = (body as any).error || HttpStatus[statusCode]
        message = (body as any).message || (body as any).error || 'An error occurred'
      } else {
        error = HttpStatus[statusCode]
        message = 'An error occurred'
      }
    } else if (exception instanceof Error) {
      statusCode = HttpStatus.INTERNAL_SERVER_ERROR
      error = 'Internal Server Error'
      message = process.env.NODE_ENV === 'production' ? 'An unexpected error occurred' : exception.message
      this.logger.error(`Unhandled exception: ${exception.message}`, exception.stack)
    } else {
      statusCode = HttpStatus.INTERNAL_SERVER_ERROR
      error = 'Internal Server Error'
      message = 'An unexpected error occurred'
      this.logger.error(`Unknown exception: ${JSON.stringify(exception)}`)
    }

    const errorResponse: ErrorResponse = {
      statusCode,
      error,
      message,
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId: request.headers['x-request-id'] as string | undefined,
    }

    response.status(statusCode).json(errorResponse)
  }
}

/**
 * Helper to create a standardized error response.
 */
export function createErrorResponse(
  statusCode: number,
  error: string,
  message: string | string[],
  path?: string,
): ErrorResponse {
  return {
    statusCode,
    error,
    message,
    timestamp: new Date().toISOString(),
    path: path || '',
  }
}

/**
 * Custom exception for business logic errors.
 */
export class BusinessException extends HttpException {
  constructor(message: string | string[], statusCode: number = HttpStatus.BAD_REQUEST) {
    const error = HttpStatus[statusCode]
    super({ statusCode, error, message }, statusCode)
  }
}
