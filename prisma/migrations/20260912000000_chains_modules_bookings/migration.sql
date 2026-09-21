-- Chains, module entitlements, and bookings (ADR-0001/0002/0003)
-- Additive only: no data rewrite, existing restaurants keep chainId NULL (= chain-of-one).
-- Backfill chains with: INSERT INTO "Chain" ... + UPDATE "Restaurant" SET "chainId" ...

-- CreateEnum
CREATE TYPE "ModuleId" AS ENUM ('FINANCIAL_CORE', 'BOOKINGS', 'PREP', 'INTELLIGENCE');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'NO_SHOW', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ReservationActor" AS ENUM ('GUEST', 'STAFF', 'AGENT', 'SYSTEM');

-- CreateTable
CREATE TABLE "Chain" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Chain_pkey" PRIMARY KEY ("id")
);

-- AlterTable: chain grouping (nullable for frictionless backfill)
ALTER TABLE "Restaurant" ADD COLUMN "chainId" TEXT;

-- CreateTable
CREATE TABLE "ModuleEntitlement" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "moduleId" "ModuleId" NOT NULL,
    "graceUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuleEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingSettings" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "slotIntervalMin" INTEGER NOT NULL DEFAULT 30,
    "slotCapacity" INTEGER NOT NULL DEFAULT 20,
    "turnTimeMin" INTEGER NOT NULL DEFAULT 90,
    "maxPartySize" INTEGER NOT NULL DEFAULT 8,
    "minPartySize" INTEGER NOT NULL DEFAULT 1,
    "minAdvanceHours" INTEGER NOT NULL DEFAULT 2,
    "maxAdvanceDays" INTEGER NOT NULL DEFAULT 30,
    "cancelCutoffHours" INTEGER NOT NULL DEFAULT 4,
    "autoConfirmUpTo" INTEGER NOT NULL DEFAULT 8,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Guest" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Guest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CapacitySlot" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startMinutes" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CapacitySlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "slotId" TEXT,
    "partySize" INTEGER NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'PENDING',
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "createdBy" "ReservationActor" NOT NULL DEFAULT 'STAFF',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReservationEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "fromStatus" "ReservationStatus",
    "toStatus" "ReservationStatus" NOT NULL,
    "actor" "ReservationActor" NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReservationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ModuleEntitlement_restaurantId_moduleId_key" ON "ModuleEntitlement"("restaurantId", "moduleId");
CREATE INDEX "ModuleEntitlement_restaurantId_idx" ON "ModuleEntitlement"("restaurantId");
CREATE UNIQUE INDEX "BookingSettings_restaurantId_key" ON "BookingSettings"("restaurantId");
CREATE INDEX "Guest_restaurantId_idx" ON "Guest"("restaurantId");
CREATE INDEX "Guest_restaurantId_email_idx" ON "Guest"("restaurantId", "email");
CREATE INDEX "Guest_restaurantId_phone_idx" ON "Guest"("restaurantId", "phone");
CREATE UNIQUE INDEX "CapacitySlot_restaurantId_date_startMinutes_key" ON "CapacitySlot"("restaurantId", "date", "startMinutes");
CREATE INDEX "CapacitySlot_restaurantId_date_idx" ON "CapacitySlot"("restaurantId", "date");
CREATE INDEX "Reservation_restaurantId_scheduledAt_idx" ON "Reservation"("restaurantId", "scheduledAt");
CREATE INDEX "Reservation_restaurantId_status_idx" ON "Reservation"("restaurantId", "status");
CREATE INDEX "Reservation_guestId_idx" ON "Reservation"("guestId");
CREATE INDEX "Reservation_slotId_idx" ON "Reservation"("slotId");
CREATE INDEX "ReservationEvent_reservationId_idx" ON "ReservationEvent"("reservationId");
CREATE INDEX "ReservationEvent_restaurantId_idx" ON "ReservationEvent"("restaurantId");
CREATE INDEX "Restaurant_chainId_idx" ON "Restaurant"("chainId");

-- AddForeignKey
ALTER TABLE "Restaurant" ADD CONSTRAINT "Restaurant_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "Chain"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ModuleEntitlement" ADD CONSTRAINT "ModuleEntitlement_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingSettings" ADD CONSTRAINT "BookingSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CapacitySlot" ADD CONSTRAINT "CapacitySlot_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "CapacitySlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReservationEvent" ADD CONSTRAINT "ReservationEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReservationEvent" ADD CONSTRAINT "ReservationEvent_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
