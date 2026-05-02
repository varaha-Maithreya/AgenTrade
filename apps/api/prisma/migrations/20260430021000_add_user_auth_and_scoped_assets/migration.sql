-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "displayName" TEXT,
    "passwordHash" TEXT NOT NULL,
    "passwordSalt" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPortfolioHolding" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "quantity" DOUBLE PRECISION,
    "avgCost" DOUBLE PRECISION,
    "notes" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserPortfolioHolding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserWatchlistTheme" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "emoji" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserWatchlistTheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserWatchlistCompany" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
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

    CONSTRAINT "UserWatchlistCompany_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_tokenHash_key" ON "UserSession"("tokenHash");

-- CreateIndex
CREATE INDEX "UserSession_userId_idx" ON "UserSession"("userId");

-- CreateIndex
CREATE INDEX "UserSession_expiresAt_idx" ON "UserSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserPortfolioHolding_userId_companyId_key" ON "UserPortfolioHolding"("userId", "companyId");

-- CreateIndex
CREATE INDEX "UserPortfolioHolding_userId_idx" ON "UserPortfolioHolding"("userId");

-- CreateIndex
CREATE INDEX "UserPortfolioHolding_ticker_idx" ON "UserPortfolioHolding"("ticker");

-- CreateIndex
CREATE UNIQUE INDEX "UserWatchlistTheme_userId_slug_key" ON "UserWatchlistTheme"("userId", "slug");

-- CreateIndex
CREATE INDEX "UserWatchlistTheme_userId_isActive_idx" ON "UserWatchlistTheme"("userId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "UserWatchlistCompany_userId_ticker_key" ON "UserWatchlistCompany"("userId", "ticker");

-- CreateIndex
CREATE INDEX "UserWatchlistCompany_userId_idx" ON "UserWatchlistCompany"("userId");

-- CreateIndex
CREATE INDEX "UserWatchlistCompany_ticker_idx" ON "UserWatchlistCompany"("ticker");

-- CreateIndex
CREATE INDEX "UserWatchlistCompany_themeId_idx" ON "UserWatchlistCompany"("themeId");

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPortfolioHolding" ADD CONSTRAINT "UserPortfolioHolding_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPortfolioHolding" ADD CONSTRAINT "UserPortfolioHolding_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWatchlistTheme" ADD CONSTRAINT "UserWatchlistTheme_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWatchlistCompany" ADD CONSTRAINT "UserWatchlistCompany_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWatchlistCompany" ADD CONSTRAINT "UserWatchlistCompany_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "UserWatchlistTheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;