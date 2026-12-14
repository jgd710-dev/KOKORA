import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {projectFile} from './access.mjs';
const extensions=['.png','.jpg','.jpeg','.webp'];
export function storyCover(project,chapter){
 const source=chapter.source?.replace('res://','')||'',dir=path.posix.dirname(source),stem=source.replace(/\.[^/.]+$/,'');
 const candidates=[];for(const m of (chapter.body||'').matchAll(/!\[([^\]]*)\]\(([^)\r\n]+)\)/g)){const alt=m[1],ref=m[2].trim();if(/剧情封面|story cover|^封面$/i.test(alt))candidates.unshift({ref,kind:'STORY'});else if(/章节封面|设定概念图|关联封面|chapter cover|concept/i.test(alt))candidates.push({ref,kind:'RELATED'});}
 const dedicated=extensions.map(ext=>({ref:'res://'+stem+'.cover'+ext,kind:'STORY'}));const related=extensions.flatMap(ext=>[{ref:'res://'+dir+'/cover'+ext,kind:'RELATED'},...(chapter.sceneRef?[{ref:chapter.sceneRef.replace(/\.[^/.]+$/,'.cover'+ext),kind:'RELATED'}]:[])]);
 for(const item of [...candidates.filter(c=>c.kind==='STORY'),...dedicated,...candidates.filter(c=>c.kind==='RELATED'),...related]){try{let ref=item.ref;if(!ref.startsWith('res://')){if(/^[a-z]+:|^[/\\]/i.test(ref))continue;ref='res://'+path.posix.join(dir,ref);}const file=projectFile(project.rootPath,ref.slice(6));if(!extensions.includes(path.extname(file).toLowerCase())||!fs.statSync(file).isFile())continue;const bytes=fs.readFileSync(file);return {kind:item.kind,ref,file,version:crypto.createHash('sha256').update(bytes).digest('hex')};}catch{}}
 return null;
}

// Only explicit creation identity or an unambiguous registered toolkit; never name matching.
export function storyPackageCover(project,packages){
 try{const enabled=project.enabledToolkits||[],originFile=projectFile(project.rootPath,'.kokora-package.json');let identities=[];
 if(fs.existsSync(originFile)){const m=JSON.parse(fs.readFileSync(originFile,'utf8'));if(!enabled.includes(m.packageId+'@'+m.packageVersion))return null;identities=[{id:m.packageId,version:m.packageVersion,identity:m.packageSourceIdentity}];}
 else identities=enabled.map(key=>{const at=key.lastIndexOf('@');return {id:key.slice(0,at),version:key.slice(at+1)}});
 const covers=[];for(const identity of identities){try{const r=packages.record(identity.id,identity.version);if(identity.identity&&r.receipt.zipHash!==identity.identity)continue;const file=packages.preview(identity.id,identity.version);if(!fs.statSync(file).isFile())continue;covers.push({kind:'PACKAGE',ref:'package://'+identity.id+'/'+identity.version+'/'+r.manifest.thumbnails?.[0]?.ref,imageUrl:'/hub/media/package/'+encodeURIComponent(identity.id)+'/'+encodeURIComponent(identity.version),file});}catch{}}
 return covers.length===1?covers[0]:null;
 }catch{return null;}
}
