-- UNRET is free for professionals: no plans, no daily request limits, no plan invoices.
-- Invitations stay, without a reward.

-- Invitations: keep who completed a first job, drop the reward states.
ALTER TABLE "Referral" ADD COLUMN "firstJobAt" TIMESTAMP(3);
UPDATE "Referral" SET "firstJobAt" = "rewardedAt" WHERE "status" = 'REWARDED';

BEGIN;
CREATE TYPE "ReferralStatus_new" AS ENUM ('PENDING', 'WORKING');
ALTER TABLE "Referral" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Referral" ALTER COLUMN "status" TYPE "ReferralStatus_new"
  USING (CASE WHEN "status"::text = 'REWARDED' THEN 'WORKING' ELSE 'PENDING' END)::"ReferralStatus_new";
ALTER TYPE "ReferralStatus" RENAME TO "ReferralStatus_old";
ALTER TYPE "ReferralStatus_new" RENAME TO "ReferralStatus";
DROP TYPE "ReferralStatus_old";
ALTER TABLE "Referral" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;

ALTER TABLE "Referral" DROP COLUMN "note", DROP COLUMN "rewardedAt";

-- Notification settings for plan notices that no longer exist.
DELETE FROM "NotificationPreference" WHERE "type" IN ('PLAN_LIMIT_REACHED', 'SUBSCRIPTION_UPDATED');

-- Plans, subscriptions and plan invoices.
ALTER TABLE "PlanInvoice" DROP CONSTRAINT "PlanInvoice_professionalId_fkey";
ALTER TABLE "PlanInvoice" DROP CONSTRAINT "PlanInvoice_subscriptionId_fkey";
ALTER TABLE "ProfessionalSubscription" DROP CONSTRAINT "ProfessionalSubscription_planId_fkey";
ALTER TABLE "ProfessionalSubscription" DROP CONSTRAINT "ProfessionalSubscription_professionalId_fkey";
ALTER TABLE "SubscriptionPlan" DROP CONSTRAINT "SubscriptionPlan_countryCode_fkey";

ALTER TABLE "ProfessionalProfile" DROP COLUMN "freeMonthCredits", DROP COLUMN "planLimitNoticeAt";
ALTER TABLE "RequestMatch" DROP COLUMN "limitSkippedAt";

DROP TABLE "PlanInvoice";
DROP TABLE "ProfessionalSubscription";
DROP TABLE "SubscriptionPlan";
DROP TYPE "InvoiceStatus";
DROP TYPE "SubscriptionStatus";
