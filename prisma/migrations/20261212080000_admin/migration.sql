ALTER TABLE "User" ADD COLUMN "phone" TEXT,
ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "passwordHash" DROP NOT NULL;

ALTER TABLE "Order" ADD COLUMN "doctor" TEXT,
ADD COLUMN "adminNote" TEXT,
ADD COLUMN "revisionNote" TEXT,
ADD COLUMN "labTable" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "labStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "labQc" BOOLEAN[] DEFAULT ARRAY[false, false, false, false]::BOOLEAN[],
ADD COLUMN "readyAt" TIMESTAMP(3);

CREATE INDEX "User_phone_idx" ON "User"("phone");

CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");
