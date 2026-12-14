// Selection metadata lives in the original ProjectBindings, never in a second registry.
import fs from 'node:fs';
import path from 'node:path';
export function lastHubProject(bindings){
  bindings.reload();
  return bindings.items.filter(p=>(p.status||'ACTIVE')==='ACTIVE'&&p.lastOpenedAt)
    .sort((a,b)=>b.lastOpenedAt.localeCompare(a.lastOpenedAt))[0]||null;
}
export async function selectHubProject(bindings,projectId,{prepare=async()=>{}}={}){
  const p=bindings.get(projectId);
  if((p.status||'ACTIVE')!=='ACTIVE')throw Error('HUB_PROJECT_INACTIVE');
  if(!fs.existsSync(p.rootPath))throw Error('HUB_PROJECT_PATH_MISSING');
  if(fs.realpathSync(p.rootPath)!==path.resolve(p.rootPath))throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
  await prepare(p);
  // Never change the old task, its working directory, or its session.
  return bindings.mutate(p.projectId,{lastOpenedAt:new Date().toISOString()});
}
