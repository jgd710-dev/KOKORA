import fs from 'node:fs';import path from 'node:path';import {projectFile} from './access.mjs';
// Native Skill names come from SKILL.md; directory names remain path identities.
export function projectSkills(root){
 const dir=path.join(root,'.opencode','skills'),out=[];if(!fs.existsSync(dir))return out;
 const names=new Set();for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  if(e.isSymbolicLink())throw Error('HUB_UNSAFE_PROJECT_LINK');if(!e.isDirectory())continue;
  const file=projectFile(root,path.join(dir,e.name,'SKILL.md'));if(!fs.existsSync(file))continue;if(fs.lstatSync(file).isSymbolicLink())throw Error('HUB_UNSAFE_PROJECT_LINK');
  const front=fs.readFileSync(file,'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/),raw=front?.[1].match(/^name:\s*(.+?)\s*$/m)?.[1];
  const name=(raw||e.name).replace(/^['"]|['"]$/g,'').trim();if(!/^[\w-]+$/.test(name)||!/^[\w-]+$/.test(e.name))throw Error('HUB_SKILL_IDENTITY_INVALID');if(names.has(name))throw Error('HUB_SKILL_IDENTITY_AMBIGUOUS');names.add(name);out.push({name,directory:e.name,file});
 }return out;
}
export function nativeSkillPermissions(root){return Object.fromEntries(projectSkills(root).map(s=>[s.name,'allow']));}
export function mergeNativeSkillAliases(root,previous={}){const next={...previous};for(const s of projectSkills(root))if(next[s.name]===undefined&&previous[s.directory]==='allow')next[s.name]='allow';return next;}
export function projectSkillFile(root,name){return projectSkills(root).find(s=>s.name===name||s.directory===name)?.file||null;}
