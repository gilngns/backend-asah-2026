CREATE TYPE "SavedFrameKind" AS ENUM ('CART', 'FAVORITE');

CREATE TABLE "SavedFrame" (
    "userId" TEXT NOT NULL,
    "kind" "SavedFrameKind" NOT NULL,
    "frameId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedFrame_pkey" PRIMARY KEY ("userId","kind","frameId")
);

ALTER TABLE "SavedFrame" ADD CONSTRAINT "SavedFrame_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SavedFrame" ADD CONSTRAINT "SavedFrame_frameId_fkey" FOREIGN KEY ("frameId") REFERENCES "Frame"("id") ON DELETE CASCADE ON UPDATE CASCADE;
