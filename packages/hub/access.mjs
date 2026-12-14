import fs from 'node:fs';
import path from 'node:path';
export const godotExecutable = process.env.KOKORA_GODOT_EXECUTABLE||'NOT_CONFIGURED';
export const requiredEngineVersion = '4.7.2';
export const engineActions = new Set(['CREATE_BLANK','CREATE_DEMO','IMPORT_PROJECT','OPEN_ENGINE','PLAY','MODIFY_PROJECT','VALIDATE_PROJECT','EXPORT']);
export function engineAccess(action,{packages=[],engine={},packageKey,projectReady=false}={}) {
  if(!engineActions.has(action))throw Error('HUB_ACTION_UNSUPPORTED');
  const installed=packages.filter(p=>p.packageType!=='asset_pack'&&p.installed&&(packageKey?p.key===packageKey:true));
  const independentProject=projectReady&&['OPEN_ENGINE','PLAY','MODIFY_PROJECT','VALIDATE_PROJECT','EXPORT'].includes(action)||['CREATE_BLANK','IMPORT_PROJECT'].includes(action);
  if(!installed.length&&!independentProject)throw Error('HUB_TOOLKIT_REQUIRED');
  if(engine.status!=='AVAILABLE'||engine.version!==requiredEngineVersion)throw Error('HUB_ENGINE_REQUIRED');
  const compatible=installed.filter(p=>p.godotVersion===engine.version);
  if(!compatible.length&&!independentProject)throw Error('HUB_TOOLKIT_ENGINE_INCOMPATIBLE');
  if(action==='CREATE_DEMO'&&!compatible.some(p=>p.creatable&&p.starter))throw Error('HUB_DEMO_UNAVAILABLE');
  return {allowed:true,action,compatiblePackages:compatible.map(p=>p.key)};
}
export function assertProjectIdentity(actual,expected) {
  for(const key of ['projectId','rootPath','canvasId','executorSessionId'])
    if(!expected?.[key]||actual[key]!==expected[key])throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
  if((actual.status||'ACTIVE')!=='ACTIVE')throw Error('HUB_PROJECT_INACTIVE');
}
export function projectFile(root,value,{allowRoot=false}={}) {
  if(typeof value!=='string'||/(^|[\\/])\.\.([\\/]|$)/.test(value))throw Error('HUB_PATH_TRAVERSAL_DENIED');
  const base=fs.realpathSync(root),file=path.resolve(base,value),rel=path.relative(base,file);
  if((!rel&&!allowRoot)||rel.startsWith('..')||path.isAbsolute(rel))throw Error('HUB_OUTSIDE_PROJECT_DENIED');
  if(/(^|[\\/])\.(?:git|env)|auth|credential|secret|provider|opencode\.json/i.test(rel))throw Error('HUB_PRIVATE_FILE_DENIED');
  let ancestor=file;
  while(!fs.existsSync(ancestor)){const parent=path.dirname(ancestor);if(parent===ancestor)throw Error('HUB_OUTSIDE_PROJECT_DENIED');ancestor=parent;}
  const real=fs.realpathSync(ancestor),realRel=path.relative(base,real);
  if(realRel.startsWith('..')||path.isAbsolute(realRel))throw Error('HUB_LINK_ESCAPE_DENIED');
  return file;
}
