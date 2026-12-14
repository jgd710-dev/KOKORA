// Runtime adapter over the frozen P2 contract: local templates/assets and exact Demo assembly data.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {validateManifest,safePackagePath} from './tools/validate-manifest.mjs';
import {validateAssembly} from './declarative-starter.mjs';
export function validateTemplateIndex({manifest:m,index,closure,assembly}){
 const checked=validateManifest(m);if(!checked.ok)throw Error('Invalid V2 manifest: '+JSON.stringify(checked.errors));
 if(!index||!Array.isArray(index.files)||new Set(index.files.map(f=>f.path)).size!==index.files.length)throw Error('Invalid template index');
 if(index.files.some(f=>!safePackagePath(f.path)||!Number.isSafeInteger(f.bytes)||f.bytes<0||!(/^[a-f0-9]{64}$/).test(f.sha256)))throw Error('Invalid template index');
 if(m.packageType==='demo'){if(!safePackagePath(m.assembly?.ref)||!index.files.some(f=>f.path===m.assembly.ref))throw Error('Missing Demo assembly');validateAssembly(m,assembly);for(const f of assembly.files.filter(f=>f.packageId===m.packageId)){const e=index.files.find(e=>e.path===f.ref);if(!e||e.sha256!==f.sha256||e.bytes!==f.bytes)throw Error('Demo overlay integrity mismatch');}return {ok:true};}
 if(m.packageType!=='toolkit'&&m.packageType!=='asset_pack'||m.packageType==='toolkit'&&m.godotVersion!=='4.7.2')throw Error('Unsupported template compatibility');
 if(m.requires.length)throw Error('Template dependency resolution not available; required packages cannot be silently installed');
 if(m.packageType==='asset_pack'){const files=new Map(index.files.map(f=>[f.path,f]));for(const a of m.assets){if(a.moduleDescriptorRef&&!files.has(a.moduleDescriptorRef))throw Error('Missing module descriptor');for(const ref of [a.ref,...a.dependsOn]){const f=files.get(ref);if(!f||ref===a.ref&&(f.sha256!==a.sha256||f.bytes!==a.bytes))throw Error('Asset integrity mismatch');}}for(const field of ['skills','licenses','provenance'])for(const e of m[field]||[])if(!files.has(e.ref))throw Error('Missing asset declaration');return {ok:true};}
 const files=new Map(index.files.map(f=>[f.path,f]));const lines=typeof closure==='string'?closure.split(/\r?\n/).filter(s=>s&&!s.startsWith('#')):[];
 if(!lines.length||new Set(lines).size!==lines.length||lines.some(s=>!safePackagePath(s)||!files.has(s)))throw Error('Invalid template closure');
 const prefix=m.starter.root==='.'?'':m.starter.root+'/';
 for(const ref of [prefix+'project.godot',prefix+m.starter.scene.slice(6)])if(!lines.includes(ref))throw Error('Missing template entry in closure');
 for(const f of files.keys())if((!prefix||f.startsWith(prefix))&&!lines.includes(f))throw Error('Incomplete template closure');
 for(const group of ['skills','licenses','provenance'])for(const item of m[group]||[])if(!files.has(item.ref))throw Error('Missing declared template resource');
 for(const a of m.assets)for(const ref of [a.ref,...a.dependsOn]){if(!files.has(ref))throw Error('Missing template resource dependency');if(ref===a.ref&&(files.get(ref).sha256!==a.sha256||files.get(ref).bytes!==a.bytes))throw Error('Template asset integrity mismatch');}
 return {ok:true};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(validateTemplateIndex(JSON.parse(fs.readFileSync(0,'utf8')))));}catch(e){console.error(e.message);process.exitCode=1;}
}
