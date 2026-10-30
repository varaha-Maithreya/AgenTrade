import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { Logger } from '@nestjs/common'

async function bootstrap() {
  const logger = new Logger('Bootstrap')
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn'],
    rawBody: true,
  })

  // Allow CORS from configurable origins (comma-separated CORS_ORIGIN env var)
  // Defaults include localhost for local dev and http://web:3000 for Docker networking
  const rawOrigins = process.env.CORS_ORIGIN || 'http://localhost:3000,http://web:3000'
  const allowedOrigins = rawOrigins.split(',').map(o => o.trim()).filter(Boolean)
  // Only listed origins may make credentialed requests. Reflecting any origin
  // would let any website you visit call this API with your session cookie.
  app.enableCors({
    origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-TRADER-KEY', 'mcp-session-id', 'Accept', 'Last-Event-ID'],
    credentials: true,
  })

  if (process.env.SWAGGER_ENABLED !== 'false') {
    const config = new DocumentBuilder()
      .setTitle('AgenTrade API')
      .setDescription('AgenTrade quantitative analysis and portfolio management API')
      .setVersion('1.0')
      .addTag('health', 'Health check endpoints')
      .addTag('quant', 'Quantitative analysis endpoints')
      .addTag('news', 'Financial news endpoints')
      .addTag('search', 'Search endpoints')
      .build()
    const document = SwaggerModule.createDocument(app, config)
    SwaggerModule.setup('api/docs', app, document)
  }

  const port = process.env.API_PORT || 3001
  // Listen on localhost unless told otherwise. Docker sets API_HOST=0.0.0.0
  // inside the container and publishes the port on 127.0.0.1 only.
  const host = process.env.API_HOST || '127.0.0.1'
  await app.listen(port, host)
  logger.log(`AgenTrade API running on http://${host}:${port}`)
}

bootstrap()