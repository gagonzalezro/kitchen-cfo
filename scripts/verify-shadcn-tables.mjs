import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const srcDir = path.join(rootDir, "src");

const allowedRawTableFiles = new Set([
  "src/components/ui/table.tsx",
  "src/app/api/reports/[id]/pdf/route.ts",
  "src/services/email/templates/chefReport.ts",
  "src/services/email/templates/helpers.ts",
  "src/services/email/templates/ownerReport.ts",
  "src/services/email/templates/invoiceProcessed.ts",
]);

const allowedExts = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

const rawTablePattern = /<table(?=[\s>])/;
const shadcnTableTagPattern = /<Table(?:\s|>)/;
const shadcnTablePartPattern = /<Table(?:Header|Body|Footer|Head|Row|Cell|Caption)(?=[\s>])/;
const shadcnTableImportPattern = /from\s+["']@\/components\/ui\/table["']/;

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(fullPath)));
      continue;
    }
    if (!allowedExts.has(path.extname(entry.name))) continue;
    files.push(fullPath);
  }

  return files;
}

function toProjectPath(fullPath) {
  return path.relative(rootDir, fullPath).split(path.sep).join("/");
}

async function main() {
  const files = await listFiles(srcDir);
  const violations = [];

  for (const file of files) {
    const projectPath = toProjectPath(file);
    const content = await readFile(file, "utf8");

    if (rawTablePattern.test(content) && !allowedRawTableFiles.has(projectPath)) {
      violations.push({
        file: projectPath,
        reason: "Raw <table> found outside allowed files",
      });
    }

    const usesShadcnTags =
      shadcnTableTagPattern.test(content) || shadcnTablePartPattern.test(content);
    if (
      usesShadcnTags &&
      projectPath !== "src/components/ui/table.tsx" &&
      !shadcnTableImportPattern.test(content)
    ) {
      violations.push({
        file: projectPath,
        reason: "Uses <Table*> tags without importing from '@/components/ui/table'",
      });
    }
  }

  if (violations.length > 0) {
    console.error("Table guard failed:");
    for (const v of violations) {
      console.error(`- ${v.file}: ${v.reason}`);
    }
    process.exit(1);
  }

  console.log("Table guard passed: only shadcn/ui table is used in app code.");
  console.log(
    "Allowed raw HTML table files:",
    Array.from(allowedRawTableFiles).join(", ")
  );
}

main().catch((error) => {
  console.error("Table guard crashed:", error);
  process.exit(1);
});
