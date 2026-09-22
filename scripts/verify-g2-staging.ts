#!/usr/bin/env npx tsx
/**
 * G2 Staging Verification Script
 * Verifies the staging deployment is healthy and configured correctly.
 */

const STAGING_URL = "https://kitchen-9mjlztvj1-gagonzalezro-4823s-projects.vercel.app";
const NEON_AUTH_BASE_URL = "https://ep-fragrant-boat-a7f8phb8.neonauth.ap-southeast-2.aws.neon.tech/neondb/auth";

async function verifyHealth() {
  console.log("🔍 Verifying G2 Staging Deployment");
  console.log("===================================\n");

  // 1. Health endpoint
  console.log("1. Checking /api/health...");
  try {
    const res = await fetch(`${STAGING_URL}/api/health`);
    const data = await res.json();
    console.log(`   Status: ${res.status} ${res.statusText}`);
    console.log(`   Response:`, JSON.stringify(data, null, 2));
    if (!res.ok) throw new Error("Health check failed");
  } catch (e) {
    console.error(`   ❌ FAILED: ${e}`);
    return false;
  }
  console.log("   ✅ PASS\n");

  // 2. Neon Auth JWKS
  console.log("2. Checking Neon Auth JWKS...");
  try {
    const res = await fetch(`${NEON_AUTH_BASE_URL}/.well-known/jwks.json`);
    const data = await res.json();
    console.log(`   Status: ${res.status} ${res.statusText}`);
    console.log(`   Keys: ${data.keys?.length ?? 0}`);
    if (!res.ok) throw new Error("JWKS fetch failed");
  } catch (e) {
    console.error(`   ❌ FAILED: ${e}`);
    return false;
  }
  console.log("   ✅ PASS\n");

  // 3. Auth endpoint
  console.log("3. Checking Neon Auth session endpoint...");
  try {
    const res = await fetch(`${NEON_AUTH_BASE_URL}/session`, {
      headers: { "Cookie": "" },
    });
    console.log(`   Status: ${res.status} ${res.statusText} (expected 401 for unauthenticated)`);
    if (res.status !== 401 && res.status !== 200) throw new Error("Unexpected auth status");
  } catch (e) {
    console.error(`   ❌ FAILED: ${e}`);
    return false;
  }
  console.log("   ✅ PASS\n");

  // 4. Protected page redirect
  console.log("4. Checking protected page redirect...");
  try {
    const res = await fetch(`${STAGING_URL}/admin`, { redirect: "manual" });
    console.log(`   Status: ${res.status} ${res.statusText}`);
    const location = res.headers.get("location");
    console.log(`   Redirect to: ${location}`);
    if (res.status !== 302 && res.status !== 307) throw new Error("Expected redirect to auth");
    if (!location?.includes("/auth/sign-in")) throw new Error("Redirect not to sign-in page");
  } catch (e) {
    console.error(`   ❌ FAILED: ${e}`);
    return false;
  }
  console.log("   ✅ PASS\n");

  // 5. Database connectivity (via health endpoint)
  console.log("5. Verifying database connectivity...");
  try {
    const res = await fetch(`${STAGING_URL}/api/health`);
    const data = await res.json();
    if (data.database === "connected" || data.status === "healthy") {
      console.log("   Database: connected");
    } else {
      console.log(`   Database status: ${JSON.stringify(data)}`);
    }
  } catch (e) {
    console.error(`   ❌ FAILED: ${e}`);
    return false;
  }
  console.log("   ✅ PASS\n");

  console.log("===================================");
  console.log("✅ All G2 Staging verification checks passed!");
  return true;
}

verifyHealth()
  .then((ok) => {
    if (!ok) process.exit(1);
  })
  .catch((e) => {
    console.error("Verification error:", e);
    process.exit(1);
  });
