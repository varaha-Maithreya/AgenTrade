-- CreateTable
CREATE TABLE "Sector" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sectorId" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'US',
    "exchange" TEXT NOT NULL DEFAULT 'NASDAQ',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "description" TEXT,
    "marketCap" DOUBLE PRECISION,
    "averageVolume" DOUBLE PRECISION,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortfolioHolding" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "quantity" DOUBLE PRECISION,
    "avgCost" DOUBLE PRECISION,
    "currentValue" DOUBLE PRECISION,
    "totalReturn" DOUBLE PRECISION,
    "dayChange" DOUBLE PRECISION,
    "notes" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortfolioHolding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockQuote" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "open" DOUBLE PRECISION,
    "high" DOUBLE PRECISION,
    "low" DOUBLE PRECISION,
    "prevClose" DOUBLE PRECISION,
    "change" DOUBLE PRECISION,
    "changePct" DOUBLE PRECISION,
    "volume" DOUBLE PRECISION,
    "avgVolume" DOUBLE PRECISION,
    "marketCap" DOUBLE PRECISION,
    "week52High" DOUBLE PRECISION,
    "week52Low" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'finnhub',
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isMarketOpen" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "StockQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceHistory" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "interval" TEXT NOT NULL DEFAULT '1d',
    "date" TIMESTAMP(3) NOT NULL,
    "open" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "close" DOUBLE PRECISION NOT NULL,
    "volume" DOUBLE PRECISION NOT NULL,
    "changeAmt" DOUBLE PRECISION,
    "changePct" DOUBLE PRECISION,
    "vwap" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'alphavantage',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceAlert" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "alertType" TEXT NOT NULL,
    "targetPrice" DOUBLE PRECISION,
    "changePctThreshold" DOUBLE PRECISION,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "triggeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Article" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "url" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL,
    "sourceReliability" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "country" TEXT,
    "contentHash" TEXT NOT NULL,
    "velocityCount" INTEGER NOT NULL DEFAULT 1,
    "velocityScore" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "fetchedFrom" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isProcessed" BOOLEAN NOT NULL DEFAULT false,
    "processingError" TEXT,
    "sentimentScore" DOUBLE PRECISION,
    "sentimentLabel" TEXT,
    "sentimentConf" DOUBLE PRECISION,
    "eventType" TEXT,
    "eventSeverity" TEXT,
    "eventRegion" TEXT,
    "noveltyScore" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Article_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleCompany" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "relevanceScore" DOUBLE PRECISION NOT NULL,
    "mentionCount" INTEGER NOT NULL DEFAULT 1,
    "inTitle" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Signal" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "label" TEXT NOT NULL,
    "sentimentComponent" DOUBLE PRECISION NOT NULL,
    "relevanceComponent" DOUBLE PRECISION NOT NULL,
    "sourceTrustComponent" DOUBLE PRECISION NOT NULL,
    "noveltyComponent" DOUBLE PRECISION NOT NULL,
    "velocityComponent" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "explanation" TEXT NOT NULL,
    "timeHorizon" TEXT NOT NULL DEFAULT 'short-term',
    "hasDivergence" BOOLEAN NOT NULL DEFAULT false,
    "divergenceType" TEXT,
    "divergenceReason" TEXT,
    "priceAtSignal" DOUBLE PRECISION,
    "priceChangePct" DOUBLE PRECISION,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Signal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignalHistory" (
    "id" TEXT NOT NULL,
    "signalId" TEXT NOT NULL,
    "priceAtSignal" DOUBLE PRECISION NOT NULL,
    "price7d" DOUBLE PRECISION,
    "price30d" DOUBLE PRECISION,
    "return7d" DOUBLE PRECISION,
    "return30d" DOUBLE PRECISION,
    "wasCorrect7d" BOOLEAN,
    "wasCorrect30d" BOOLEAN,
    "evaluatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignalHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SectorSignal" (
    "id" TEXT NOT NULL,
    "sectorId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "direction" TEXT NOT NULL,
    "articleCount" INTEGER NOT NULL DEFAULT 0,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SectorSignal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CausalChain" (
    "id" TEXT NOT NULL,
    "triggerArticleId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventSeverity" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "reasoningSteps" JSONB NOT NULL,
    "impactedSectors" JSONB NOT NULL,
    "topCompanies" JSONB NOT NULL,
    "portfolioOverlap" JSONB NOT NULL,
    "suggestions" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CausalChain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "signalId" TEXT,
    "ticker" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceFetchLog" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fetchType" TEXT NOT NULL,
    "tickersRequested" INTEGER NOT NULL DEFAULT 0,
    "tickersSucceeded" INTEGER NOT NULL DEFAULT 0,
    "tickersFailed" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',

    CONSTRAINT "PriceFetchLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IngestionLog" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "articlesFound" INTEGER NOT NULL DEFAULT 0,
    "articlesNew" INTEGER NOT NULL DEFAULT 0,
    "articlesFailed" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',

    CONSTRAINT "IngestionLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Sector_name_key" ON "Sector"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Sector_slug_key" ON "Sector"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Company_ticker_key" ON "Company"("ticker");

-- CreateIndex
CREATE UNIQUE INDEX "PortfolioHolding_companyId_key" ON "PortfolioHolding"("companyId");

-- CreateIndex
CREATE INDEX "StockQuote_ticker_idx" ON "StockQuote"("ticker");

-- CreateIndex
CREATE INDEX "StockQuote_fetchedAt_idx" ON "StockQuote"("fetchedAt");

-- CreateIndex
CREATE INDEX "PriceHistory_ticker_date_idx" ON "PriceHistory"("ticker", "date");

-- CreateIndex
CREATE INDEX "PriceHistory_date_idx" ON "PriceHistory"("date");

-- CreateIndex
CREATE UNIQUE INDEX "PriceHistory_ticker_date_interval_key" ON "PriceHistory"("ticker", "date", "interval");

-- CreateIndex
CREATE INDEX "PriceAlert_ticker_isActive_idx" ON "PriceAlert"("ticker", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Article_contentHash_key" ON "Article"("contentHash");

-- CreateIndex
CREATE INDEX "Article_publishedAt_idx" ON "Article"("publishedAt");

-- CreateIndex
CREATE INDEX "Article_isProcessed_idx" ON "Article"("isProcessed");

-- CreateIndex
CREATE INDEX "Article_eventSeverity_idx" ON "Article"("eventSeverity");

-- CreateIndex
CREATE INDEX "ArticleCompany_ticker_idx" ON "ArticleCompany"("ticker");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleCompany_articleId_companyId_key" ON "ArticleCompany"("articleId", "companyId");

-- CreateIndex
CREATE INDEX "Signal_ticker_idx" ON "Signal"("ticker");

-- CreateIndex
CREATE INDEX "Signal_label_idx" ON "Signal"("label");

-- CreateIndex
CREATE INDEX "Signal_generatedAt_idx" ON "Signal"("generatedAt");

-- CreateIndex
CREATE INDEX "Signal_hasDivergence_idx" ON "Signal"("hasDivergence");

-- CreateIndex
CREATE UNIQUE INDEX "SignalHistory_signalId_key" ON "SignalHistory"("signalId");

-- CreateIndex
CREATE INDEX "SectorSignal_sectorId_idx" ON "SectorSignal"("sectorId");

-- CreateIndex
CREATE INDEX "SectorSignal_computedAt_idx" ON "SectorSignal"("computedAt");

-- CreateIndex
CREATE INDEX "CausalChain_eventType_idx" ON "CausalChain"("eventType");

-- CreateIndex
CREATE INDEX "CausalChain_createdAt_idx" ON "CausalChain"("createdAt");

-- CreateIndex
CREATE INDEX "Alert_isRead_idx" ON "Alert"("isRead");

-- CreateIndex
CREATE INDEX "Alert_sentAt_idx" ON "Alert"("sentAt");

-- CreateIndex
CREATE INDEX "Alert_type_idx" ON "Alert"("type");

-- CreateIndex
CREATE INDEX "Alert_ticker_idx" ON "Alert"("ticker");

-- AddForeignKey
ALTER TABLE "Company" ADD CONSTRAINT "Company_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "Sector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortfolioHolding" ADD CONSTRAINT "PortfolioHolding_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockQuote" ADD CONSTRAINT "StockQuote_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceAlert" ADD CONSTRAINT "PriceAlert_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleCompany" ADD CONSTRAINT "ArticleCompany_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleCompany" ADD CONSTRAINT "ArticleCompany_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signal" ADD CONSTRAINT "Signal_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signal" ADD CONSTRAINT "Signal_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignalHistory" ADD CONSTRAINT "SignalHistory_signalId_fkey" FOREIGN KEY ("signalId") REFERENCES "Signal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectorSignal" ADD CONSTRAINT "SectorSignal_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "Sector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CausalChain" ADD CONSTRAINT "CausalChain_triggerArticleId_fkey" FOREIGN KEY ("triggerArticleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_signalId_fkey" FOREIGN KEY ("signalId") REFERENCES "Signal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
