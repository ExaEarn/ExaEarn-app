import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const roots = ["apps", "backend", "packages", "scripts"];
const extensions = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".php"]);
const generatedDirectories = new Set([
  ".expo",
  ".git",
  ".next",
  "build",
  "coverage",
  "dist",
  "node_modules",
  "vendor",
]);

async function walk(directory, found) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (generatedDirectories.has(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(fullPath, found);
    } else if (extensions.has(path.extname(entry.name))) {
      const source = await readFile(fullPath);
      if (source.includes(0)) {
        found.push(`${fullPath}: unexpected NUL byte in source file`);
        continue;
      }
      const text = source.toString("utf8");
      text.split(/\r?\n/).forEach((line, index) => {
        if (/^\+(?:[ \t]|$)/.test(line) || /^(<{7}|={7}|>{7})/.test(line)) {
          found.push(`${fullPath}:${index + 1}: accidental patch/conflict marker`);
        }
      });
    }
  }
}

const found = [];
for (const root of roots) await walk(root, found);
if (found.length) {
  console.error(found.join("\n"));
  process.exit(1);
}
