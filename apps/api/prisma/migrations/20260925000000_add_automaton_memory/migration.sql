-- CreateTable
CREATE TABLE IF NOT EXISTS "AutomatonMemory" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT,
    "agentId" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "transcript" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "lesson" TEXT NOT NULL,
    "embedding" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomatonMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AutomatonMemory_agentId_idx" ON "AutomatonMemory"("agentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AutomatonMemory_tradeId_idx" ON "AutomatonMemory"("tradeId");
