// A fixed, bundled read-only source for the existing reference tool. Never a
// project path, URL, plugin or executable loader. Bodies are read only on demand.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const dir=fileURLToPath(new URL('./knowledge/',import.meta.url));
const own=(o,k)=>Object.hasOwn(o,k);
function catalog(){
 if(fs.lstatSync(dir).isSymbolicLink())throw Error('KNOWLEDGE_UNSAFE_SOURCE');
 const file=path.join(dir,'catalog.json');if(fs.lstatSync(file).isSymbolicLink())throw Error('KNOWLEDGE_UNSAFE_SOURCE');
 const data=JSON.parse(fs.readFileSync(file,'utf8')),ids=new Set();
 if(data.catalogId!=='kokora.general-skills'||!Array.isArray(data.entries))throw Error('KNOWLEDGE_CATALOG_INVALID');
 for(const e of data.entries){if(!/^[a-z][a-z0-9-]*$/.test(e.id)||ids.has(e.id)||!/^\d+\.\d+\.\d+$/.test(e.version)||!/^[a-z][a-z0-9-]*\.md$/.test(e.ref)||!/^[a-f0-9]{64}$/.test(e.sha256))throw Error('KNOWLEDGE_CATALOG_INVALID');ids.add(e.id);}
 return data;
}
export function knowledgeCatalog(){const data=catalog();return {source:'knowledge',catalogId:data.catalogId,catalogVersion:data.catalogVersion,readOnly:true,advisory:true,skills:data.entries.map(({id,version,title,when,sha256})=>({skillId:id,version,title,when,sha256,read:{source:'knowledge',action:'read',skillId:id,version}}))};}
export function readKnowledge(project,args){
 const allowed=['source','action','skillId','version','offset','limit'];if(Object.keys(args).some(k=>!allowed.includes(k)))throw Error('REFERENCE_SOURCE_MIXED');
 if(args.action==='list'){
  if(Object.keys(args).some(k=>!['source','action'].includes(k)))throw Error('REFERENCE_ARGUMENTS_INVALID');
  return {projectId:project.projectId,...knowledgeCatalog(),engineExecuted:false};
 }
 if(args.action!==undefined&&args.action!=='read')throw Error('REFERENCE_ACTION_INVALID');
 const data=catalog(),entry=data.entries.find(e=>e.id===args.skillId);if(!entry)throw Error('KNOWLEDGE_ID_UNKNOWN');
 if(args.version!==entry.version)throw Error('KNOWLEDGE_VERSION_MISMATCH');
 const offset=own(args,'offset')?args.offset:0,limit=own(args,'limit')?args.limit:12000;
 if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>48000)throw Error('REFERENCE_RANGE_INVALID');
 const file=path.join(dir,entry.ref),stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>96000)throw Error('KNOWLEDGE_UNSAFE_SOURCE');
 const bytes=fs.readFileSync(file),sha256=crypto.createHash('sha256').update(bytes).digest('hex');if(sha256!==entry.sha256)throw Error('KNOWLEDGE_SOURCE_CHANGED');
 const text=bytes.toString('utf8');return {projectId:project.projectId,source:'knowledge',catalogVersion:data.catalogVersion,skillId:entry.id,version:entry.version,title:entry.title,sha256,text:text.slice(offset,offset+limit),offset,nextOffset:Math.min(text.length,offset+limit),totalCharacters:text.length,truncated:offset+limit<text.length,readOnly:true,advisory:true,engineExecuted:false};
}
