-- CreateTable
CREATE TABLE "TechnicalAnalysis" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "sma20" DOUBLE PRECISION,
    "sma50" DOUBLE PRECISION,
    "ema12" DOUBLE PRECISION,
    "ema26" DOUBLE PRECISION,
    "rsi14" DOUBLE PRECISION,
    "macd" DOUBLE PRECISION,
    "macdSignal" DOUBLE PRECISION,
    "macdHist" DOUBLE PRECISION,
    "bbUpper" DOUBLE PRECISION,
    "bbMiddle" DOUBLE PRECISION,
    "bbLower" DOUBLE PRECISION,
    "volumeRatio" DOUBLE PRECISION,
    "candlePattern" TEXT,
    "candleSentiment" TEXT,
    "technicalScore" DOUBLE PRECISION,
    "technicalLabel" TEXT,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TechnicalAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FundamentalData" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "peRatio" DOUBLE PRECISION,
    "forwardPE" DOUBLE PRECISION,
    "pbRatio" DOUBLE PRECISION,
    "psRatio" DOUBLE PRECISION,
    "eps" DOUBLE PRECISION,
    "epsGrowthYoy" DOUBLE PRECISION,
    "revenueGrowthYoy" DOUBLE PRECISION,
    "profitMargin" DOUBLE PRECISION,
    "returnOnEquity" DOUBLE PRECISION,
    "marketCap" DOUBLE PRECISION,
    "enterpriseValue" DOUBLE PRECISION,
    "sectorPeAvg" DOUBLE PRECISION,
    "peVsSector" DOUBLE PRECISION,
    "valuationScore" DOUBLE PRECISION,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FundamentalData_pkey" PRIMARY KEY ("id")
);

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

-- CreateIndex
CREATE INDEX "TechnicalAnalysis_ticker_idx" ON "TechnicalAnalysis"("ticker");

-- CreateIndex
CREATE INDEX "TechnicalAnalysis_date_idx" ON "TechnicalAnalysis"("date");

-- CreateIndex
CREATE UNIQUE INDEX "TechnicalAnalysis_ticker_date_key" ON "TechnicalAnalysis"("ticker", "date");

-- CreateIndex
CREATE UNIQUE INDEX "FundamentalData_companyId_key" ON "FundamentalData"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "FundamentalData_ticker_key" ON "FundamentalData"("ticker");

-- CreateIndex
CREATE INDEX "FundamentalData_ticker_idx" ON "FundamentalData"("ticker");

-- CreateIndex
CREATE INDEX "MultiFactorScore_ticker_idx" ON "MultiFactorScore"("ticker");

-- CreateIndex
CREATE INDEX "MultiFactorScore_finalLabel_idx" ON "MultiFactorScore"("finalLabel");

-- CreateIndex
CREATE INDEX "MultiFactorScore_computedAt_idx" ON "MultiFactorScore"("computedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MultiFactorScore_ticker_date_key" ON "MultiFactorScore"("ticker", "date");

-- AddForeignKey
ALTER TABLE "TechnicalAnalysis" ADD CONSTRAINT "TechnicalAnalysis_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FundamentalData" ADD CONSTRAINT "FundamentalData_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MultiFactorScore" ADD CONSTRAINT "MultiFactorScore_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
