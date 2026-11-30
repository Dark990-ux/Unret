-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('PENDING', 'ISSUED', 'FAILED', 'CANCELLED');

-- AlterTable
ALTER TABLE "ProfessionalProfile" ADD COLUMN     "billingAddress" TEXT,
ADD COLUMN     "billingCity" TEXT,
ADD COLUMN     "billingCounty" TEXT,
ADD COLUMN     "billingName" TEXT,
ADD COLUMN     "billingVatCode" TEXT;

-- CreateTable
CREATE TABLE "PlanInvoice" (
    "id" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "grossMinor" INTEGER NOT NULL,
    "netMinor" INTEGER NOT NULL,
    "vatMinor" INTEGER NOT NULL,
    "vatRate" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "buyer" JSONB NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL,
    "series" TEXT,
    "number" TEXT,
    "issuedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlanInvoice_professionalId_createdAt_idx" ON "PlanInvoice"("professionalId", "createdAt");

-- CreateIndex
CREATE INDEX "PlanInvoice_status_idx" ON "PlanInvoice"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PlanInvoice_subscriptionId_periodStart_key" ON "PlanInvoice"("subscriptionId", "periodStart");

-- AddForeignKey
ALTER TABLE "PlanInvoice" ADD CONSTRAINT "PlanInvoice_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "ProfessionalProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanInvoice" ADD CONSTRAINT "PlanInvoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "ProfessionalSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

