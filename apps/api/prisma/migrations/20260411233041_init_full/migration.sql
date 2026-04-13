-- AlterTable
ALTER TABLE "FundamentalData" ADD COLUMN     "debtToEquity" DOUBLE PRECISION,
ADD COLUMN     "epsGrowth" DOUBLE PRECISION,
ADD COLUMN     "operatingCashFlow" DOUBLE PRECISION,
ADD COLUMN     "revenueGrowth" DOUBLE PRECISION,
ADD COLUMN     "totalAssets" DOUBLE PRECISION,
ADD COLUMN     "totalLiabilities" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "TechnicalAnalysis" ADD COLUMN     "volatility20d" DOUBLE PRECISION;
