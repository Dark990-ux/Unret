-- Accent-insensitive chat search ("tantar" finds "țânțar")
CREATE EXTENSION IF NOT EXISTS unaccent;

-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'VOICE';

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "durationSec" INTEGER;

