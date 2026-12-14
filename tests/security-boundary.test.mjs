import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { projectFile, engineAccess, assertProjectIdentity } = await import('../packages/hub/access.mjs');
const policy = require('../apps/desktop/policy.cjs');

test('projectFile allows safe relative files inside project root and blocks traversal or secrets', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kokora-access-test-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'scenes'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'scenes', 'main.tscn'), '[gd_scene format=3]\n');

    const okPath = projectFile(tmpDir, 'scenes/main.tscn');
    assert.equal(path.basename(okPath), 'main.tscn');

    assert.throws(() => projectFile(tmpDir, '../escape.txt'), /HUB_PATH_TRAVERSAL_DENIED/);
    assert.throws(() => projectFile(tmpDir, '.env'), /HUB_PRIVATE_FILE_DENIED/);
    assert.throws(() => projectFile(tmpDir, '.git/config'), /HUB_PRIVATE_FILE_DENIED/);
    assert.throws(() => projectFile(tmpDir, 'auth/providers.json'), /HUB_PRIVATE_FILE_DENIED/);
    assert.throws(() => projectFile(tmpDir, 'opencode.json'), /HUB_PRIVATE_FILE_DENIED/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('engineAccess enforces Godot 4.7.2 compatibility', () => {
  assert.throws(
    () => engineAccess('CREATE_BLANK', { engine: { status: 'AVAILABLE', version: '4.3.0' } }),
    /HUB_ENGINE_REQUIRED/
  );
  const ok = engineAccess('CREATE_BLANK', { engine: { status: 'AVAILABLE', version: '4.7.2' } });
  assert.equal(ok.allowed, true);
});

test('assertProjectIdentity verifies active project identity fields', () => {
  const actual = {
    projectId: 'p1',
    rootPath: '/tmp/p1',
    canvasId: 'c1',
    executorSessionId: 's1',
    status: 'ACTIVE',
  };
  assert.doesNotThrow(() => assertProjectIdentity(actual, { ...actual }));
  assert.throws(
    () => assertProjectIdentity(actual, { ...actual, projectId: 'other' }),
    /HUB_PROJECT_IDENTITY_MISMATCH/
  );
});

test('desktop policy blocks overlapping install/workspace paths and validates URLs', () => {
  const installRoot = path.resolve(os.tmpdir(), 'kokora-install');
  const validWorkspace = path.resolve(os.tmpdir(), 'kokora-workspace');
  assert.equal(policy.workspaceAllowed(validWorkspace, installRoot), true);
  assert.equal(policy.workspaceAllowed(installRoot, installRoot), false);
  assert.equal(policy.workspaceAllowed(path.join(installRoot, 'sub'), installRoot), false);

  assert.equal(policy.localNavigation('http://127.0.0.1:19300/hub/open', [19300, 19351]), true);
  assert.equal(policy.localNavigation('http://127.0.0.1:8080/hub/open', [19300, 19351]), false);
  assert.equal(policy.externalNavigation('https://github.com/jgd710-dev/KOKORA'), true);
  assert.equal(policy.externalNavigation('http://example.com'), false);
});
