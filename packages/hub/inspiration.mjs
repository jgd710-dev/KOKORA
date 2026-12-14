import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {inspirationCategories,guideCategories} from './inspiration-model.mjs';
export {inspirationCategories,filterPrompts} from './inspiration-model.mjs';
export function validPrompts(items,source='KOKORA'){
 if(!Array.isArray(items))throw Error('HUB_PROMPT_RESOURCE_INVALID');
 return items.map((p,i)=>{if(![...inspirationCategories,...guideCategories].includes(p.category)||!['title','description','body'].every(k=>typeof p[k]==='string'&&p[k].trim()))throw Error('HUB_PROMPT_RESOURCE_INVALID');return {...p,id:source+':'+(p.id||i),source};});
}
export function promptResources(packages,installed){
 const items=validPrompts(JSON.parse(fs.readFileSync(new URL('./game-guides.json',import.meta.url),'utf8'))),warnings=[];
 if(typeof packages.record!=='function')return {items,warnings};
 for(const p of installed){const r=packages.record(p.packageId,p.version);
  for(const ref of (r.manifest.presets||[]).filter(p=>p.kind==='AI_INSPIRATION'||p.type==='AI_INSPIRATION')){try{
   const file=path.resolve(r.folder,ref.ref),relative=path.relative(r.folder,file).replaceAll('\\','/');if(relative.startsWith('..')||path.isAbsolute(relative)||fs.realpathSync(file).toLowerCase()!==file.toLowerCase()||fs.statSync(file).size>128*1024)throw Error('HUB_PROMPT_RESOURCE_INVALID');
   const index=JSON.parse(fs.readFileSync(path.join(r.folder,'integrity.json'),'utf8')),entry=index.files.find(f=>f.path===relative),bytes=fs.readFileSync(file);
   if(!entry||entry.sha256!==crypto.createHash('sha256').update(bytes).digest('hex'))throw Error('HUB_PROMPT_RESOURCE_INVALID');
   items.push(...validPrompts(JSON.parse(bytes.toString('utf8')),p.key).map(t=>({...t,toolkits:[p.gameType]})));
  }catch{warnings.push({packageKey:p.key,status:'PROMPT_RESOURCE_NOT_LOADED'});}}
 }
 return {items,warnings};
}
