-- CreateTable
CREATE TABLE "StagingTesterInvitation" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "telephone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "StagingTesterInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StagingTesterAccess" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "StagingTesterAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StagingTesterInvitation_tokenHash_key" ON "StagingTesterInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "StagingTesterInvitation_telephone_idx" ON "StagingTesterInvitation"("telephone");

-- CreateIndex
CREATE INDEX "StagingTesterInvitation_expiresAt_idx" ON "StagingTesterInvitation"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "StagingTesterAccess_userId_key" ON "StagingTesterAccess"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "StagingTesterAccess_invitationId_key" ON "StagingTesterAccess"("invitationId");

-- CreateIndex
CREATE INDEX "StagingTesterAccess_expiresAt_idx" ON "StagingTesterAccess"("expiresAt");

-- AddForeignKey
ALTER TABLE "StagingTesterAccess" ADD CONSTRAINT "StagingTesterAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StagingTesterAccess" ADD CONSTRAINT "StagingTesterAccess_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "StagingTesterInvitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

