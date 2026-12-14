// Request-local identity readback. Never persist configuration contents.
import crypto from 'node:crypto';
const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'?
  Object.fromEntries(Object.keys(value).sort().map(k=>[k,ordered(value[k])])):value;
const fingerprint=value=>crypto.createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
export function nativeConfigFingerprint(configuration) {
  // OpenCode annotates the project config with the JSON editor schema URI.
  // Exclude only this top-level annotation; every execution setting is retained.
  const {$schema,...semantic}=configuration;
  return fingerprint(semantic);
}
export function submissionSnapshot(binding,model,configuration) {
  return {
    projectId:binding.projectId,
    canonicalRoot:binding.rootPath.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase(),
    canvasId:binding.canvasId,executorSessionId:binding.executorSessionId,
    executor:binding.executor,status:binding.status||'ACTIVE',
    enabledToolkits:fingerprint(binding.enabledToolkits),model:fingerprint(model),
    nativeConfigFingerprint:nativeConfigFingerprint(configuration),
  };
}
export function assertSubmissionReadback(expected,actual) {
  const mismatches=Object.keys(expected).filter(k=>expected[k]!==actual[k]).map(field=>({
    field,expected:expected[field],actual:actual[field]??null,owner:expected.projectId,
    blocking_reason:'Frozen task submission identity changed before Provider dispatch',
  }));
  if(mismatches.length)throw Object.assign(Error('READBACK_MISMATCH'),{code:'READBACK_MISMATCH',readback:{
    stage:'TASK_SUBMISSION_IDENTITY',expectedSource:'request-local frozen identity',
    actualSource:'current canonical binding / selected model / native project config',mismatches,
  }});
}
