import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    salesBatch: { findFirst: vi.fn().mockResolvedValue(null) },
    posItem: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

import { prepareSalesUpload } from "@/application/usecases/sales/prepare-sales-upload";

describe("sales CSV upload", () => {
  it("preserves quoted newlines in item names as one sale", async () => {
    const csv = 'date,pos_item_code,item_name,quantity,revenue\r\n2026-03-16,P1,"Meal\r\nSpecial",1,10\r\n';
    const fileBuffer = new TextEncoder().encode(csv).buffer as ArrayBuffer;
    const result = await prepareSalesUpload({ fileName: "sales.csv", fileBuffer, restaurantId: "r", brandId: "b" });
    expect(result.totalRows).toBe(1);
    expect(result.filteredRows[0].itemName).toBe("Meal\r\nSpecial");
  });
});
