import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn'],
  })

  app.enableCors({
    origin: ['http://localhost:3000'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  })

  if (process.env.SWAGGER_ENABLED !== 'false') {
    const config = new DocumentBuilder()
      .setTitle('GeoThread API')
      .setDescription('GeoThread quantitative analysis and portfolio management API')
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
  await app.listen(port)
  console.log(`GeoThread API running on http://localhost:${port}`)
}

bootstrap()