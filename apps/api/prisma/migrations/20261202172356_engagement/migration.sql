-- CreateTable
CREATE TABLE "EngagementSent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EngagementSent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EngagementSent_userId_sentAt_idx" ON "EngagementSent"("userId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "EngagementSent_kind_refId_key" ON "EngagementSent"("kind", "refId");

