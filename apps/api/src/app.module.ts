import { Module } from '@nestjs/common'
import { APP_GUARD, APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'
import { BullModule } from '@nestjs/bullmq'
import { PrismaService } from './prisma/prisma.service'
import { IngestionModule } from './ingestion/ingestion.module'
import { IngestionService } from './ingestion/ingestion.service'
import { seedSectors } from './config/sectors.seed'
import { OverviewModule } from './overview/overview.module'
import { SignalsModule } from './signals/signals.module'
import { RulesModule } from './signals/rules/rules.module'
import { PortfolioModule } from './portfolio/portfolio.module'
import { NewsModule } from './news/news.module'
import { WatchlistModule } from './watchlist/watchlist.module'
import { PriceModule }       from './prices/price.module'
import { TechnicalModule }   from './technical/technical.module'
import { FundamentalModule } from './fundamentals/fundamental.module'
import { MultiFactorModule } from './multifactor/multifactor.module'
import { AnalysisModule }    from './analysis/analysis.module'
import { CausalModule } from './causal/causal.module'
import { InsiderModule } from './insider/insider.module'
import { EntryExitModule } from './entryexit/entryexit.module'
import { QuantModule } from './quant/quant.module'
import { StreamModule } from './stream/stream.module'
import { ChatModule } from './chat/chat.module'
import { SearchModule } from './search/search.module'
import { OrchestratorModule } from './orchestrator/orchestrator.module'
import { LearningModule } from './learning/learning.module'
import { RiskModule } from './risk/risk.module'
import { HealthModule } from './health/health.module'
import { RateLimitGuard } from './middleware/rate-limit'
import { GlobalExceptionFilter } from './common/filters/global-exception.filter'
import { SecEdgarModule } from './ingestion/sources/sec-edgar/sec-edgar.module'
import { FredModule } from './ingestion/sources/fred/fred.module'
import { EarningsModule } from './ingestion/sources/earnings/earnings.module'
import { DividendsModule } from './ingestion/sources/dividends/dividends.module'
import { IPOModule } from './ingestion/sources/ipo/ipo.module'
import { YahooEarningsModule } from './ingestion/sources/yahoo-earnings/yahoo-earnings.module'
import { OptionsFlowModule } from './ingestion/sources/options-flow/options-flow.module'
import { DarkPoolModule } from './ingestion/sources/darkpool/darkpool.module'
import { CryptoModule } from './ingestion/sources/crypto/crypto.module'
import { NlpModule } from './nlp/nlp.module'
import { LoggingModule } from './common/logging/log.module'
import { SlowQueryInterceptor } from './common/logging/slow-query.interceptor'
import { MetricsModule } from './common/metrics/metrics.module'
import { MetricsService } from './common/metrics/metrics.service'

import { LlmModule } from './llm/llm.module'
import { ScreenerModule } from './screener/screener.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),

    BullModule.forRootAsync({
  imports: [ConfigModule],
  useFactory: (config: ConfigService) => {
    const redisUrl = config.get<string>('REDIS_URL') || 'redis://localhost:6379'
    const url = new URL(redisUrl)
    return {
      connection: {
        host: url.hostname,
        port: parseInt(url.port || '6379', 10),
      },
    }
  },
  inject: [ConfigService],
}),

    IngestionModule,
    OverviewModule,
    SignalsModule,
    RulesModule,
    PortfolioModule,
    NewsModule,
    WatchlistModule,
    PriceModule,
    TechnicalModule,
    FundamentalModule,
    MultiFactorModule,
    AnalysisModule,
    CausalModule,
    InsiderModule,
    EntryExitModule,
    QuantModule,
    StreamModule,
    ChatModule,
    SearchModule,
    OrchestratorModule,
    LearningModule,
    RiskModule,
    HealthModule,
    SecEdgarModule,
    FredModule,
    EarningsModule,
    DividendsModule,
    IPOModule,
    YahooEarningsModule,
    OptionsFlowModule,
    DarkPoolModule,
    CryptoModule,
    NlpModule,
    LoggingModule,
    MetricsModule,
    LlmModule,
    ScreenerModule,
  ],
  providers: [
    PrismaService,
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: SlowQueryInterceptor },
  ],
})
export class AppModule {
  constructor(
    private prisma: PrismaService,
    private ingestionService: IngestionService,
  ) {}

  async onModuleInit() {
    // Seed sectors and companies on first startup
    await seedSectors(this.prisma)

    // Run first ingestion immediately
    console.log('Running initial ingestion cycle...')
    await this.ingestionService.runIngestionCycle()
  }
}