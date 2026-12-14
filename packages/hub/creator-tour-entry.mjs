import {ensureCreatorTour} from './creator-tour-provision.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {projectFile} from './access.mjs';
export async function creatorTourEntry(project,scene){
 const safe=(ref,ext)=>{if(typeof ref!=='string'||!ref.startsWith('res://')||!ref.endsWith(ext)||/[\\\r\n?#%]/.test(ref)||ref.slice(6).split('/').some(p=>!p||p==='.'||p==='..'||p.includes(':')))throw Error('CREATOR_TOUR_ENTRY_INVALID');return projectFile(project.rootPath,ref.slice(6))};
 safe(scene,'.tscn');
 const runtime=await ensureCreatorTour(project,{reason:'preview-repair'}),result={scene,adapter:'@project',launcher:runtime.runtime,adapted:true,mode:'PROJECT_RUNTIME'};
 let raw;try{raw=await fs.readFile(projectFile(project.rootPath,path.join('.kokora','creator-tour.json')),'utf8')}catch(e){if(e.code==='ENOENT')return result;throw e}
 if(Buffer.byteLength(raw)>65536)throw Error('CREATOR_TOUR_CONFIG_INVALID');let value;try{value=JSON.parse(raw)}catch{throw Error('CREATOR_TOUR_CONFIG_INVALID')}
 if(value.schemaVersion===2){const file=safe(value.adapter,'.gd');if(!(await fs.stat(file)).isFile())throw Error('CREATOR_TOUR_ADAPTER_REQUIRED');return {...result,adapter:value.adapter}}
 if(value.schemaVersion!==1||!value.scenes||Array.isArray(value.scenes)||typeof value.scenes!=='object')throw Error('CREATOR_TOUR_CONFIG_INVALID');
 for(const [from,to]of Object.entries(value.scenes)){safe(from,'.tscn');safe(to,'.tscn')}
 return {...result,legacyConfigPreserved:true};
}
