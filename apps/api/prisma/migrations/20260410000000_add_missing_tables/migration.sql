-- AlterTable
ALTER TABLE "Article" ADD COLUMN "fetchedFrom" TEXT NOT NULL DEFAULT 'newsapi';

-- CreateTable
CREATE TABLE "MultiFactorScore" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "newsScore" DOUBLE PRECISION NOT NULL,
    "technicalScore" DOUBLE PRECISION NOT NULL,
    "volumeScore" DOUBLE PRECISION NOT NULL,
    "candleScore" DOUBLE PRECISION NOT NULL,
    "valuationScore" DOUBLE PRECISION NOT NULL,
    "finalScore" DOUBLE PRECISION NOT NULL,
    "finalLabel" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "explanation" TEXT NOT NULL,
    "conflictingFactors" TEXT,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MultiFactorScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BacktestRun" (
    "id" TEXT NOT NULL,
    "strategy" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "initialCapital" DOUBLE PRECISION NOT NULL,
    "finalCapital" DOUBLE PRECISION NOT NULL,
    "totalReturn" DOUBLE PRECISION NOT NULL,
    "cagr" DOUBLE PRECISION NOT NULL,
    "sharpeRatio" DOUBLE PRECISION,
    "maxDrawdown" DOUBLE PRECISION NOT NULL,
    "winRate" DOUBLE PRECISION NOT NULL,
    "profitFactor" DOUBLE PRECISION,
    "totalTrades" INTEGER NOT NULL,
    "winningTrades" INTEGER NOT NULL,
    "losingTrades" INTEGER NOT NULL,
    "avgHoldDays" DOUBLE PRECISION,
    "trades" TEXT NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BacktestRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EconomicIndicator" (
    "id" TEXT NOT NULL,
    "series" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "units" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "change" DOUBLE PRECISION,
    "changePct" DOUBLE PRECISION,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EconomicIndicator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EarningsEvent" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "companyName" TEXT,
    "reportDate" TIMESTAMP(3) NOT NULL,
    "fiscalQuarter" TEXT,
    "fiscalYear" INTEGER,
    "epsEstimate" DOUBLE PRECISION,
    "epsActual" DOUBLE PRECISION,
    "revenueEstimate" DOUBLE PRECISION,
    "revenueActual" DOUBLE PRECISION,
    "surprisePct" DOUBLE PRECISION,
    "reported" BOOLEAN NOT NULL DEFAULT false,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EarningsEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DividendEvent" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "exDate" TIMESTAMP(3) NOT NULL,
    "recordDate" TIMESTAMP(3),
    "declaredDate" TIMESTAMP(3),
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "frequency" TEXT,
    "annualYield" DOUBLE PRECISION,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DividendEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IPOEvent" (
    "id" TEXT NOT NULL,
    "ticker" TEXT,
    "companyName" TEXT NOT NULL,
    "expectedDate" TIMESTAMP(3) NOT NULL,
    "priceRangeLow" DOUBLE PRECISION,
    "priceRangeHigh" DOUBLE PRECISION,
    "shares" DOUBLE PRECISION,
    "exchange" TEXT,
    "status" TEXT NOT NULL DEFAULT 'upcoming',
    "industry" TEXT,
    "description" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IPOEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertRule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ticker" TEXT,
    "ruleType" TEXT NOT NULL,
    "threshold" DOUBLE PRECISION NOT NULL,
    "ticker2" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "cooldownMin" INTEGER NOT NULL DEFAULT 60,
    "lastTriggered" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignalLearning" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "categoryValue" TEXT NOT NULL,
    "priorAccuracy" DOUBLE PRECISION NOT NULL,
    "posteriorAccuracy" DOUBLE PRECISION NOT NULL,
    "totalObservations" INTEGER NOT NULL,
    "correctPredictions" INTEGER NOT NULL,
    "lastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentWeight" DOUBLE PRECISION NOT NULL,
    "suggestedWeight" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "SignalLearning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleEmbedding" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "embedding" TEXT NOT NULL,
    "model" TEXT NOT NULL DEFAULT 'nomic-embed-text',
    "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleEmbedding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SearchQuery" (
    "id" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "resultsCount" INTEGER NOT NULL,
    "results" TEXT NOT NULL,
    "searchType" TEXT NOT NULL,
    "ticker" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchQuery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleSummary" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "keyPoints" TEXT NOT NULL,
    "sentiment" TEXT,
    "impact" TEXT,
    "model" TEXT NOT NULL DEFAULT 'mistral',
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptionsSnapshot" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "strike" DOUBLE PRECISION NOT NULL,
    "expiry" TIMESTAMP(3) NOT NULL,
    "type" TEXT NOT NULL,
    "bid" DOUBLE PRECISION,
    "ask" DOUBLE PRECISION,
    "last" DOUBLE PRECISION,
    "volume" INTEGER,
    "openInterest" INTEGER,
    "impliedVol" DOUBLE PRECISION,
    "delta" DOUBLE PRECISION,
    "gamma" DOUBLE PRECISION,
    "theta" DOUBLE PRECISION,
    "vega" DOUBLE PRECISION,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OptionsSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DarkPoolActivity" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "darkPoolVolume" DOUBLE PRECISION,
    "totalVolume" DOUBLE PRECISION,
    "darkPoolPct" DOUBLE PRECISION,
    "shortInterest" DOUBLE PRECISION,
    "shortRatio" DOUBLE PRECISION,
    "daysTocover" DOUBLE PRECISION,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DarkPoolActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CryptoPrice" (
    "id" TEXT NOT NULL,
    "coinId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "marketCap" DOUBLE PRECISION,
    "volume24h" DOUBLE PRECISION,
    "priceChange24h" DOUBLE PRECISION,
    "priceChange7d" DOUBLE PRECISION,
    "ath" DOUBLE PRECISION,
    "athDate" TIMESTAMP(3),
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CryptoPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityLink" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityName" TEXT NOT NULL,
    "entityId" TEXT,
    "confidence" DOUBLE PRECISION NOT NULL,
    "position" INTEGER NOT NULL,
    "length" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntityLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleTopic" (
    "id" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keywords" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelBenchmark" (
    "id" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "latencyMs" DOUBLE PRECISION NOT NULL,
    "tokensPerSec" DOUBLE PRECISION,
    "memoryMB" DOUBLE PRECISION,
    "score" DOUBLE PRECISION NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModelBenchmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentReflection" (
    "id" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "strengths" TEXT NOT NULL,
    "weaknesses" TEXT NOT NULL,
    "improvements" TEXT NOT NULL,
    "retried" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentReflection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MultiFactorScore_ticker_idx" ON "MultiFactorScore"("ticker");
CREATE INDEX "MultiFactorScore_finalLabel_idx" ON "MultiFactorScore"("finalLabel");
CREATE INDEX "MultiFactorScore_computedAt_idx" ON "MultiFactorScore"("computedAt");

-- CreateIndex
CREATE INDEX "BacktestRun_strategy_idx" ON "BacktestRun"("strategy");
CREATE INDEX "BacktestRun_ticker_idx" ON "BacktestRun"("ticker");
CREATE INDEX "BacktestRun_runAt_idx" ON "BacktestRun"("runAt");

-- CreateIndex
CREATE INDEX "EconomicIndicator_series_idx" ON "EconomicIndicator"("series");
CREATE INDEX "EconomicIndicator_date_idx" ON "EconomicIndicator"("date");
CREATE UNIQUE INDEX "EconomicIndicator_series_date_key" ON "EconomicIndicator"("series", "date");

-- CreateIndex
CREATE INDEX "EarningsEvent_ticker_idx" ON "EarningsEvent"("ticker");
CREATE INDEX "EarningsEvent_reportDate_idx" ON "EarningsEvent"("reportDate");
CREATE UNIQUE INDEX "EarningsEvent_ticker_reportDate_key" ON "EarningsEvent"("ticker", "reportDate");

-- CreateIndex
CREATE INDEX "DividendEvent_ticker_idx" ON "DividendEvent"("ticker");
CREATE INDEX "DividendEvent_paymentDate_idx" ON "DividendEvent"("paymentDate");
CREATE INDEX "DividendEvent_exDate_idx" ON "DividendEvent"("exDate");
CREATE UNIQUE INDEX "DividendEvent_ticker_paymentDate_amount_key" ON "DividendEvent"("ticker", "paymentDate", "amount");

-- CreateIndex
CREATE INDEX "IPOEvent_expectedDate_idx" ON "IPOEvent"("expectedDate");
CREATE INDEX "IPOEvent_status_idx" ON "IPOEvent"("status");
CREATE UNIQUE INDEX "IPOEvent_companyName_expectedDate_key" ON "IPOEvent"("companyName", "expectedDate");

-- CreateIndex
CREATE INDEX "AlertRule_ticker_idx" ON "AlertRule"("ticker");
CREATE INDEX "AlertRule_isActive_idx" ON "AlertRule"("isActive");

-- CreateIndex
CREATE INDEX "SignalLearning_category_idx" ON "SignalLearning"("category");
CREATE UNIQUE INDEX "SignalLearning_category_categoryValue_key" ON "SignalLearning"("category", "categoryValue");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleEmbedding_articleId_key" ON "ArticleEmbedding"("articleId");
CREATE INDEX "ArticleEmbedding_articleId_idx" ON "ArticleEmbedding"("articleId");

-- CreateIndex
CREATE INDEX "SearchQuery_query_idx" ON "SearchQuery"("query");
CREATE INDEX "SearchQuery_createdAt_idx" ON "SearchQuery"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleSummary_articleId_key" ON "ArticleSummary"("articleId");
CREATE INDEX "ArticleSummary_articleId_idx" ON "ArticleSummary"("articleId");
CREATE INDEX "ArticleSummary_generatedAt_idx" ON "ArticleSummary"("generatedAt");

-- CreateIndex
CREATE INDEX "OptionsSnapshot_ticker_idx" ON "OptionsSnapshot"("ticker");
CREATE INDEX "OptionsSnapshot_expiry_idx" ON "OptionsSnapshot"("expiry");
CREATE UNIQUE INDEX "OptionsSnapshot_ticker_strike_expiry_type_key" ON "OptionsSnapshot"("ticker", "strike", "expiry", "type");

-- CreateIndex
CREATE INDEX "DarkPoolActivity_ticker_idx" ON "DarkPoolActivity"("ticker");
CREATE INDEX "DarkPoolActivity_date_idx" ON "DarkPoolActivity"("date");
CREATE UNIQUE INDEX "DarkPoolActivity_ticker_date_key" ON "DarkPoolActivity"("ticker", "date");

-- CreateIndex
CREATE INDEX "CryptoPrice_coinId_idx" ON "CryptoPrice"("coinId");
CREATE INDEX "CryptoPrice_fetchedAt_idx" ON "CryptoPrice"("fetchedAt");
CREATE UNIQUE INDEX "CryptoPrice_coinId_fetchedAt_key" ON "CryptoPrice"("coinId", "fetchedAt");

-- CreateIndex
CREATE INDEX "EntityLink_articleId_idx" ON "EntityLink"("articleId");
CREATE INDEX "EntityLink_entityType_idx" ON "EntityLink"("entityType");
CREATE INDEX "EntityLink_entityId_idx" ON "EntityLink"("entityId");

-- CreateIndex
CREATE INDEX "ArticleTopic_topicId_idx" ON "ArticleTopic"("topicId");
CREATE INDEX "ArticleTopic_articleId_idx" ON "ArticleTopic"("articleId");
CREATE UNIQUE INDEX "ArticleTopic_topicId_articleId_key" ON "ArticleTopic"("topicId", "articleId");

-- CreateIndex
CREATE INDEX "ModelBenchmark_model_idx" ON "ModelBenchmark"("model");
CREATE INDEX "ModelBenchmark_task_idx" ON "ModelBenchmark"("task");
CREATE INDEX "ModelBenchmark_runAt_idx" ON "ModelBenchmark"("runAt");

-- CreateIndex
CREATE INDEX "AgentReflection_score_idx" ON "AgentReflection"("score");
CREATE INDEX "AgentReflection_createdAt_idx" ON "AgentReflection"("createdAt");

-- AddForeignKey
ALTER TABLE "MultiFactorScore" ADD CONSTRAINT "MultiFactorScore_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleEmbedding" ADD CONSTRAINT "ArticleEmbedding_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleSummary" ADD CONSTRAINT "ArticleSummary_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityLink" ADD CONSTRAINT "EntityLink_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleTopic" ADD CONSTRAINT "ArticleTopic_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
