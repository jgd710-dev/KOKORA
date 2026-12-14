#!/usr/bin/env node
/**
 * Runtime lock verification & provisioning helper for KOKORA.
 *
 * Usage:
 *   node scripts/fetch-runtime.mjs --check     # Verify any staged runtimes in vendor/locked/
 *   node scripts/fetch-runtime.mjs --dry-run   # Print locked versions and expected paths
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const lockFile = path.join(root, 'runtime-lock.json');

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function loadRuntimeLock(file = lockFile) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (data.schemaVersion !== 1 || !data.runtimes || typeof data.runtimes !== 'object') {
    throw new Error('INVALID_RUNTIME_LOCK');
  }
  return data;
}

export function inspectRuntimes(baseDir = root, lock = loadRuntimeLock()) {
  const results = [];
  for (const [name, entry] of Object.entries(lock.runtimes)) {
    const base = entry.targetDir ? path.join(baseDir, entry.targetDir) : baseDir;
    const files = entry.files ? Object.entries(entry.files) : [];
    if (!files.length) {
      results.push({
        name,
        version: entry.version,
        license: entry.license,
        status: fs.existsSync(base) ? 'PRESENT' : 'MISSING',
        targetDir: entry.targetDir || '.',
        checkedFiles: 0,
      });
      continue;
    }

    let present = 0;
    let mismatched = [];
    let missing = [];
    for (const [relFile, expectedHash] of files) {
      const fullPath = path.join(base, relFile);
      if (!fs.existsSync(fullPath)) {
        missing.push(relFile);
        continue;
      }
      present++;
      const actual = sha256File(fullPath);
      if (actual !== expectedHash) {
        mismatched.push({ file: relFile, expected: expectedHash, actual });
      }
    }

    let status = 'VERIFIED';
    if (mismatched.length > 0) status = 'HASH_MISMATCH';
    else if (missing.length === files.length) status = 'MISSING';
    else if (missing.length > 0) status = 'PARTIAL';

    results.push({
      name,
      version: entry.version,
      license: entry.license,
      status,
      targetDir: entry.targetDir || '.',
      checkedFiles: present,
      totalFiles: files.length,
      missing,
      mismatched,
      upstreamUrl: entry.upstreamUrl || null,
    });
  }
  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const checkOnly = process.argv.includes('--check') || process.argv.includes('--dry-run') || process.argv.length <= 2;
  const lock = loadRuntimeLock();
  const report = inspectRuntimes(root, lock);
  const mismatches = report.filter(r => r.status === 'HASH_MISMATCH');

  console.log(`KOKORA runtime-lock.json (release ${lock.release?.version || 'unknown'})`);
  for (const item of report) {
    const suffix = item.upstreamUrl && item.status !== 'VERIFIED' ? ` -> ${item.upstreamUrl}` : '';
    console.log(`  - ${item.name} (${item.version}, ${item.license}): ${item.status} [${item.targetDir}]${suffix}`);
  }

  if (mismatches.length > 0) {
    console.error('\nERROR: SHA-256 mismatch detected in staged runtime binaries.');
    process.exitCode = 1;
  } else if (checkOnly) {
    console.log('\nRuntime lock check completed cleanly. Place downloaded binaries under vendor/locked/ or install via the official Windows installer.');
  }
}
