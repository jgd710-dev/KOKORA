import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const modulesRoot = path.join(root, 'godot', 'modules');

const {
  contractVersion,
  safePackagePath,
  validateManifest,
  validateImportRequest,
  validateUninstallRequest,
} = await import('../packages/registry/tools/validate-manifest.mjs');
const {
  signingPayload,
  verifyCatalog,
  createReviewCatalog,
} = await import('../packages/registry/review-catalog.mjs');

const EXPECTED_PACKS = {
  foundation: {
    packageId: 'kokora.modules.foundation',
    modules: ['COMBAT-001', 'CTRL-001', 'CTRL-002', 'HUD-001', 'INV-001', 'INV-002', 'VFX-001'],
  },
  expansion: {
    packageId: 'kokora.modules.expansion',
    modules: ['MAP-001', 'QUEST-001', 'QUESTUI-001', 'SAVE-001', 'STAT-001', 'TREE-001'],
  },
  mechanisms: {
    packageId: 'kokora.modules.mechanisms',
    modules: ['ART-001', 'DLG-001', 'LIT-001', 'PCAM-001', 'STATE-001', 'TERRAIN-001'],
  },
};

function signCatalog(doc, privateKey) {
  const signed = { ...doc, signature: '' };
  signed.signature = crypto.sign(null, signingPayload(signed), privateKey).toString('base64');
  return signed;
}

function makeMockFetcher(responder) {
  return async (url, init) => {
    const out = await responder(url, init);
    const bodyText = typeof out.body === 'string' ? out.body : JSON.stringify(out.body);
    return {
      ok: out.status >= 200 && out.status < 300,
      status: out.status,
      body: Readable.from([Buffer.from(bodyText, 'utf8')]),
    };
  };
}

// ============================================================================
// Block 1: Built-in Godot Modules (19 modules across 3 packs)
// ============================================================================

test('godot/modules/catalog.json declares 3 packs totaling 19 modules with pack metadata files', () => {
  const catalogPath = path.join(modulesRoot, 'catalog.json');
  assert.equal(fs.existsSync(catalogPath), true, 'catalog.json must exist');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

  assert.equal(catalog.schema, 1);
  assert.equal(Array.isArray(catalog.packages), true);
  assert.equal(catalog.packages.length, 3);

  let totalModules = 0;
  for (const [packKey, spec] of Object.entries(EXPECTED_PACKS)) {
    const entry = catalog.packages.find((p) => p.packageId === spec.packageId);
    assert.ok(entry, `Missing catalog entry for ${spec.packageId}`);
    assert.equal(entry.modules, spec.modules.length);
    assert.match(entry.sha256, /^[a-f0-9]{64}$/);
    totalModules += entry.modules;

    const packDir = path.join(modulesRoot, packKey);
    for (const requiredFile of ['manifest.json', 'integrity.json', 'LICENSE.md', 'PROVENANCE.json', 'cover.png']) {
      const full = path.join(packDir, requiredFile);
      assert.equal(fs.existsSync(full), true, `Missing ${packKey}/${requiredFile}`);
      assert.ok(fs.statSync(full).size > 0, `Empty ${packKey}/${requiredFile}`);
    }
  }
  assert.equal(totalModules, 19);
});

test('all 3 Godot module pack manifests pass validateManifest() and asset references exist', () => {
  for (const [packKey, spec] of Object.entries(EXPECTED_PACKS)) {
    const packDir = path.join(modulesRoot, packKey);
    const manifest = JSON.parse(fs.readFileSync(path.join(packDir, 'manifest.json'), 'utf8'));

    const validation = validateManifest(manifest);
    assert.equal(
      validation.ok,
      true,
      `${packKey}/manifest.json failed validation: ${JSON.stringify(validation.errors)}`
    );
    assert.equal(manifest.packageId, spec.packageId);
    assert.equal(manifest.assets.length, spec.modules.length);

    for (const asset of manifest.assets) {
      assert.equal(safePackagePath(asset.ref), true);
      assert.equal(fs.existsSync(path.join(packDir, asset.ref)), true, `Missing asset ref ${packKey}/${asset.ref}`);

      assert.ok(asset.moduleDescriptorRef, `Missing moduleDescriptorRef on ${asset.assetKey}`);
      assert.equal(
        fs.existsSync(path.join(packDir, asset.moduleDescriptorRef)),
        true,
        `Missing descriptor ${packKey}/${asset.moduleDescriptorRef}`
      );

      for (const dep of asset.dependsOn) {
        assert.equal(safePackagePath(dep), true);
        assert.equal(fs.existsSync(path.join(packDir, dep)), true, `Missing dep ${packKey}/${dep}`);
      }
    }
  }
});

test('godot/modules contains exact 7 foundation, 6 expansion, and 6 mechanisms directories', () => {
  let totalCount = 0;
  for (const [packKey, spec] of Object.entries(EXPECTED_PACKS)) {
    const packModulesDir = path.join(modulesRoot, packKey, 'modules');
    const actualDirs = fs
      .readdirSync(packModulesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    assert.deepEqual(actualDirs, [...spec.modules].sort(), `Mismatch in ${packKey}/modules`);
    totalCount += actualDirs.length;
  }
  assert.equal(totalCount, 19);
});

test('all 19 built-in Godot modules have valid module.json, entry, runtimeFiles, README-AI.md, and preview assets', () => {
  let checked = 0;
  for (const [packKey, spec] of Object.entries(EXPECTED_PACKS)) {
    for (const moduleId of spec.modules) {
      const modDir = path.join(modulesRoot, packKey, 'modules', moduleId);
      const descriptorPath = path.join(modDir, 'module.json');
      assert.equal(fs.existsSync(descriptorPath), true, `Missing module.json for ${packKey}/${moduleId}`);

      const mod = JSON.parse(fs.readFileSync(descriptorPath, 'utf8'));
      assert.equal(mod.schema, 'kokora.game-module/1');
      assert.equal(mod.moduleId, moduleId);
      assert.equal(mod.godotVersion, '4.7.2');
      assert.equal(typeof mod.displayName, 'string');
      assert.ok(mod.displayName.trim().length > 0);
      assert.equal(typeof mod.description, 'string');
      assert.ok(mod.description.trim().length > 0);

      // Entry and runtimeFiles
      assert.equal(safePackagePath(mod.entry), true, `Invalid entry path in ${moduleId}`);
      assert.equal(fs.existsSync(path.join(modDir, mod.entry)), true, `Missing entry ${mod.entry} in ${moduleId}`);
      assert.equal(Array.isArray(mod.runtimeFiles) && mod.runtimeFiles.length > 0, true);
      for (const rf of mod.runtimeFiles) {
        assert.equal(safePackagePath(rf), true, `Unsafe runtimeFile ${rf} in ${moduleId}`);
        assert.equal(fs.existsSync(path.join(modDir, rf)), true, `Missing runtimeFile ${rf} in ${moduleId}`);
      }

      // README-AI documentation
      const readmeName = mod.readmeAI || 'README-AI.md';
      const readmePath = path.join(modDir, readmeName);
      assert.equal(fs.existsSync(readmePath), true, `Missing ${readmeName} in ${moduleId}`);
      const readmeText = fs.readFileSync(readmePath, 'utf8').trim();
      assert.ok(readmeText.length > 50, `README-AI.md too short in ${moduleId}`);

      // Preview cover (and optional video)
      const coverName = mod.preview?.cover || 'preview.png';
      const coverPath = path.join(modDir, coverName);
      assert.equal(fs.existsSync(coverPath), true, `Missing preview cover ${coverName} in ${moduleId}`);
      assert.ok(fs.statSync(coverPath).size > 0);
      if (mod.preview?.video) {
        const videoPath = path.join(modDir, mod.preview.video);
        assert.equal(fs.existsSync(videoPath), true, `Missing preview video ${mod.preview.video} in ${moduleId}`);
      }

      checked++;
    }
  }
  assert.equal(checked, 19);
});

// ============================================================================
// Block 2: Registry Manifest Validator & Ed25519 Catalog Verification
// ============================================================================

test('safePackagePath accepts clean relative paths and rejects traversal, backslashes, and reserved names', () => {
  assert.equal(safePackagePath('modules/COMBAT-001/module.json'), true);
  assert.equal(safePackagePath('scenes/main.tscn'), true);

  for (const unsafe of [
    '',
    '   ',
    '/abs/path.gd',
    '../escape.gd',
    'a\\b.gd',
    'a:b.gd',
    'CON',
    'sub/NUL.txt',
    'trailing.',
    'trailing ',
  ]) {
    assert.equal(safePackagePath(unsafe), false, `Expected unsafe path to be rejected: ${JSON.stringify(unsafe)}`);
  }
});

test('validateManifest accepts valid asset_pack and toolkit manifests and rejects malformed fields', () => {
  const validAssetPack = {
    schemaVersion: contractVersion,
    packageId: 'kokora.test.pack',
    packageVersion: '1.0.0',
    displayName: 'Test Pack',
    packageType: 'asset_pack',
    requires: [],
    assets: [
      {
        assetKey: 'hero_idle',
        ref: 'sprites/hero.png',
        sha256: 'b'.repeat(64),
        bytes: 128,
        dependsOn: [],
        semanticType: 'SPRITE',
        placeable: true,
      },
    ],
  };
  assert.equal(validateManifest(validAssetPack).ok, true);

  const validToolkit = {
    ...validAssetPack,
    packageId: 'kokora.test.toolkit',
    packageType: 'toolkit',
    starter: {
      root: '.',
      scene: 'res://main.tscn',
      closure: 'closure.json',
    },
  };
  assert.equal(validateManifest(validToolkit).ok, true);

  // Reject wrong schemaVersion
  assert.equal(validateManifest({ ...validAssetPack, schemaVersion: '9.9.9' }).ok, false);

  // Reject duplicate assetKey
  const dupKey = structuredClone(validAssetPack);
  dupKey.assets.push({ ...validAssetPack.assets[0], ref: 'sprites/hero2.png' });
  const dupRes = validateManifest(dupKey);
  assert.equal(dupRes.ok, false);
  assert.ok(dupRes.errors.some((e) => e.code === 'ASSET_KEY_DUPLICATE'));

  // Reject invalid sha256 & unsafe ref
  const badAsset = structuredClone(validAssetPack);
  badAsset.assets[0].sha256 = 'not-a-sha256';
  badAsset.assets[0].ref = '../secret.png';
  const badRes = validateManifest(badAsset);
  assert.equal(badRes.ok, false);
  assert.ok(badRes.errors.some((e) => e.code === 'HASH_INVALID'));
  assert.ok(badRes.errors.some((e) => e.code === 'UNSAFE_PATH'));

  // Reject toolkit without starter
  const missingStarter = structuredClone(validToolkit);
  delete missingStarter.starter;
  assert.equal(validateManifest(missingStarter).ok, false);
});

test('validateImportRequest and validateUninstallRequest enforce request contracts', () => {
  const validImport = {
    packageId: 'kokora.test.pack',
    packageVersion: '1.0.0',
    projectId: 'proj-1',
    operationId: 'op-1',
    by: 'user',
    assetIds: ['kokora.test.pack:hero_idle'],
  };
  assert.equal(validateImportRequest(validImport).ok, true);

  assert.equal(
    validateImportRequest({ ...validImport, assetIds: ['other.pack:hero_idle'] }).ok,
    false
  );
  assert.equal(
    validateImportRequest({ ...validImport, assetIds: ['kokora.test.pack:hero_idle', 'kokora.test.pack:hero_idle'] }).ok,
    false
  );

  const validUninstall = {
    packageId: 'kokora.test.pack',
    packageVersion: '1.0.0',
    operationId: 'op-2',
    mode: 'remove',
    installIntegritySha256: 'c'.repeat(64),
    inspectionId: 'insp-1',
  };
  assert.equal(validateUninstallRequest(validUninstall).ok, true);

  const missingInspection = { ...validUninstall };
  delete missingInspection.inspectionId;
  assert.equal(validateUninstallRequest(missingInspection).ok, false);
});

test('packages/registry/review-policy.json parses as valid Ed25519 SPKI public key over HTTPS', () => {
  const policyPath = path.join(root, 'packages', 'registry', 'review-policy.json');
  const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));

  assert.equal(policy.schemaVersion, 1);
  const parsedUrl = new URL(policy.url);
  assert.equal(parsedUrl.protocol, 'https:');
  assert.equal(parsedUrl.username, '');
  assert.equal(parsedUrl.password, '');
  assert.equal(parsedUrl.port, '');

  const keyObj = crypto.createPublicKey(policy.publicKey);
  assert.equal(keyObj.type, 'public');
  assert.equal(keyObj.asymmetricKeyType, 'ed25519');
  assert.equal(policy.privateKey, undefined);
});

test('verifyCatalog accepts valid Ed25519 signature and rejects tampering, wrong key, duplicates, and unsafe starter', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const { publicKey: otherPublicKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
  const otherPubPem = otherPublicKey.export({ type: 'spki', format: 'pem' });

  const base = signCatalog(
    {
      schemaVersion: 1,
      revision: 3,
      publishedAt: '2026-12-10T00:00:00Z',
      entries: [
        {
          toolkitId: 'kokora.starter.platformer',
          toolkitVersion: '1.2.0',
          zipSha256: 'd'.repeat(64),
          requiredGodotVersion: '4.7.2',
          minimumClientVersion: '1.2.0',
          reviewStatus: 'approved',
          evidence: 'ci-verified',
          starter: 'scenes/main.tscn',
        },
      ],
    },
    privateKey
  );

  const verified = verifyCatalog(base, pubPem);
  assert.equal(verified.revision, 3);
  assert.equal(verified.entries[0].reviewStatus, 'approved');

  // Tamper hash
  const tamperedHash = structuredClone(base);
  tamperedHash.entries[0].zipSha256 = 'e'.repeat(64);
  assert.throws(() => verifyCatalog(tamperedHash, pubPem), /CATALOG_SIGNATURE_INVALID/);

  // Tamper reviewStatus
  const tamperedStatus = structuredClone(base);
  tamperedStatus.entries[0].reviewStatus = 'revoked';
  assert.throws(() => verifyCatalog(tamperedStatus, pubPem), /CATALOG_SIGNATURE_INVALID/);

  // Wrong public key
  assert.throws(() => verifyCatalog(base, otherPubPem), /CATALOG_SIGNATURE_INVALID/);

  // Duplicate entry (even if re-signed)
  const dupDoc = signCatalog(
    {
      ...base,
      entries: [base.entries[0], { ...base.entries[0] }],
    },
    privateKey
  );
  assert.throws(() => verifyCatalog(dupDoc, pubPem), /CATALOG_DUPLICATE/);

  // Unsafe starter traversal (even if re-signed)
  const unsafeStarter = signCatalog(
    {
      ...base,
      entries: [{ ...base.entries[0], starter: '../evil.tscn' }],
    },
    privateKey
  );
  assert.throws(() => verifyCatalog(unsafeStarter, pubPem), /CATALOG_ENTRY_INVALID/);
});

test('createReviewCatalog handles offline refresh, lookup states, rollback rejection, and revocation retention', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kokora-catalog-test-'));

  try {
    let nextDoc = signCatalog(
      {
        schemaVersion: 1,
        revision: 2,
        publishedAt: '2026-12-10T00:00:00Z',
        entries: [
          {
            toolkitId: 'kit.approved',
            toolkitVersion: '1.0.0',
            zipSha256: '1'.repeat(64),
            requiredGodotVersion: '4.7.2',
            minimumClientVersion: '1.2.0',
            reviewStatus: 'approved',
            evidence: 'verified',
            starter: '.',
          },
          {
            toolkitId: 'kit.revoked',
            toolkitVersion: '1.0.0',
            zipSha256: '2'.repeat(64),
            requiredGodotVersion: '4.7.2',
            minimumClientVersion: '1.2.0',
            reviewStatus: 'revoked',
            evidence: 'recalled',
            starter: '.',
          },
          {
            toolkitId: 'kit.future',
            toolkitVersion: '2.0.0',
            zipSha256: '3'.repeat(64),
            requiredGodotVersion: '4.7.2',
            minimumClientVersion: '9.0.0',
            reviewStatus: 'approved',
            evidence: 'future-client',
            starter: '.',
          },
        ],
      },
      privateKey
    );

    const catalog = createReviewCatalog({
      cacheFile: path.join(tmpDir, 'catalog-cache.json'),
      publicKey: pubPem,
      url: 'https://kokorahub.com/updates/toolkits.json',
      clientVersion: '1.2.2',
      fetcher: makeMockFetcher(async () => ({ status: 200, body: nextDoc })),
    });

    const s1 = await catalog.refresh();
    assert.equal(s1.verified, true);
    assert.equal(s1.revision, 2);
    assert.equal(s1.error, null);

    assert.equal(catalog.lookup('kit.approved', '1.0.0')?.status, 'approved');
    assert.equal(catalog.lookup('kit.revoked', '1.0.0')?.status, 'revoked');
    assert.equal(catalog.lookup('kit.future', '2.0.0')?.status, 'incompatible');
    assert.equal(catalog.lookup('kit.missing', '1.0.0'), null);

    // Reject revision rollback (revision 1 < current revision 2)
    nextDoc = signCatalog({ ...nextDoc, revision: 1 }, privateKey);
    const rollbackStatus = await catalog.refresh();
    assert.equal(rollbackStatus.revision, 2);
    assert.match(rollbackStatus.error, /CATALOG_ROLLBACK_OR_CONFLICT/);

    // Reject silent removal of previously revoked entry in revision 3
    nextDoc = signCatalog(
      {
        ...nextDoc,
        revision: 3,
        entries: nextDoc.entries.filter((e) => e.toolkitId !== 'kit.revoked'),
      },
      privateKey
    );
    const revocationRemoved = await catalog.refresh();
    assert.equal(revocationRemoved.revision, 2);
    assert.match(revocationRemoved.error, /CATALOG_REVOCATION_REMOVED/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
