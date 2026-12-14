// Task receipt persistence only. Never remove the destination or infer task success.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const snapshots = new WeakMap();
const held = new Set();
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const wait = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const isTaskStateFile = file => path.basename(file).toLowerCase() === 'godot-task.json';
function failure(code, file, cause, extra = {}) {
  const error = new Error(`${code}: ${file}${cause?.code ? ' (' + cause.code + ')' : ''}; task state was not confirmed; reconcile before resubmitting.`);
  Object.assign(error, {code, file, recoverable:true, nativeCode:cause?.code, ...extra});
  if (cause) error.cause = cause;
  return error;
}
function owner(value) {
  const frozen = value.metroidvaniaPlan?.frozen || value.platformerPlan?.frozen || value.arenaPlan?.frozen;
  return {projectId:value.projectId ?? frozen?.projectId ?? null,
    sessionId:value.sessionId ?? frozen?.sessionId ?? null, turn:value.turn ?? frozen?.turn ?? null};
}
const sameOwner = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function current(file) {
  try {
    const bytes = fs.readFileSync(file);
    const value=JSON.parse(bytes);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Task state must be an object');
    return {hash:hash(bytes), value, file:path.resolve(file)};
  } catch (error) {
    if (error.code === 'ENOENT') return {hash:null, value:null, file:path.resolve(file)};
    throw failure('TASK_STATE_READ_FAILED', file, error);
  }
}
export function readTaskState(file) {
  const state = current(file);
  if (!state.value) throw failure('TASK_STATE_MISSING', file);
  snapshots.set(state.value, {file:state.file, hash:state.hash, owner:owner(state.value)});
  return state.value;
}
export function taskStateVersion(file) { return current(file).hash; }
function withLock(file, value, action) {
  const key = path.resolve(file).toLowerCase(), lock = file + '.write.lock';
  if (held.has(key)) throw failure('TASK_STATE_BUSY', file);
  const token = crypto.randomUUID();
  let descriptor;
  for (let attempt = 0; attempt < 11; attempt++) {
    try { descriptor = fs.openSync(lock, 'wx'); break; }
    catch (error) {
      if (error.code !== 'EEXIST') throw failure('TASK_STATE_LOCK_FAILED', file, error);
      if (attempt === 10) throw failure('TASK_STATE_BUSY', file, error, {lockPath:lock});
      wait(20);
    }
  }
  held.add(key);
  let primaryError;
  try {
    fs.writeFileSync(descriptor, JSON.stringify({pid:process.pid, token, owner:owner(value)}));
    fs.closeSync(descriptor); descriptor = undefined;
    return action();
  } catch (error) {
    primaryError=error;
    throw error;
  } finally {
    held.delete(key);
    try {
      if (descriptor !== undefined) fs.closeSync(descriptor);
      // Only our own lock is released. An orphaned/foreign lock is never broken.
      const record = JSON.parse(fs.readFileSync(lock, 'utf8'));
      if (record.token !== token) throw failure('TASK_STATE_LOCK_CHANGED', file, null, {lockPath:lock});
      fs.unlinkSync(lock);
    } catch (error) {
      if (primaryError) primaryError.lockReleaseError=error.code || error.message;
      else throw failure('TASK_STATE_LOCK_RELEASE_FAILED', file, error, {lockPath:lock, outcome:'UNKNOWN'});
    }
  }
}
function replaceLocked(file, value, baseline, attempts = 4) {
  const verify = () => {
    const now = current(file);
    if (now.hash !== baseline.hash) throw failure('TASK_STATE_STALE', file);
    if (now.value && !sameOwner(owner(now.value), owner(baseline.value))) throw failure('TASK_STATE_OWNER_CHANGED', file);
  };
  verify();
  const bytes = JSON.stringify(value, null, 2), temp = file + '.' + process.pid + '.' + crypto.randomUUID() + '.tmp';
  let descriptor;
  try {
    descriptor = fs.openSync(temp, 'wx');
    fs.writeFileSync(descriptor, bytes);
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor); descriptor = undefined;
    // Windows readers can briefly omit FILE_SHARE_DELETE. Retry only this local,
    // unchanged receipt replacement: four attempts, 120ms total delay, no model retry.
    for (let attempt = 0; attempt < attempts; attempt++) {
      verify();
      try { fs.renameSync(temp, file); break; }
      catch (error) {
        if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt === attempts-1)
          throw failure('TASK_STATE_REPLACE_BLOCKED', file, error, {tempPath:temp, outcome:'NOT_WRITTEN'});
        wait((attempt + 1) * 20);
      }
    }
    const saved = current(file);
    if (saved.hash !== hash(bytes)) throw failure('TASK_STATE_WRITE_UNCONFIRMED', file, null, {outcome:'UNKNOWN'});
    snapshots.set(value, {file:saved.file, hash:saved.hash, owner:owner(value)});
    return value;
  } catch (error) {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    // Preserve a failed temp as evidence; never unlink the original receipt.
    if (error.code?.startsWith('TASK_STATE_')) { error.tempPath ??= temp; throw error; }
    throw failure('TASK_STATE_WRITE_FAILED', file, error, {tempPath:temp, outcome:'UNKNOWN'});
  }
}
export function saveTaskState(file, value) {
  const baseline = snapshots.get(value);
  return withLock(file, value, () => {
    const now = current(file);
    if (now.value && (!baseline || baseline.file !== now.file)) throw failure('TASK_STATE_UNTRACKED_UPDATE', file);
    if (baseline && !sameOwner(baseline.owner, owner(value))) throw failure('TASK_STATE_OWNER_CHANGED', file);
    if (now.hash !== (baseline?.hash ?? null)) throw failure('TASK_STATE_STALE', file);
    return replaceLocked(file, value, now);
  });
}
export function startTaskState(file, value, {expectedHash} = {}) {
  if (!value.projectId || !value.sessionId || !value.turn) throw failure('TASK_STATE_IDENTITY_REQUIRED', file);
  return withLock(file, value, () => {
    const now = current(file), next = owner(value);
    if (expectedHash !== undefined && now.hash !== expectedHash) throw failure('TASK_STATE_STALE', file);
    if (now.value) {
      const previous = owner(now.value);
      if (previous.projectId !== next.projectId || previous.sessionId !== next.sessionId)
        throw failure('TASK_STATE_OWNER_CHANGED', file);
      if (previous.turn === next.turn) throw failure('TASK_STATE_ALREADY_STARTED', file);
      const receipt = path.join(path.dirname(file), 'result.json');
      // Capture and async preparation may not yet have published the receipt.
      // Missing/mismatched/unknown completion is not permission for a new owner.
      const result = current(receipt).value;
      if (!result || result.turn !== previous.turn)
        throw failure('TASK_STATE_EXECUTION_UNCONFIRMED', file);
      if (result.status === 'running') throw failure('TASK_STATE_ACTIVE_OWNER', file);
      if (!['completed','failed','cancelled'].includes(result.status))
        throw failure('TASK_STATE_EXECUTION_UNCONFIRMED', file);
    }
    return replaceLocked(file, value, now);
  });
}
export function updateTaskState(file, expectedOwner, change) {
  return withLock(file, expectedOwner, () => {
    const state = current(file);
    if (!state.value || !sameOwner(owner(state.value), owner(expectedOwner))) throw failure('TASK_STATE_OWNER_CHANGED', file);
    const value = state.value;
    change(value);
    if (!sameOwner(owner(value), owner(expectedOwner))) throw failure('TASK_STATE_OWNER_CHANGED', file);
    return replaceLocked(file, value, state);
  });
}
// The result belongs to the captured task, including during preparation/failure.
// Use the same task lock so another capture cannot replace its owner mid-write.
export function saveTaskResult(file, expectedOwner, value) {
  return withLock(file, expectedOwner, () => {
    const state = current(file);
    if (!state.value || !sameOwner(owner(state.value), owner(expectedOwner)) ||
        !sameOwner(owner(value), owner(expectedOwner)))
      throw failure('TASK_STATE_OWNER_CHANGED', file);
    const resultFile = path.join(path.dirname(file), 'result.json');
    return replaceLocked(resultFile, value, current(resultFile));
  });
}

// Metadata-only baseline confirmation shares the established lock/CAS writer.
// It is deliberately limited to the existing Metroidvania Draft file.
export const isAppliedBaselineFile = file => path.basename(file).toLowerCase()==='metroidvania-draft.json';
export function saveAppliedBaseline(file,value,{expectedBase=null}={}) {
  if(!isAppliedBaselineFile(file))throw failure('BASELINE_FILE_REQUIRED',file);
  const baseline=expectedBase&&snapshots.get(expectedBase);
  return withLock(file,value,()=>{
    const now=current(file);
    if(now.value&&(!baseline||baseline.file!==now.file))throw failure('TASK_STATE_UNTRACKED_UPDATE',file);
    if(now.hash!==(baseline?.hash??null))throw failure('TASK_STATE_STALE',file);
    if(now.value&&(now.value.projectId!==value.projectId||now.value.canvasId!==value.canvasId||
        !Number.isInteger(value.revision)||value.revision<now.value.revision||value.revision>now.value.revision+1))
      throw failure('TASK_STATE_OWNER_CHANGED',file);
    // Exactly one replace attempt. A blocked reconciliation is not retried.
    return replaceLocked(file,value,now,1);
  });
}
export function withTaskReadback(file,expectedTask,action) {
  const baseline=snapshots.get(expectedTask);
  return withLock(file,expectedTask,()=>{
    const now=current(file);
    if(!baseline||baseline.file!==now.file||baseline.hash!==now.hash)throw failure('TASK_STATE_STALE',file);
    if(!sameOwner(owner(expectedTask),owner(now.value)))throw failure('TASK_STATE_OWNER_CHANGED',file);
    const receipt=current(path.join(path.dirname(file),'result.json')).value;
    if(!receipt||!sameOwner(owner(receipt),owner(expectedTask))||!['completed','failed','cancelled'].includes(receipt.status))
      throw failure('TASK_STATE_EXECUTION_UNCONFIRMED',file);
    return action();
  });
}
