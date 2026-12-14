// On-demand checks only. No scripts run; copied game resources are never removed.
import fs from 'node:fs/promises';import path from 'node:path';
export async function installationReferences(project,folder){
 const base=path.resolve(project.rootPath),needle=path.resolve(folder).replaceAll('\\','/').toLowerCase(),found=[];
 let files=0;const st=await fs.stat(base).catch(()=>null);if(!st?.isDirectory())throw Error('PROJECT_REFERENCE_UNKNOWN：工程《'+project.name+'》路径不可访问，不能确认引用已解除。');
 async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){
  if(['.git','.godot','node_modules'].includes(e.name))continue;const f=path.join(dir,e.name),relative=path.relative(base,f).replaceAll('\\','/');
  if(e.isSymbolicLink()){const target=(await fs.realpath(f)).replaceAll('\\','/').toLowerCase();if(target===needle||target.startsWith(needle+'/'))found.push(relative);continue;}
  if(e.isDirectory()){await walk(f);continue;}
  if(!/\.(tscn|tres|gd|godot|cfg|json|md)$/.test(e.name)||/auth|credential|provider|secret|opencode\.json|\.env/i.test(e.name))continue;
  if(++files>30000||(await fs.stat(f)).size>8*1024*1024)throw Error('PROJECT_REFERENCE_UNKNOWN：工程《'+project.name+'》引用检查超出安全范围，未解除绑定。');
  const text=(await fs.readFile(f,'utf8')).replaceAll('\\\\','/').replaceAll('\\','/').toLowerCase();if(text.includes(needle))found.push(relative);
 }}await walk(base);return found;
}
