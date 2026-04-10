-- CreateTable
CREATE TABLE "WatchlistTheme" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "emoji" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchlistTheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchlistCompany" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "exchange" TEXT NOT NULL DEFAULT 'NYSE',
    "country" TEXT NOT NULL DEFAULT 'US',
    "themeId" TEXT,
    "thesis" TEXT,
    "targetPrice" DOUBLE PRECISION,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isInDefaultUniverse" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "WatchlistCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchlistSignal" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "label" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "explanation" TEXT NOT NULL,
    "themeId" TEXT,
    "themeName" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchlistSignal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WatchlistTheme_slug_key" ON "WatchlistTheme"("slug");

-- CreateIndex
CREATE INDEX "WatchlistCompany_ticker_idx" ON "WatchlistCompany"("ticker");

-- CreateIndex
CREATE INDEX "WatchlistCompany_themeId_idx" ON "WatchlistCompany"("themeId");

-- CreateIndex
CREATE UNIQUE INDEX "WatchlistCompany_ticker_key" ON "WatchlistCompany"("ticker");

-- CreateIndex
CREATE INDEX "WatchlistSignal_ticker_idx" ON "WatchlistSignal"("ticker");

-- CreateIndex
CREATE INDEX "WatchlistSignal_generatedAt_idx" ON "WatchlistSignal"("generatedAt");

-- CreateIndex
CREATE INDEX "WatchlistSignal_themeId_idx" ON "WatchlistSignal"("themeId");

-- AddForeignKey
ALTER TABLE "WatchlistCompany" ADD CONSTRAINT "WatchlistCompany_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "WatchlistTheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;
