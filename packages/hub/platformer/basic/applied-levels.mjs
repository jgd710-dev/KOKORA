import fs from 'node:fs';import path from 'node:path';
import {hash} from '../../godot/config.mjs';import {pending} from '../model.mjs';import {levelScope} from './scope.mjs';
// A three-level export reads saved versions, never whichever Room happens to be open.
export function appliedLevels(p){
 const result=[];
 for(const v of levelScope(p).levels){
  const file=path.join(p.rootPath,'.kokora','platformer-draft-'+v.id+'.json'),fingerprint=hash(path.join(p.rootPath,v.resource));
  if(!fs.existsSync(file)){
   const prepared=JSON.parse(fs.readFileSync(path.join(p.rootPath,'.kokora/project-preparation.json')));
   if(prepared.projectId!==p.projectId||prepared.status!=='PREPARED'||!prepared.observations.some(o=>o.level===v.id&&o.fingerprint===fingerprint))throw Error('未打开关卡的已保存版本待核实');
   result.push({levelId:v.id,fingerprint,revision:0,pending:[]});continue;
  }
  const d=JSON.parse(fs.readFileSync(file));
  if(d.projectId!==p.projectId||d.canvasId!==p.canvasId||d.sceneIdentity!==v.sceneIdentity||d.coordinateSpaceId!==v.coordinateSpaceId||d.mappingMode!=='GODOT_2D_LOCAL')throw Error('关卡草稿身份不符');
  if(['APPLYING','UNKNOWN','EXTERNAL_CHANGE'].includes(d.application?.state)||d.baseFingerprint!==fingerprint)throw Error('其他关卡保存状态待核实，请先打开并重新核对');
  result.push({levelId:v.id,fingerprint,revision:d.revision,pending:pending(d)});
 }
 return result;
}
