import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const ignored = new Set([
  ".git",
  ".godot",
  ".openloaf",
  "node_modules",
  ".env",
  ".infinite-canvas",
]);
export function snapshot(root) {
  const files = {};
  let count = 0;
  const walk = (dir) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (
        ignored.has(item.name) ||
        item.name.startsWith(".env") ||
        /auth|credential|provider|secret/i.test(item.name)
      )
        continue;
      if (item.isSymbolicLink()) continue;
      const file = path.join(dir, item.name);
      if (item.isDirectory()) {
        walk(file);
        continue;
      }
      if (!item.isFile()) continue;
      if (++count > 2000)
        throw new Error("Result scan exceeds thin bridge limit");
      const stat = fs.statSync(file);
      if (stat.size > 10 * 1024 * 1024) continue;
      files[path.relative(root, file).replaceAll("\\", "/")] = {
        bytes: stat.size,
        hash: crypto
          .createHash("sha256")
          .update(fs.readFileSync(file))
          .digest("hex"),
      };
    }
  };
  walk(root);
  return files;
}
export function changes(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((p) => before[p]?.hash !== after[p]?.hash)
    .map((p) => ({
      path: p,
      kind: !before[p] ? "new" : !after[p] ? "deleted" : "modified",
      before: before[p]?.hash || null,
      after: after[p]?.hash || null,
    }));
}
