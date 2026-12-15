#!/usr/bin/env node
/**
 * Cross-platform JavaScript syntax checker for KOKORA.
 * Walks the repository and runs `node --check` on every .js, .mjs, and .cjs source file.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const skipDirs = new Set(['.git', 'node_modules', 'vendor']);

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const rel = path.relative(root, full).replaceAll('\\', '/');
      if (rel === 'apps/web/prebuilt') continue;
      out.push(...walk(full));
    } else if (entry.isFile() && /\.(mjs|cjs|js)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(root).sort();
let passed = 0;
const failures = [];

for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe', windowsHide: true });
    passed++;
  } catch (err) {
    failures.push({
      file: path.relative(root, file).replaceAll('\\', '/'),
      error: err.stderr?.toString('utf8').trim() || err.message,
    });
  }
}

console.log(`Syntax checked ${files.length} JS/MJS/CJS files: ${passed} passed, ${failures.length} failed.`);
if (failures.length > 0) {
  for (const item of failures) {
    console.error(`FAIL ${item.file}: ${item.error}`);
  }
  process.exitCode = 1;
}
