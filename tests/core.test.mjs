import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

const { replyProjection } = await import('../packages/executor-opencode/opencode/stream-projection.mjs');
const { signingPayload, verifyCatalog } = await import('../packages/registry/review-catalog.mjs');
const { loadRuntimeLock, inspectRuntimes } = await import('../scripts/fetch-runtime.mjs');
const trace = require('../packages/diagnostics/trace.cjs');

test('stream-projection coalesces deltas per item id and flushes on demand', () => {
  const events = [];
  const scheduled = [];
  const projection = replyProjection(
    (type, payload) => events.push({ type, payload }),
    (fn) => {
      scheduled.push(fn);
      return scheduled.length;
    },
    () => {}
  );

  projection.text('msg-1', 'Hello ', true);
  projection.text('msg-1', 'KOKORA', true);
  assert.equal(events.length, 0);

  projection.flush();
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'item.updated');
  assert.equal(events[0].payload.item.delta, 'Hello KOKORA');

  projection.text('msg-2', 'Final message', false);
  projection.flush();
  assert.equal(events.length, 2);
  assert.equal(events[1].payload.item.text, 'Final message');
});

test('diagnostics trace maintains isolated traceId inside AsyncLocalStorage context', () => {
  const validId = crypto.randomUUID();
  assert.equal(trace.valid(validId), true);
  assert.equal(trace.valid('not-a-uuid'), false);

  const result = trace.context(validId, () => {
    assert.equal(trace.current(), validId);
    return trace.observe('unit.test.op', () => 42);
  });
  assert.equal(result, 42);
  assert.equal(trace.current(), undefined);
});

test('review-catalog verifies signed catalog with ephemeral Ed25519 keypair and rejects tampering', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });

  const baseDoc = {
    schemaVersion: 1,
    revision: 1,
    publishedAt: '2026-12-01T00:00:00Z',
    entries: [
      {
        toolkitId: 'kokora.sample.kit',
        toolkitVersion: '1.0.0',
        zipSha256: 'a'.repeat(64),
        requiredGodotVersion: '4.7.2',
        minimumClientVersion: '1.2.0',
        reviewStatus: 'approved',
        evidence: 'offline-test',
        starter: 'main.tscn',
      },
    ],
    signature: '',
  };

  baseDoc.signature = crypto.sign(null, signingPayload(baseDoc), privateKey).toString('base64');
  const verified = verifyCatalog(baseDoc, pubPem);
  assert.equal(verified.revision, 1);
  assert.equal(verified.entries[0].toolkitId, 'kokora.sample.kit');

  const tampered = structuredClone(baseDoc);
  tampered.entries[0].reviewStatus = 'revoked';
  assert.throws(() => verifyCatalog(tampered, pubPem), /CATALOG_SIGNATURE_INVALID/);
});

test('review-policy.json and update-policy.json contain Ed25519 public keys only', () => {
  for (const rel of ['packages/registry/review-policy.json', 'apps/desktop/update-policy.json']) {
    const policy = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
    assert.match(policy.publicKey, /^-----BEGIN PUBLIC KEY-----/);
    assert.doesNotMatch(policy.publicKey, /PRIVATE KEY/);
    assert.equal(policy.privateKey, undefined);
  }
});

test('runtime-lock.json parses cleanly and inspectRuntimes verifies Canvas Agent index hash', () => {
  const lock = loadRuntimeLock();
  assert.equal(lock.schemaVersion, 1);
  assert.equal(lock.runtimes.godot.version, '4.7.2');
  assert.equal(lock.runtimes.electron.version, '44.7.0');
  assert.equal(lock.runtimes.opencode.version, '1.18.32');

  const report = inspectRuntimes(root, lock);
  const canvasAgent = report.find(item => item.name === 'canvasAgent');
  assert.ok(canvasAgent);
  assert.equal(canvasAgent.status, 'VERIFIED');
});
