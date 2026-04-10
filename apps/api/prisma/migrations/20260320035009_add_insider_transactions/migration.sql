-- CreateTable
CREATE TABLE "InsiderTransaction" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "insiderName" TEXT NOT NULL,
    "insiderTitle" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "transactionType" TEXT NOT NULL,
    "shares" DOUBLE PRECISION NOT NULL,
    "pricePerShare" DOUBLE PRECISION,
    "totalValue" DOUBLE PRECISION,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "filingDate" TIMESTAMP(3) NOT NULL,
    "sharesOwnedAfter" DOUBLE PRECISION,
    "isOpenMarket" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'sec_edgar',
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InsiderTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InsiderTransaction_ticker_idx" ON "InsiderTransaction"("ticker");

-- CreateIndex
CREATE INDEX "InsiderTransaction_transactionDate_idx" ON "InsiderTransaction"("transactionDate");

-- CreateIndex
CREATE INDEX "InsiderTransaction_transactionType_idx" ON "InsiderTransaction"("transactionType");
