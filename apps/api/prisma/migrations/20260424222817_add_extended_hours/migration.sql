-- AlterTable
ALTER TABLE "StockQuote" ADD COLUMN     "afterHoursPrice" DOUBLE PRECISION,
ADD COLUMN     "isExtendedHours" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "preMarketPrice" DOUBLE PRECISION;
