-- AlterTable
ALTER TABLE "users" ADD COLUMN "referralCode" VARCHAR(5),
ADD COLUMN "referredById" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "users_referralCode_key" ON "users"("referralCode");

-- CreateIndex
CREATE INDEX "users_referredById_idx" ON "users"("referredById");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Crockford Base32 without I, L, O, U. Repeated characters are allowed.
ALTER TABLE "users" ADD CONSTRAINT "users_referral_code_format_check" CHECK ("referralCode" IS NULL OR "referralCode" ~ '^[0-9A-HJKMNPQRSTVWXYZ]{5}$');

-- A user cannot refer themselves.
ALTER TABLE "users" ADD CONSTRAINT "users_referred_by_not_self_check" CHECK ("referredById" IS NULL OR "referredById" <> "id");
