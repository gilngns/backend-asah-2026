import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);

const SLASH = "/";
const STAR = "*";
const HASH = "#";
const DASH = "-";

const jsStyle = (line) => {
  const t = line.trim();
  if (t.startsWith(SLASH + SLASH) || t.startsWith(SLASH + STAR) || t.startsWith(STAR + SLASH)) return true;
  if (t.startsWith(STAR) && !t.startsWith(STAR + STAR)) return true;
  return new RegExp("(^|\\s)" + SLASH + SLASH).test(line) || line.includes(SLASH + STAR + STAR);
};
const hashStyle = (line) => new RegExp("(^|\\s)" + HASH + "(\\s|$|[^{])").test(line) && !line.trim().startsWith("\"");
const sqlStyle = (line) => line.trim().startsWith(DASH + DASH);

function checker(file) {
  const name = basename(file);
  const ext = extname(file);
  if ([".ts", ".mts", ".js", ".mjs", ".prisma"].includes(ext)) return jsStyle;
  if ([".yml", ".yaml", ".toml"].includes(ext) || [".gitignore", ".dockerignore", ".env.example", "Dockerfile"].includes(name)) return hashStyle;
  if (ext === ".sql") return sqlStyle;
  return null;
}

const problems = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  if (extname(file) === ".md") {
    let inCode = false;
    lines.forEach((line, i) => {
      if (line.trim().startsWith("```")) inCode = !inCode;
      else if (inCode && (jsStyle(line) || hashStyle(line))) problems.push(`${file}:${i + 1}: ${line.trim()}`);
    });
    continue;
  }
  const isComment = checker(file);
  if (!isComment) continue;
  lines.forEach((line, i) => {
    if (isComment(line)) problems.push(`${file}:${i + 1}: ${line.trim()}`);
  });
}

if (problems.length) {
  console.error("Ditemukan komentar di kode:");
  for (const p of problems) console.error("  " + p);
  process.exit(1);
}
console.log(`Tidak ada komentar di ${files.length} file.`);
