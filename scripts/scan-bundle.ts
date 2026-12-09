// Usage: pnpm scan:bundle [dir]   (default dist/public). Exits 1 if any key-shaped string is found.
import fs from "fs";
import path from "path";
import { scanDirectory } from "../server/bundle-scan";

const dir = path.resolve(process.argv[2] || "dist/public");
if (!fs.existsSync(dir)) {
  console.error(`[scan-bundle] ${dir} does not exist. Run pnpm build first.`);
  process.exit(2);
}
const { files, findings } = scanDirectory(dir);
console.log(`[scan-bundle] scanned ${files} text files in ${path.relative(process.cwd(), dir) || "."}`);
if (findings.length > 0) {
  for (const f of findings) console.error(`[scan-bundle] ${f.rule} in ${f.file}:${f.line} (${f.sample})`);
  console.error(`[scan-bundle] ${findings.length} finding(s). Do not deploy. Remove the value, then rotate it if it was ever live.`);
  process.exit(1);
}
console.log("[scan-bundle] no key-shaped strings found");
