// Shared metadata commits for personal assets and V2 import receipts.
// Existing per-project Worker queue owns serialization; no second lock or database.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { projectWork } from "../project-work.mjs";
import { projectFile } from "../access.mjs";
import { atomicJson } from "../../settings/ownership.mjs";
import { validateProjectAssets } from "../../registry/tools/validate-manifest.mjs";
const digest = (v) => crypto.createHash("sha256").update(v).digest("hex");
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const same = (a, b) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function canonical(v) {
  return Array.isArray(v)
    ? v.map(canonical)
    : object(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v;
}
const messages = {
  ASSET_RECORD_CONFLICT: "素材记录已被其他操作修改，请重新读取后合并重试。",
  ASSET_RECORD_PROJECT_MISMATCH: "素材记录与请求工程不一致，未写入。",
  ASSET_RECORD_INVALID: "工程素材记录格式不完整，原文件保持。",
  ASSET_RECORD_PATH_INVALID: "素材记录路径含不安全链接或不属于当前工程。",
  ASSET_RECORD_SCHEMA_UNSUPPORTED: "素材记录版本较新，不能降级覆盖。",
  ASSET_RECEIPT_CONFLICT: "相同来源身份的收据内容不同，请核对后再更新。",
  ASSET_RECORD_RECOVERY_CONFLICT:
    "中断记录与当前文件不一致，请保留现场，不自动回滚。",
  ASSET_RECORD_WRITE_FAILED:
    "素材记录保存失败，原数据保留；请重新读取确认状态。",
};
export class AssetRecordError extends Error {
  constructor(code, detail) {
    super(messages[code] || code);
    this.code = code;
    this.detail = detail;
  }
}
const fail = (code, detail) => {
  throw new AssetRecordError(code, detail);
};
function context(args, create = false) {
  const p = args.project;
  if (
    !p ||
    typeof p.projectId !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(p.projectId) ||
    p.projectId !== args.projectId ||
    typeof p.rootPath !== "string" ||
    !path.isAbsolute(p.rootPath) ||
    typeof args.state !== "string" ||
    !path.isAbsolute(args.state)
  )
    fail("ASSET_RECORD_PROJECT_MISMATCH");
  const root = fs.realpathSync(p.rootPath);
  if (root.toLowerCase() !== path.resolve(p.rootPath).toLowerCase())
    fail("ASSET_RECORD_PATH_INVALID");
  const file = projectFile(root, ".kokora/assets.json"),
    dir = path.dirname(file);
  for (const f of [dir, file])
    if (fs.existsSync(f) && fs.lstatSync(f).isSymbolicLink())
      fail("ASSET_RECORD_PATH_INVALID");
  if (create) {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.realpathSync(dir).toLowerCase() !== dir.toLowerCase())
      fail("ASSET_RECORD_PATH_INVALID");
  }
  const stateRoot = fs.realpathSync(args.state);
  if (stateRoot.toLowerCase() !== path.resolve(args.state).toLowerCase())
    fail("ASSET_RECORD_PATH_INVALID");
  const stateRelative = path.relative(root, stateRoot);
  if (
    !(
      stateRelative === ".." ||
      stateRelative.startsWith(".." + path.sep) ||
      path.isAbsolute(stateRelative)
    )
  )
    fail("ASSET_RECORD_PATH_INVALID");
  const owner = digest(root.toLowerCase() + "\0" + p.projectId),
    journalDir = path.dirname(
      projectFile(stateRoot, "asset-records/" + owner + "/pending.json"),
    ),
    journal = path.join(journalDir, "pending.json");
  if (create) {
    fs.mkdirSync(journalDir, { recursive: true });
    if (
      fs.realpathSync(journalDir).toLowerCase() !==
      path.resolve(journalDir).toLowerCase()
    )
      fail("ASSET_RECORD_PATH_INVALID");
  }
  return {
    root,
    file,
    dir,
    owner,
    journalDir,
    journal,
    projectId: p.projectId,
  };
}
function inspect(ctx) {
  let raw;
  try {
    raw = fs.readFileSync(ctx.file);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    return {
      projectId: ctx.projectId,
      rootPath: ctx.root,
      exists: false,
      fingerprint: null,
      revision: 0,
      data: { projectId: ctx.projectId, assets: [], imports: [] },
      text: null,
    };
  }
  const text = raw.toString("utf8");
  let data;
  try {
    if (!Buffer.from(text).equals(raw)) throw Error();
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    fail("ASSET_RECORD_INVALID");
  }
  if (
    !object(data) ||
    (data.projectId !== undefined && data.projectId !== ctx.projectId)
  )
    fail("ASSET_RECORD_PROJECT_MISMATCH");
  if (
    (data.assets !== undefined && !Array.isArray(data.assets)) ||
    (data.imports !== undefined && !Array.isArray(data.imports)) ||
    (data.revision !== undefined &&
      (!Number.isSafeInteger(data.revision) || data.revision < 0))
  )
    fail("ASSET_RECORD_INVALID");
  return {
    projectId: ctx.projectId,
    rootPath: ctx.root,
    exists: true,
    fingerprint: digest(raw),
    revision: data.revision ?? 0,
    data: { ...data, assets: data.assets ?? [], imports: data.imports ?? [] },
    text,
  };
}
function checkBase(ctx, current, base) {
  if (
    !base ||
    base.projectId !== ctx.projectId ||
    base.rootPath?.toLowerCase() !== ctx.root.toLowerCase()
  )
    fail("ASSET_RECORD_PROJECT_MISMATCH");
  if (
    base.exists !== current.exists ||
    base.fingerprint !== current.fingerprint ||
    base.revision !== current.revision
  )
    fail("ASSET_RECORD_CONFLICT", { retryable: true });
}
function cleanup(ctx, j) {
  const tmp = path.join(ctx.dir, ".assets-" + j.id + ".tmp");
  if (fs.existsSync(tmp)) {
    if (digest(fs.readFileSync(tmp)) !== j.afterFingerprint)
      fail("ASSET_RECORD_RECOVERY_CONFLICT");
    fs.unlinkSync(tmp);
  }
  fs.unlinkSync(ctx.journal);
}
function validReceipt(ctx, j) {
  if (
    !object(j) ||
    j.owner !== ctx.owner ||
    j.projectId !== ctx.projectId ||
    !/^[-a-f0-9]{36}$/.test(j.id) ||
    !/^[-a-f0-9]{64}$/.test(j.afterFingerprint) ||
    typeof j.beforeExists !== "boolean" ||
    !Number.isSafeInteger(j.beforeRevision) ||
    j.beforeRevision < 0 ||
    j.afterRevision !== j.beforeRevision + 1
  )
    fail("ASSET_RECORD_RECOVERY_CONFLICT");
  if (j.beforeExists) {
    if (
      typeof j.beforeText !== "string" ||
      digest(j.beforeText) !== j.beforeFingerprint
    )
      fail("ASSET_RECORD_RECOVERY_CONFLICT");
    let previous;
    try {
      previous = JSON.parse(j.beforeText.replace(/^\uFEFF/, ""));
    } catch {
      fail("ASSET_RECORD_RECOVERY_CONFLICT");
    }
    if (
      !object(previous) ||
      (previous.projectId !== undefined && previous.projectId !== ctx.projectId)
    )
      fail("ASSET_RECORD_RECOVERY_CONFLICT");
  } else if (
    j.beforeText !== null ||
    j.beforeFingerprint !== null ||
    j.beforeRevision !== 0
  )
    fail("ASSET_RECORD_RECOVERY_CONFLICT");
  return j;
}
function pending(ctx) {
  if (!fs.existsSync(ctx.journal)) return null;
  let j;
  try {
    j = JSON.parse(fs.readFileSync(ctx.journal, "utf8"));
  } catch {
    fail("ASSET_RECORD_RECOVERY_CONFLICT");
  }
  return validReceipt(ctx, j);
}
export function recoverAssetRecordsCore(args) {
  const ctx = context(args),
    j = pending(ctx);
  if (!j) return { status: "NONE", projectId: ctx.projectId };
  const current = inspect(ctx);
  let status;
  if (current.fingerprint === j.afterFingerprint) status = "COMMITTED";
  else if (
    current.fingerprint === j.beforeFingerprint &&
    current.exists === j.beforeExists
  )
    status = "NOT_APPLIED";
  else fail("ASSET_RECORD_RECOVERY_CONFLICT");
  if (status === "COMMITTED") remember(ctx, j);
  cleanup(ctx, j);
  return { status, projectId: ctx.projectId, receipt: j };
}
export function readAssetRecordsCore(args) {
  return inspect(context(args));
}
const receiptKey = (a) =>
  JSON.stringify([
    a.assetId,
    a.source?.packageVersion ?? null,
    a.source?.sha256 ?? null,
    (Array.isArray(a.files) ? a.files : []).find((f) => f?.role === "primary")
      ?.path,
  ]);
function mergeList(old, incoming, key, code) {
  if (!Array.isArray(incoming)) fail("ASSET_RECORD_INVALID");
  const result = structuredClone(old);
  for (const entry of incoming) {
    if (!object(entry)) fail("ASSET_RECORD_INVALID");
    const k = key(entry);
    if (k === undefined) fail("ASSET_RECORD_INVALID");
    const found = result.find((e) => key(e) === k);
    if (found) {
      const withoutTime = (v) => {
        const { observedAt, ...rest } = v;
        return rest;
      };
      if (!same(withoutTime(found), withoutTime(entry))) fail(code);
    } else result.push(structuredClone(entry));
  }
  return result;
}
function validate(data) {
  const result = validateProjectAssets(data);
  if (!result.ok) fail("ASSET_RECORD_INVALID", { errors: result.errors });
}
// Hooks are core-only test seams, never accepted from the Worker/API payload.
function publish(args, base, data, hooks = {}) {
  const ctx = context(args, true),
    current = inspect(ctx);
  checkBase(ctx, current, base);
  if (data.revision !== current.revision + 1) fail("ASSET_RECORD_INVALID");
  validate(data);
  const id = crypto.randomUUID(),
    afterText = JSON.stringify(data, null, 2),
    j = {
      id,
      owner: ctx.owner,
      projectId: ctx.projectId,
      beforeExists: current.exists,
      beforeRevision: current.revision,
      beforeFingerprint: current.fingerprint,
      beforeText: current.text,
      afterFingerprint: digest(afterText),
      afterRevision: data.revision,
    };
  const tmp = path.join(ctx.dir, ".assets-" + id + ".tmp");
  let committed = false;
  atomicJson(ctx.journal, j);
  try {
    atomicJson(tmp, data);
    if (digest(fs.readFileSync(tmp)) !== j.afterFingerprint)
      fail("ASSET_RECORD_WRITE_FAILED");
    hooks.staged?.({ file: ctx.file, tmp });
    // Revalidate the actual target and filesystem boundary immediately before publish.
    context(args);
    checkBase(ctx, inspect(ctx), base);
    if (current.exists) {
      fs.renameSync(tmp, ctx.file);
      committed = true;
    } else {
      fs.linkSync(tmp, ctx.file);
      committed = true;
      fs.unlinkSync(tmp);
    } // exclusive atomic creation, never overwrite a racing creator
    hooks.committed?.({ file: ctx.file });
    if (digest(fs.readFileSync(ctx.file)) !== j.afterFingerprint)
      fail("ASSET_RECORD_RECOVERY_CONFLICT");
    remember(ctx, j);
    cleanup(ctx, j);
    return { changed: true, snapshot: inspect(ctx), receipt: j };
  } catch (error) {
    // Never restore over a later external edit. A terminated worker leaves the journal for explicit recovery.
    if (!committed) {
      cleanup(ctx, j);
      throw error instanceof AssetRecordError
        ? error
        : new AssetRecordError("ASSET_RECORD_WRITE_FAILED", {
            ioCode: error.code,
          });
    }
    if (inspect(ctx).fingerprint !== j.afterFingerprint)
      fail("ASSET_RECORD_RECOVERY_CONFLICT");
    // The commit is already real; report that fact instead of calling it a cancelled/nonexistent write.
    throw new AssetRecordError("ASSET_RECORD_WRITE_FAILED", {
      committed: true,
      recoverable: true,
    });
  }
}
export function mergeAssetRecordsCore(args, hooks = {}) {
  recoverAssetRecordsCore(args);
  const ctx = context(args),
    current = inspect(ctx);
  checkBase(ctx, current, args.baseline);
  if (
    current.data.schemaVersion !== undefined &&
    !["0.1.0", "0.2.0"].includes(current.data.schemaVersion)
  )
    fail("ASSET_RECORD_SCHEMA_UNSUPPORTED");
  const assets = mergeList(
      current.data.assets,
      args.assets ?? [],
      (a) => a?.assetId,
      "ASSET_RECEIPT_CONFLICT",
    ),
    imports = mergeList(
      args.extendImports ? current.data.imports.map(old=>{
        const next=args.imports?.find(next=>receiptKey(old)===receiptKey(next));
        if(!next)return old;
        // Extend a verified closure in place: keep order and never discard old files.
        if(!old.files.every(f=>next.files.some(n=>same(n,f))))fail("ASSET_RECEIPT_CONFLICT");
        return next;
      }) : current.data.imports,
      args.imports ?? [],
      receiptKey,
      "ASSET_RECEIPT_CONFLICT",
    );
  if (same(assets, current.data.assets) && same(imports, current.data.imports))
    return { changed: false, snapshot: current, receipt: null };
  const data = {
    ...current.data,
    schemaVersion: "0.2.0",
    projectId: ctx.projectId,
    assets,
    imports,
    revision: current.revision + 1,
  };
  return publish(args, current, data, hooks);
}
export function undoAssetRecordsCore(args, hooks = {}) {
  recoverAssetRecordsCore(args);
  const ctx = context(args),
    r = args.receipt,
    current = inspect(ctx);
  if (!r || r.owner !== ctx.owner || r.projectId !== ctx.projectId)
    fail("ASSET_RECORD_PROJECT_MISMATCH");
  validReceipt(ctx, r);
  if (
    current.fingerprint !== r.afterFingerprint ||
    current.revision !== r.afterRevision
  )
    fail("ASSET_RECORD_CONFLICT");
  const previous =
    r.beforeText === null
      ? { assets: [], imports: [] }
      : JSON.parse(r.beforeText.replace(/^\uFEFF/, ""));
  return publish(
    args,
    current,
    {
      ...previous,
      schemaVersion: "0.2.0",
      projectId: ctx.projectId,
      revision: current.revision + 1,
      assets: previous.assets ?? [],
      imports: previous.imports ?? [],
    },
    hooks,
  );
}
// Keep only the most recent trusted before-image in the existing private state.
// Browser callers receive an opaque receipt id, never a writable beforeText payload.
function remember(ctx, receipt) {
  atomicJson(projectFile(path.dirname(ctx.journal), "last.json"), receipt);
}
export function assetRecordStatusCore(args) {
  const recovery = recoverAssetRecordsCore(args), ctx = context(args), snapshot = inspect(ctx);
  const file = fs.existsSync(path.dirname(ctx.journal)) ? projectFile(path.dirname(ctx.journal), "last.json") : null;
  let last = null;
  if (file && fs.existsSync(file)) {
    try { last = validReceipt(ctx, JSON.parse(fs.readFileSync(file, "utf8"))); }
    catch { fail("ASSET_RECORD_RECOVERY_CONFLICT"); }
  }
  return { snapshot, recovery: recovery.status,
    receiptId: last && last.afterFingerprint === snapshot.fingerprint && last.afterRevision === snapshot.revision ? last.id : null };
}
export function undoLastAssetRecordsCore(args) {
  const status = assetRecordStatusCore(args);
  if (!args.receiptId || status.receiptId !== args.receiptId) fail("ASSET_RECORD_CONFLICT");
  const ctx = context(args), file = projectFile(path.dirname(ctx.journal), "last.json");
  return undoAssetRecordsCore({...args,receipt:validReceipt(ctx,JSON.parse(fs.readFileSync(file,"utf8")))});
}
export function updatePersonalAssetCore(args, hooks = {}) {
  recoverAssetRecordsCore(args);
  const ctx = context(args), current = inspect(ctx);
  checkBase(ctx, current, args.baseline);
  if (current.data.schemaVersion !== undefined && !["0.1.0","0.2.0"].includes(current.data.schemaVersion)) fail("ASSET_RECORD_SCHEMA_UNSUPPORTED");
  const index = current.data.assets.findIndex(a => a.assetId === args.asset?.assetId), old = current.data.assets[index];
  if (index < 0 || old.source?.kind !== "PROJECT") fail("ASSET_RECORD_INVALID");
  // Updates may change presentation settings, never asset/source/file identity or discard extensions.
  const editable = new Set(["displayName","mediaKind","semanticCategory","semanticType","category","displaySize","pivot","presentationRefs","primaryDefinitionId","animationStates"]);
  for (const key of new Set([...Object.keys(old),...Object.keys(args.asset)]))
    if (!editable.has(key) && !same(old[key],args.asset[key])) fail("ASSET_RECORD_INVALID");
  if (same(old,args.asset)) return {changed:false,snapshot:current,receipt:null};
  const assets = structuredClone(current.data.assets);assets[index] = structuredClone(args.asset);
  return publish(args,current,{...current.data,projectId:ctx.projectId,schemaVersion:"0.2.0",revision:current.revision+1,assets},hooks);
}
export function createAssetRecordStore({ project, state }) {
  const root = fs.realpathSync(project.rootPath),
    common = {
      project: { projectId: project.projectId, rootPath: root },
      projectId: project.projectId,
      state,
    };
  context(common);
  return {
    status: (options) => projectWork("asset-record-status", common, options),
    undoLast: (receiptId, options) => projectWork("asset-record-undo-last", {...common,receiptId}, options),
    read: (options) => projectWork("asset-record-read", common, options),
    merge: (baseline, { assets = [], imports = [] } = {}, options) =>
      projectWork(
        "asset-record-merge",
        { ...common, baseline, assets, imports },
        options,
      ),
    undo: (receipt, options) =>
      projectWork("asset-record-undo", { ...common, receipt }, options),
    recover: (options) => projectWork("asset-record-recover", common, options),
  };
}
