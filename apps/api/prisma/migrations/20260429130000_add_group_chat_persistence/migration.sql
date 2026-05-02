-- CreateTable
CREATE TABLE "GroupChatSession" (
  "id" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "selectedModel" TEXT NOT NULL DEFAULT 'auto',
  "resetVersion" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "lastMessageAt" TIMESTAMP(3),

  CONSTRAINT "GroupChatSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupChatMessage" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "seq" INTEGER NOT NULL,
  "role" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "command" TEXT,
  "rawPayload" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GroupChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GroupChatSession_groupId_key" ON "GroupChatSession"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupChatMessage_groupId_seq_role_key" ON "GroupChatMessage"("groupId", "seq", "role");

-- CreateIndex
CREATE INDEX "GroupChatMessage_groupId_createdAt_idx" ON "GroupChatMessage"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "GroupChatMessage_sessionId_createdAt_idx" ON "GroupChatMessage"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "GroupChatMessage" ADD CONSTRAINT "GroupChatMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GroupChatSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
