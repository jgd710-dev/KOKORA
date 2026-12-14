'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function resource(root,uri){
 if(typeof uri!=='string'||uri.length>512||!uri.startsWith('res://')||/[\x00-\x1f\\?#%]/.test(uri))throw Error('TARGET_RESOURCE_INVALID');
 const parts=uri.slice(6).split('/');if(parts.some(p=>!p||p==='.'||p==='..'||p.includes(':')))throw Error('TARGET_PATH_ESCAPE');
 const base=fs.realpathSync(root),file=fs.realpathSync(path.join(base,...parts)),rel=path.relative(base,file);
 if(rel.startsWith('..')||path.isAbsolute(rel)||!fs.statSync(file).isFile())throw Error('TARGET_PATH_ESCAPE');return file;
}
function validateTarget(value,{project,previewSession,scenePath}){
 const fields=['schemaVersion','kind','previewSession','type','id','name','resourcePath','resourcePointer','nodePath','worldPosition','scenePath','nodeClass','texture','size','sourceClass','sourceNote'];
 if(!value||typeof value!=='object'||Array.isArray(value)||Buffer.byteLength(JSON.stringify(value))>4096||Object.keys(value).some(k=>!fields.includes(k)))throw Error('TARGET_PACKET_INVALID');
 if(value.schemaVersion!==1||value.kind!=='selection'||!['item','character','scene_object','position'].includes(value.type))throw Error('TARGET_PACKET_INVALID');
 if(!previewSession||value.previewSession!==previewSession)throw Error('TARGET_SESSION_MISMATCH');
 if(['projectId','rootPath','canvasId','executorSessionId'].some(k=>!project?.[k]))throw Error('TARGET_PROJECT_INVALID');
 if(value.scenePath!==scenePath)throw Error('TARGET_SCENE_MISMATCH');resource(project.rootPath,value.scenePath);
 for(const k of['id','name'])if(typeof value[k]!=='string'||!value[k].trim()||value[k].length>160||/[\x00-\x1f]/.test(value[k]))throw Error('TARGET_ID_INVALID');
 const file=resource(project.rootPath,value.resourcePath);if(fs.statSync(file).size>1024*1024)throw Error('TARGET_RESOURCE_TOO_LARGE');
 if(value.nodeClass!==undefined&&(typeof value.nodeClass!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value.nodeClass)))throw Error('TARGET_DETAIL_INVALID');
 if(value.texture!==undefined&&value.texture!==''){if(typeof value.texture!=='string')throw Error('TARGET_DETAIL_INVALID');resource(project.rootPath,value.texture);}
 if(value.size!==undefined&&(!Array.isArray(value.size)||value.size.length!==2||!value.size.every(n=>Number.isFinite(n)&&n>=0&&n<1e7)))throw Error('TARGET_DETAIL_INVALID');
 if(value.sourceClass!==undefined&&!['A','A-nested','B','C'].includes(value.sourceClass))throw Error('TARGET_DETAIL_INVALID');
 if(value.sourceNote!==undefined&&(typeof value.sourceNote!=='string'||value.sourceNote.length>200||/[\x00-\x1f]/.test(value.sourceNote)))throw Error('TARGET_DETAIL_INVALID');
 if(value.type==='item'){
  if(!file.endsWith('.json'))throw Error('TARGET_ITEM_FORMAT');const data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!Object.hasOwn(data,value.id)||data[value.id]?.name!==value.name||value.resourcePointer!=='/'+value.id.replaceAll('~','~0').replaceAll('/','~1'))throw Error('TARGET_ITEM_NOT_FOUND');
  if(value.nodePath!==null||value.worldPosition!==null)throw Error('TARGET_ITEM_HAS_NO_WORLD_INSTANCE');
 }else{
  if(typeof value.nodePath!=='string'||!value.nodePath||value.nodePath.length>512||value.nodePath.startsWith('/')||value.nodePath.split('/').includes('..')||/[\x00-\x1f]/.test(value.nodePath))throw Error('TARGET_NODE_INVALID');
  if(!Array.isArray(value.worldPosition)||value.worldPosition.length!==2||!value.worldPosition.every(Number.isFinite))throw Error('TARGET_COORDINATES_INVALID');
  if(value.resourcePointer!==null){if(!file.endsWith('.json')||typeof value.resourcePointer!=='string'||!value.resourcePointer.startsWith('/'))throw Error('TARGET_POINTER_INVALID');let node=JSON.parse(fs.readFileSync(file,'utf8'));for(const part of value.resourcePointer.slice(1).split('/')){const key=part.replaceAll('~1','/').replaceAll('~0','~');if(!node||!Object.hasOwn(node,key))throw Error('TARGET_POINTER_INVALID');node=node[key];}}
  if(value.type==='position'&&value.resourcePath!==scenePath)throw Error('TARGET_POSITION_SCENE_MISMATCH');
 }
 return Object.freeze({...value,projectId:project.projectId,rootPath:fs.realpathSync(project.rootPath),canvasId:project.canvasId,executorSessionId:project.executorSessionId,coordinateSpace:value.worldPosition?'WORLD_2D':null,resourceSha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),observedAt:Date.now(),evidence:'owned Godot process report; file existence and project boundary checked; AI must inspect actual implementation'});
}
module.exports={resource,validateTarget};
