/*
  Warnings:

  - You are about to drop the column `confidence` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `createdAt` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `eventSeverity` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `impactedSectors` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `portfolioOverlap` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `reasoningSteps` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `region` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `suggestions` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `summary` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `topCompanies` on the `CausalChain` table. All the data in the column will be lost.
  - You are about to drop the column `triggerArticleId` on the `CausalChain` table. All the data in the column will be lost.
  - Added the required column `eventTitle` to the `CausalChain` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "CausalChain" DROP CONSTRAINT "CausalChain_triggerArticleId_fkey";

-- DropIndex
DROP INDEX "CausalChain_createdAt_idx";

-- AlterTable
ALTER TABLE "CausalChain" DROP COLUMN "confidence",
DROP COLUMN "createdAt",
DROP COLUMN "eventSeverity",
DROP COLUMN "impactedSectors",
DROP COLUMN "portfolioOverlap",
DROP COLUMN "reasoningSteps",
DROP COLUMN "region",
DROP COLUMN "suggestions",
DROP COLUMN "summary",
DROP COLUMN "topCompanies",
DROP COLUMN "triggerArticleId",
ADD COLUMN     "analyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "causalSteps" TEXT,
ADD COLUMN     "eventTitle" TEXT NOT NULL,
ADD COLUMN     "headline" TEXT,
ADD COLUMN     "keyRisks" TEXT,
ADD COLUMN     "portfolioExposure" TEXT,
ADD COLUMN     "rawResponse" TEXT,
ADD COLUMN     "sectorImpacts" TEXT,
ADD COLUMN     "severity" TEXT NOT NULL DEFAULT 'medium',
ADD COLUMN     "timeHorizon" TEXT,
ADD COLUMN     "watchlistTickers" TEXT;

-- CreateTable
CREATE TABLE "_ArticleToCausalChain" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "_ArticleToCausalChain_AB_unique" ON "_ArticleToCausalChain"("A", "B");

-- CreateIndex
CREATE INDEX "_ArticleToCausalChain_B_index" ON "_ArticleToCausalChain"("B");

-- CreateIndex
CREATE INDEX "CausalChain_analyzedAt_idx" ON "CausalChain"("analyzedAt");

-- AddForeignKey
ALTER TABLE "_ArticleToCausalChain" ADD CONSTRAINT "_ArticleToCausalChain_A_fkey" FOREIGN KEY ("A") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ArticleToCausalChain" ADD CONSTRAINT "_ArticleToCausalChain_B_fkey" FOREIGN KEY ("B") REFERENCES "CausalChain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
