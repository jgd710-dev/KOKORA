// P4a: tray slots -> importable items -> placement import (one import run per package; serialised per project). Shared by the Hub route and the tests.
import {createPlacementImport} from './placement-import.mjs';import {createAgentAssets} from './agent-assets.mjs';
export function createTrayPlacer({buildTray,packages}){
  const placements=new Map();
  return async function placeFromTray(project,slots){
    const t=buildTray.view(project);
    if(!Array.isArray(slots)||!slots.length||slots.length>30||!slots.every(n=>Number.isInteger(n)&&n>=0&&n<30))throw Object.assign(Error('TRAY_PLACE_INVALID'),{code:'TRAY_PLACE_INVALID'});
    let placement=placements.get(project.projectId);
    if(!placement||placement.rootPath!==project.rootPath){
      const agent=createAgentAssets({packages,project,getContext:()=>({})});
      placement={rootPath:project.rootPath,api:createPlacementImport({project,packages,agent})};placements.set(project.projectId,placement);
    }
    const unique=[...new Set(slots)],items=unique.map(n=>{const it=t.items[n];if(!it)return {kind:'bogus'};const s=it.source;return s.kind==='package'?{kind:'package',packageId:s.packageId,version:s.version,assetId:s.assetId}:{kind:'project',ref:s.ref,sha256:s.sha256};});
    const r=await placement.api.prepare(items);
    return {results:unique.map((slot,i)=>({slot,...r.items[i]})),importCalls:r.importCalls};
  };
}
