import { Module, Logger, MiddlewareConsumer } from '@nestjs/common'
import { APP_GUARD, APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { DataSourceModule } from './data-sources/data-source.module'
import { ScheduleModule } from '@nestjs/schedule'
import { BullModule } from '@nestjs/bullmq'
import { PrismaService } from './prisma/prisma.service'
import { PrismaModule } from './prisma/prisma.module'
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
import { FundamentalController } from './fundamentals/fundamental.controller'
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
import { TraderAuthGuard } from './middleware/trader-auth.guard'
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
import { LlmModule } from './llm/llm.module'
import { ScreenerModule } from './screener/screener.module'
import { AutomatonModule } from './automaton/automaton.module'
import { FmpModule } from './fmp/fmp.module'
import { SectorSyncModule } from './sector-sync/sector-sync.module'
import { SectorSyncService } from './sector-sync/sector-sync.service'
import { CorrelationInterceptor } from './common/correlation.interceptor'
import { CorrelationMiddleware } from './common/logging/correlation.middleware'
import { Neo4jModule } from './neo4j/neo4j.module'
import { KnowledgeModule } from './knowledge/knowledge.module'
import { AuthModule } from './auth/auth.module'
import { SwarmCoordinatorService } from './agents/swarm-coordinator.service'
import { TradingLoopWorker } from './workers/trading-loop.worker'
import { PaperAccountService } from './trading/paper-account.service'
import { TradingController } from './trading/trading.controller'
import { BucketsModule } from './buckets/buckets.module'
import { ResearchModule } from './research/research.module'
import { redisConnectionFromConfig } from './common/redis-connection'

@Module({
  imports: [
    Neo4jModule,
    KnowledgeModule,
    AuthModule,
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),

    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => {
        return { connection: redisConnectionFromConfig(config) }
      },
      inject: [ConfigService],
    }),

    PrismaModule,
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
    AutomatonModule,
    FmpModule,
    SectorSyncModule,
    DataSourceModule,
    BucketsModule,
    ResearchModule,
  ],
  controllers: [FundamentalController, TradingController],
  providers: [
    { provide: APP_GUARD, useClass: TraderAuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: SlowQueryInterceptor },
    { provide: APP_INTERCEPTOR, useClass: CorrelationInterceptor },
    SwarmCoordinatorService,
    PaperAccountService,
    TradingLoopWorker,
  ],
})
export class AppModule {
  private readonly logger = new Logger(AppModule.name)

  constructor(
    private prisma: PrismaService,
    private ingestionService: IngestionService,
    private sectorSync: SectorSyncService,
  ) {}

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationMiddleware).forRoutes('*')
  }

  async onModuleInit() {
    await seedSectors(this.prisma)

    // Sync sector companies from FMP on first boot (when DB is empty after a fresh seed)
    const companyCount = await this.prisma.company.count()
    if (companyCount === 0) {
      this.logger.log('No companies in DB — triggering initial FMP sector company sync...')
      setImmediate(() => {
        this.sectorSync.syncAll().catch(err =>
          this.logger.error('Initial sector sync failed:', err?.message ?? err),
        )
      })
    }

    // Run initial ingestion in background — do NOT await, it blocks API liveness
    // The scheduler will re-run every 30 min; this just primes the cache on first boot
    this.logger.log('Scheduling background initial ingestion cycle...')
    setImmediate(() => {
      this.ingestionService.runIngestionCycle().catch(err =>
        this.logger.error('Initial ingestion failed:', err?.message ?? err),
      )
    })
  }
}
