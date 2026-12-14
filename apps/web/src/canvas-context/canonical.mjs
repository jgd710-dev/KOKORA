// Own per-project file adapter. Native Canvas payload and identities stay intact.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {atomicJson} from '../../../../packages/settings/ownership.mjs';

export const CANVAS_FILE = 'canvas.json';
export const fingerprint = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = code => {throw Error(code);};
// Safe receipt details: retain the native cause without exposing paths or payloads.
export function canvasSaveError(error) {
  if (/^CANVAS_[A-Z_]+$|^CONFIG_BUSY$/.test(error.message)) return {error:error.message};
  const nativeCode=['EPERM','EACCES','EBUSY','ENOENT','ENOSPC','EIO','EEXIST','EMFILE','ENFILE'].includes(error.code)?error.code:'UNKNOWN';
  const operation=['open','read','write','rename','unlink','stat','realpath','mkdir'].includes(error.syscall)?error.syscall:'UNKNOWN';
  return {error:'CANVAS_STORAGE_UNAVAILABLE',details:{nativeCode,operation}};
}
export function validateCanvas(binding, payload) {
  if (!payload || payload.id !== binding.canvasId || typeof payload.title !== 'string' ||
      !Array.isArray(payload.nodes) || !Array.isArray(payload.connections) || !Array.isArray(payload.chatSessions) ||
      !payload.viewport || ![payload.viewport.x,payload.viewport.y,payload.viewport.k].every(Number.isFinite)) fail('CANVAS_INVALID_IDENTITY');
  const ids = payload.nodes.map(n => n.id);
  if (ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) fail('CANVAS_INVALID_NODES');
  const sessions = payload.chatSessions.map(s => s.id);
  if (new Set(sessions).size !== sessions.length ||
      (payload.activeChatId !== null && !sessions.includes(payload.activeChatId))) fail('CANVAS_INVALID_CHAT');
  // A payload cannot borrow a bound object from a different project.
  for (const node of payload.nodes) if (node.metadata?.projectId && node.metadata.projectId !== binding.projectId) fail('CANVAS_WRONG_OWNER');
  if (Buffer.byteLength(JSON.stringify(payload)) > 16 * 1024 * 1024) fail('CANVAS_TOO_LARGE');
  return payload;
}
export function createCanonicalCanvases({bindings}) {
  function fileFor(binding) {
    const root = path.resolve(binding.rootPath), dir = path.join(root, '.kokora'), file = path.join(dir, CANVAS_FILE);
    if (fs.realpathSync(root).toLowerCase() !== root.toLowerCase() || !fs.statSync(root).isDirectory()) fail('CANVAS_UNSAFE_ROOT');
    for (const p of [dir,file]) if (fs.existsSync(p) && (fs.lstatSync(p).isSymbolicLink() || fs.realpathSync(p).toLowerCase() !== p.toLowerCase())) fail('CANVAS_UNSAFE_PATH');
    return file;
  }
  function read(projectId) {
    const binding = bindings.get(projectId), file = fileFor(binding);
    if (!fs.existsSync(file)) return null;
    const record = JSON.parse(fs.readFileSync(file,'utf8'));
    if (record.schema !== 'kokora.existing-canvas/1' || record.projectId !== projectId || record.canvasId !== binding.canvasId) fail('CANVAS_BINDING_MISMATCH');
    validateCanvas(binding,record.payload);
    if (record.fingerprint !== fingerprint(record.payload)) fail('CANVAS_FINGERPRINT_MISMATCH');
    return record;
  }
  function list() {
    bindings.reload();
    const seen = new Set(), result = [];
    for (const binding of bindings.items) {
      // Unowned historical projects are not migrated or initialized here.
      if (!fs.existsSync(path.join(binding.rootPath,'.kokora',CANVAS_FILE))) continue;
      const record = read(binding.projectId);
      if (seen.has(record.canvasId)) fail('CANVAS_DUPLICATE_BINDING');
      seen.add(record.canvasId); result.push(record);
    }
    return result;
  }
  function preserve(projectId,payload,provenance) {
    const binding = bindings.get(projectId), file = fileFor(binding);
    validateCanvas(binding,payload);
    if (!provenance?.sourceProfile || provenance.originalFingerprint !== fingerprint(payload)) fail('CANVAS_SOURCE_NOT_CONFIRMED');
    if (fs.existsSync(file)) fail('CANVAS_ALREADY_PRESERVED');
    const record = {schema:'kokora.existing-canvas/1',projectId,canvasId:binding.canvasId,provenance,fingerprint:fingerprint(payload),payload};
    fs.mkdirSync(path.dirname(file),{recursive:true}); atomicJson(file,record);
    return record;
  }
  function save(projectId,{payload,expectedFingerprint}) {
    const current = read(projectId);
    if (!current) fail('CANVAS_NOT_PRESERVED');
    if (current.fingerprint !== expectedFingerprint) fail('CANVAS_EXTERNAL_CHANGE');
    validateCanvas(bindings.get(projectId),payload);
    const next = {...current,fingerprint:fingerprint(payload),payload};
    if (next.fingerprint !== current.fingerprint) atomicJson(fileFor(bindings.get(projectId)),next);
    return {canvasId:next.canvasId,fingerprint:next.fingerprint};
  }
  return {read,list,preserve,save};
}
