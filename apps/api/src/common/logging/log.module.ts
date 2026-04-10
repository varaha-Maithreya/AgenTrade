import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common'
import { StructuredLogger } from './logger.service'
import { RequestLoggerMiddleware } from './request-logger.middleware'
import { SlowQueryInterceptor } from './slow-query.interceptor'

@Module({
  providers: [StructuredLogger, SlowQueryInterceptor],
  exports: [StructuredLogger, SlowQueryInterceptor],
})
export class LoggingModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggerMiddleware).forRoutes('*')
  }
}
