-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN     "remember" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "replacedById" TEXT;
