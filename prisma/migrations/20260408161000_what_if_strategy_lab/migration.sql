-- CreateTable
CREATE TABLE "WhatIfScenario" (
    "id" TEXT NOT NULL,
    "weeklyReportId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "notes" TEXT,
    "assumptionsJson" JSONB NOT NULL,
    "resultJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatIfScenario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WhatIfScenario_weeklyReportId_idx" ON "WhatIfScenario"("weeklyReportId");

-- CreateIndex
CREATE INDEX "WhatIfScenario_updatedAt_idx" ON "WhatIfScenario"("updatedAt");

-- AddForeignKey
ALTER TABLE "WhatIfScenario" ADD CONSTRAINT "WhatIfScenario_weeklyReportId_fkey" FOREIGN KEY ("weeklyReportId") REFERENCES "WeeklyReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
