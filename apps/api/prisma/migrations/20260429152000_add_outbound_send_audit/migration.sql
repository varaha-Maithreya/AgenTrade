-- CreateTable
CREATE TABLE "OutboundSendAudit" (
  "id" TEXT NOT NULL,
  "transport" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "messagePreview" TEXT NOT NULL,
  "payloadJson" JSONB,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "queueJobId" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 1,
  "providerMessageId" TEXT,
  "providerError" TEXT,
  "correlationMessageId" TEXT,
  "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "firstAttemptAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "deadLetteredAt" TIMESTAMP(3),

  CONSTRAINT "OutboundSendAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OutboundSendAudit_transport_queuedAt_idx" ON "OutboundSendAudit"("transport", "queuedAt");

-- CreateIndex
CREATE INDEX "OutboundSendAudit_groupId_queuedAt_idx" ON "OutboundSendAudit"("groupId", "queuedAt");

-- CreateIndex
CREATE INDEX "OutboundSendAudit_status_queuedAt_idx" ON "OutboundSendAudit"("status", "queuedAt");
