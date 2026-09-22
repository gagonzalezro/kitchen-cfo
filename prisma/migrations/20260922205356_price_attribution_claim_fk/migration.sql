-- AddForeignKey
ALTER TABLE "PriceAttributionClaim" ADD CONSTRAINT "PriceAttributionClaim_purchaseLineId_fkey" FOREIGN KEY ("purchaseLineId") REFERENCES "PurchaseLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
