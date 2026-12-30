-- Site settings changed from the admin pages.
CREATE TABLE "SiteSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("key")
);

-- A professional profile hidden by the UNRET team.
ALTER TABLE "ProfessionalProfile" ADD COLUMN "adminHiddenAt" TIMESTAMP(3), ADD COLUMN "adminHiddenReason" TEXT;
