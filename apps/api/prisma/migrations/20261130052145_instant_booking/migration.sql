-- AlterTable
ALTER TABLE "ProfessionalService" ADD COLUMN     "durationMinutes" INTEGER,
ADD COLUMN     "instantBook" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ServiceRequest" ADD COLUMN     "instantBooking" BOOLEAN NOT NULL DEFAULT false;

