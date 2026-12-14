// Versioned local Starter identity and provenance; project/session storage stays native.
import fs from 'node:fs';
import path from 'node:path';
import {hash} from './config.mjs';
export const starter=JSON.parse(fs.readFileSync(new URL('./starter-manifest.json',import.meta.url)));
export const starterId=starter.id+'@'+starter.version;
export const master=JSON.parse(fs.readFileSync(new URL('./starter-manifest.0.2.0-dev.1.json',import.meta.url)));
export const basic=JSON.parse(fs.readFileSync(new URL('./starter-manifest.basic-candidate.json',import.meta.url)));
export const basicRevisions=[basic,JSON.parse(fs.readFileSync(new URL('./starter-manifest.basic-candidate.2.json',import.meta.url))),JSON.parse(fs.readFileSync(new URL('./starter-manifest.basic-candidate.3.json',import.meta.url)))];
const versions=[starter,master,...basicRevisions];
export function starterFor(p){
  const marker=JSON.parse(fs.readFileSync(path.join(p.rootPath,'.kokora-starter.json')));
  const selected=versions.find(x=>marker.id===x.id&&marker.version===x.version&&marker.baseline===x.baseline);
  if(!selected)throw Error('Starter identity mismatch');
  return selected;
}
export function starterIdFor(p){const x=verifyStarter(p);return x.id+'@'+x.version;}
export function projectFile(p,ref) {
  if(typeof ref!=='string'||!/^res:\/\/[^:]+$/.test(ref)||ref.includes('..'))throw Error('Invalid Starter resource');
  const file=path.resolve(p.rootPath,ref.slice(6));
  if(fs.realpathSync(file)!==file||path.relative(fs.realpathSync(p.rootPath),file).startsWith('..'))throw Error('Starter resource outside root');
  return file;
}
export function verifyStarter(p) {
  const selected=starterFor(p);
  for(const [ref,digest] of Object.entries(selected.immutable))if(hash(projectFile(p,'res://'+ref))!==digest)throw Error('Starter immutable owner changed: '+ref);
  for(const name of selected.skills)if(hash(path.join(p.rootPath,'.opencode/skills',name,'SKILL.md'))!==selected.skillHashes[name])throw Error('Starter Skill changed: '+name);
  return selected;
}
export function matchesStarter(p){try{verifyStarter(p);return true;}catch{return false;}}
export function starterFacts(p){
  if(!matchesStarter(p))return null;
  const selected=starterFor(p);
  const mechanic=selected.mechanicConfig?JSON.parse(fs.readFileSync(projectFile(p,selected.mechanicConfig),'utf8')):null;
  return {id:selected.id+'@'+selected.version,scriptRef:'res://scripts/player.gd',scriptHash:hash(projectFile(p,'res://scripts/player.gd')),mechanic:mechanic?{ref:selected.mechanicConfig,hash:hash(projectFile(p,selected.mechanicConfig)),dash:mechanic.dash}:null,objects:selected.objects.map(o=>({...o,sourceHash:hash(projectFile(p,o.ref))}))};
}
export function validateScriptTarget(p,task,args){
  verifyStarter(p);
  if(starterFor(p).id===basic.id)throw Error('Basic candidate permits its bounded configuration tool only; Player script is immutable');
  const target=task.targets.find(t=>t.nodePath==='Player'&&t.resourcePath==='res://scenes/main.tscn');
  if(!target||target.invalid||args.scriptRef!=='res://scripts/player.gd'||target.scriptRef!==args.scriptRef)throw Error('Only the frozen Starter Player script may be edited');
  const file=projectFile(p,args.scriptRef);
  if(hash(file)!==args.sourceHash||target.scriptHash!==args.sourceHash)throw Error('Player script changed; refresh and reselect');
  if(typeof args.content!=='string'||Buffer.byteLength(args.content)>14000||!args.content.includes('extends CharacterBody2D')||!args.content.includes('class_name SurvivorPlayer'))throw Error('Invalid bounded Player script');
  return {target,file};
}
