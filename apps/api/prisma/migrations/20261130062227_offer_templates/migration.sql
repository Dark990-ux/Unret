-- CreateTable
CREATE TABLE "OfferTemplate" (
    "id" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" TEXT,
    "priceMinor" INTEGER NOT NULL,
    "priceType" "OfferPriceType" NOT NULL DEFAULT 'FIXED',
    "description" TEXT NOT NULL,
    "materialsIncluded" BOOLEAN NOT NULL DEFAULT false,
    "materialsNote" TEXT,
    "additionalExpenses" TEXT,
    "depositPercent" INTEGER,
    "depositNote" TEXT,
    "durationMinutes" INTEGER,
    "message" TEXT,
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfferTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfferTemplate_professionalId_idx" ON "OfferTemplate"("professionalId");

-- AddForeignKey
ALTER TABLE "OfferTemplate" ADD CONSTRAINT "OfferTemplate_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "ProfessionalProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferTemplate" ADD CONSTRAINT "OfferTemplate_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ServiceCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

