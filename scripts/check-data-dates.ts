// scripts/check-data-dates.ts
// Reads all invoice and sales files to determine what date ranges are available
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

const ventasDir = join(__dirname, "..", "..", "ventas");

console.log("=== INVOICE FILES (inv-*.json) ===\n");

const invFiles = readdirSync(ventasDir).filter(f => f.startsWith("inv") && f.endsWith(".json") && !f.includes("items"));
for (const f of invFiles.sort()) {
  try {
    const raw = JSON.parse(readFileSync(join(ventasDir, f), "utf-8"));
    const doc = raw.Doc || raw.doc;
    if (doc) {
      const date = doc.SendDate || doc.DateModified || doc.DateCreated || "no date";
      const vendor = doc.VendorName || "unknown";
      const total = doc.PriceItems || doc.TotalPrice || 0;
      console.log(`  ${f.padEnd(25)} ${String(date).slice(0,10).padEnd(12)} ${vendor.padEnd(30)} $${Number(total).toFixed(2)}`);
    } else {
      // Might be a different format
      console.log(`  ${f.padEnd(25)} (no Doc object — different format)`);
    }
  } catch (e) {
    console.log(`  ${f.padEnd(25)} ERROR: ${(e as Error).message.slice(0, 60)}`);
  }
}

console.log("\n=== SALES FILES ===\n");

const salesFiles = readdirSync(ventasDir).filter(f => (f.startsWith("ventas") || f.startsWith("sales-detail")) && f.endsWith(".json"));
for (const f of salesFiles.sort()) {
  try {
    const raw = JSON.parse(readFileSync(join(ventasDir, f), "utf-8"));
    const txns = raw.Transactions || [];
    if (txns.length > 0) {
      const dates = txns.map((t: { RecordDate: string }) => t.RecordDate?.slice(0, 10)).filter(Boolean);
      const unique = [...new Set(dates)].sort();
      const totalRev = txns.reduce((s: number, t: { TotalPriceWithVAT: number; Status: string }) => 
        s + (t.Status === "" ? Number(t.TotalPriceWithVAT || 0) : 0), 0);
      console.log(`  ${f.padEnd(30)} ${unique.join(", ").padEnd(15)} ${txns.length} txns  $${totalRev.toFixed(2)}`);
    } else {
      console.log(`  ${f.padEnd(30)} (no transactions)`);
    }
  } catch (e) {
    console.log(`  ${f.padEnd(30)} ERROR: ${(e as Error).message.slice(0, 60)}`);
  }
}
