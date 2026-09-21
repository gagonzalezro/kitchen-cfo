-- Public booking link (slug) + guest self-service token.
-- Additive only. Existing rows keep publicEnabled=false (link off).

-- AlterTable
ALTER TABLE "BookingSettings" ADD COLUMN "publicEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "BookingSettings" ADD COLUMN "publicSlug" TEXT;

-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN "manageToken" TEXT NOT NULL DEFAULT 'pending-token';

-- Backfill unique manage tokens for pre-existing reservations, then drop default
UPDATE "Reservation" SET "manageToken" = 'bk-' || "id" WHERE "manageToken" = 'pending-token';
ALTER TABLE "Reservation" ALTER COLUMN "manageToken" DROP DEFAULT;

-- CreateIndex
CREATE UNIQUE INDEX "BookingSettings_publicSlug_key" ON "BookingSettings"("publicSlug");
CREATE UNIQUE INDEX "Reservation_manageToken_key" ON "Reservation"("manageToken");
