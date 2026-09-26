import { NestFactory } from '@nestjs/core'
import { AppModule } from '../src/app.module'
import { Logger } from '@nestjs/common'
import { IntradayBackfillService } from '../src/ingestion/intraday-backfill.service'

async function seed() {
  const logger = new Logger('IntradaySeeder')
  logger.log('Bootstrapping application context for Intraday Backfill...')

  const app = await NestFactory.createApplicationContext(AppModule)
  const backfillService = app.get(IntradayBackfillService)

  const tickers = ['AAPL', 'NVDA', 'TSLA', 'MSFT']
  
  // Last 3 days to respect Massive API free tier constraints (typically limiting deep minute history)
  const today = new Date()
  const threeDaysAgo = new Date(today)
  threeDaysAgo.setDate(today.getDate() - 3)
  
  const fromDate = threeDaysAgo.toISOString().split('T')[0]
  const toDate = today.toISOString().split('T')[0]

  logger.log(`Downloading minute-wise historical data for ${tickers.join(', ')} from ${fromDate} to ${toDate}...`)

  try {
    await backfillService.runIntradayBackfill(tickers, fromDate, toDate)
    logger.log('Successfully completed minute-wise historical data download.')
  } catch (err: any) {
    logger.error('Failed to download minute-wise historical data:', err.message)
  }

  await app.close()
}

seed().catch(err => {
  console.error(err)
  process.exit(1)
})
