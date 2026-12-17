-- CreateTable
CREATE TABLE "CategoryGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "monthlyLimit" DECIMAL(12,2) NOT NULL,
    "alertThresholdPct" INTEGER NOT NULL DEFAULT 80,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CategoryGoal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CategoryGoal_userId_categoryId_key" ON "CategoryGoal"("userId", "categoryId");

-- CreateIndex
CREATE INDEX "CategoryGoal_userId_isActive_idx" ON "CategoryGoal"("userId", "isActive");

-- AddForeignKey
ALTER TABLE "CategoryGoal" ADD CONSTRAINT "CategoryGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryGoal" ADD CONSTRAINT "CategoryGoal_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
