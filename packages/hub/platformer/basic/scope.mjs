import fs from 'node:fs';import path from 'node:path';
export const packageId='kokora.platformer.classic.basic';
export const packageVersion='0.1.0-candidate.1';
export const packageKey=packageId+'@'+packageVersion;
export const legacyKey='kokora.platformer.basic.gtc@0.1.0-dev.1';
export const isPlatformer=p=>p?.enabledToolkits?.some(k=>[legacyKey,packageKey].includes(k));
export const isBasic=p=>p?.enabledToolkits?.includes(packageKey);
export function levelScope(p){
 const file=path.join(p.rootPath,'platformer-basic.json');
 if(!fs.existsSync(file)){if(isBasic(p))throw Error('候选关卡清单缺失，未回退到其它工程');return {id:'level-01',name:'第一关',scene:'scenes/level-01.tscn',resource:'config/platformer-level.tres',sceneIdentity:'platformer:level-01:gtc:vertical-slice',coordinateSpaceId:'platformer-level-01-local',draftFile:'platformer-draft.json'};}
 const m=JSON.parse(fs.readFileSync(file));
 if(m.packageId!==packageId||m.packageVersion!==packageVersion||m.levels.length!==3)throw Error('Platformer候选身份无效');
 const active=path.join(p.rootPath,'.kokora/platformer-active-level.json');
 const record=fs.existsSync(active)?JSON.parse(fs.readFileSync(active)):null;if(record&&record.projectId!==p.projectId)throw Error('当前关卡绑定到其它项目');
 const id=record?.levelId||'level-01';
 const v=m.levels.find(x=>x.id===id);if(!v||!/^level-0[123]$/.test(v.id))throw Error('当前关卡身份失效');
 const expected={scene:'scenes/'+id+'.tscn',resource:'config/'+id+'.tres',sceneIdentity:'platformer:basic:gtc:'+id,coordinateSpaceId:'platformer-'+id+'-local'};
 for(const[k,s]of Object.entries(expected))if(v[k]!==s)throw Error('关卡资源不属于已冻结候选');
 return {...v,levels:m.levels,draftFile:'platformer-draft-'+id+'.json'};
}
