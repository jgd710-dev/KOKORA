// One small Hub-owned display image per project. Never a Godot runtime dependency.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {packageResource} from './package-animation.mjs';import {thumbnailPng} from './png-thumb.mjs';import {programFile} from './paths.mjs';import {fileURLToPath} from 'node:url';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),run=promisify(execFile);
function safe(file){let p=file;while(!fs.existsSync(p))p=path.dirname(p);if(fs.realpathSync(p).toLowerCase()!==path.resolve(p).toLowerCase())throw Error('PROJECT_COVER_UNSAFE_LINK');return file;}
const folder=state=>safe(path.join(state,'presentation-cover'));
export function projectCover(state){
 try{const dir=folder(state),record=JSON.parse(fs.readFileSync(safe(path.join(dir,'record.json')),'utf8'));if(record.schema!=='kokora.project-cover/1')throw Error('PROJECT_COVER_RECORD_INVALID');
  if(record.kind==='ASSET_PACK'){const file=safe(path.join(dir,'cover.png')),bytes=fs.readFileSync(file);if(bytes.length>512*1024||sha(bytes)!==record.sha256)throw Error('PROJECT_COVER_CHANGED');return {...record,available:true};}
  return {kind:'BUILTIN',firstMaterial:record.source,issue:record.issue||null};
 }catch(e){return {kind:'BUILTIN',...(e.code==='ENOENT'?{}:{issue:'PROJECT_COVER_UNAVAILABLE'})};}
}
export function projectCoverFile(root,state){return projectCover(state).kind==='ASSET_PACK'?path.join(folder(state),'cover.png'):programFile(root,'apps/web/src/hub/project-default-cover.svg');}
export async function bindFirstMaterialCover({state,project,record,engine,firstSource}){
 // Called only AFTER a successful non-module import, in its existing Worker lane.
 if(path.basename(path.resolve(state))!==project.projectId)throw Error('PROJECT_COVER_STATE_IDENTITY');
 const destination=folder(state);if(fs.existsSync(destination))return {status:'PRESERVED'};
 const temp=safe(path.join(state,'presentation-cover-'+crypto.randomUUID()+'.pending'));fs.mkdirSync(temp);
 const source={packageId:record.manifest.packageId,version:record.manifest.packageVersion,name:record.manifest.displayName};
 let result={schema:'kokora.project-cover/1',kind:'BUILTIN',source,issue:null};
 try{
  if(firstSource&&(firstSource.packageId!==source.packageId||firstSource.packageVersion!==source.version)){result.source={packageId:firstSource.packageId,version:firstSource.packageVersion};throw Error('PROJECT_COVER_FIRST_SOURCE_UNAVAILABLE');}
  const ref=record.manifest.thumbnails?.[0]?.ref;if(!ref||!/^.+\.(png|jpe?g|webp)$/i.test(ref))throw Error('PROJECT_COVER_FORMAT_UNAVAILABLE');
  const image=packageResource(record,ref),target=path.join(temp,'cover.png');let thumb=thumbnailPng(image.bytes,512);
  if(!thumb){const exe=typeof engine==='string'?engine:engine?.consoleExecutable;if(!exe)throw Error('PROJECT_COVER_ENGINE_UNAVAILABLE');await run(exe,['--headless','--path',project.rootPath,'--script',fileURLToPath(new URL('./project-cover.gd',import.meta.url)),'--',image.file,target],{windowsHide:true,timeout:15000});thumb=thumbnailPng(fs.readFileSync(target),512);}
  if(!thumb||thumb.png.length>512*1024)throw Error('PROJECT_COVER_SIZE_UNAVAILABLE');
  fs.writeFileSync(target,thumb.png);result={...result,kind:'ASSET_PACK',source:{...source,ref,sha256:image.sha256},sha256:sha(thumb.png),width:thumb.width,height:thumb.height};
 }catch(e){result.issue=/^PROJECT_COVER_[A-Z_]+$/.test(e.message)?e.message:'PROJECT_COVER_PREPARATION_FAILED';}
 fs.writeFileSync(path.join(temp,'record.json'),JSON.stringify(result,null,2),{flag:'wx'});
 safe(destination);fs.renameSync(temp,destination);return {status:result.kind==='ASSET_PACK'?'BOUND':'DEFAULT_PRESERVED',issue:result.issue};
}
