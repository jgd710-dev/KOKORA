import {projectSkillFile,mergeNativeSkillAliases} from './project-skills.mjs';
// Public locked-OpenCode hook. Chat never needs engine preflight; project writes do.
import fs from 'node:fs';
import path from 'node:path';
import {assertProjectIdentity,projectFile} from './access.mjs';
import {hubAgentTools,hubAgentToolNames} from './agent-tools.mjs';
import {workspaceRoot} from './paths.mjs';
import {apiOrigin} from '../../apps/desktop/network.mjs';
import {viewportModelCapabilities} from './game-screenshot.mjs';
export function hubToolBoundary({project,authorization,commands=[],skills=[],getProject=()=>project}){
  const frozen={...project};
  return async(input,output)=>{
    const owner=getProject();
    if(!owner||owner.projectId!==frozen.projectId||owner.rootPath!==frozen.rootPath||owner.canvasId!==frozen.canvasId)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
    if(input.sessionID!==owner.executorSessionId)throw Error('HUB_SESSION_MISMATCH');
    if(['infinite-canvas_canvas_get_state','infinite-canvas_canvas_get_selection'].includes(input.tool))return;
    if(input.tool==='skill'){
      const name=output.args.name;
      if(!skills.includes(name)||!/^[\w-]+$/.test(name))throw Error('HUB_SKILL_NOT_REGISTERED');
      const file=projectSkillFile(frozen.rootPath,name);if(!file)throw Error('HUB_SKILL_NOT_REGISTERED');
      if(!fs.existsSync(file))throw Error('HUB_SKILL_NOT_REGISTERED');return;
    }
    if(input.tool==='hub_assets'&&output.args.action==='list')return;
    if(input.tool==='hub_reference')return;
    if(!['read','edit','write','bash',...hubAgentToolNames].includes(input.tool))throw Error('HUB_TOOL_NOT_ALLOWED');
    if(input.tool==='read'){projectFile(frozen.rootPath,output.args.filePath,{allowRoot:true});return;}
    const current=await authorization();assertProjectIdentity(current,owner);
    if(current.allowed!==true)throw Error('HUB_ENGINE_OPERATION_DENIED');
    if(hubAgentToolNames.includes(input.tool))return;
    if(input.tool==='bash'){
      if(!commands.includes(output.args.command))throw Error('HUB_COMMAND_NOT_AUTHORIZED');
      if(!output.args.workdir||path.resolve(output.args.workdir)!==path.resolve(frozen.rootPath))throw Error('HUB_COMMAND_WORKDIR_MISMATCH');
    }else projectFile(frozen.rootPath,output.args.filePath);
  };
}
export default async function(){
  const id=process.env.WORKBENCH_HUB_PROJECT_ID;
  if(!id)throw Error('HUB_PROJECT_REQUIRED');
  const registry=path.join(workspaceRoot,'work/foundation-r4/projects.json');
  const project=JSON.parse(fs.readFileSync(registry,'utf8')).find(p=>p.projectId===id);
  if(!project)throw Error('HUB_PROJECT_REQUIRED');
  const native=JSON.parse(fs.readFileSync(process.env.OPENCODE_CONFIG,'utf8'));
  const commands=Object.entries(native.permission?.bash||{}).filter(([command,decision])=>decision==='allow'&&!command.includes('*')).map(([command])=>command);
  const skills=Object.entries(mergeNativeSkillAliases(project.rootPath,native.permission?.skill||{})).filter(([name,decision])=>decision==='allow'&&/^[\w-]+$/.test(name)).map(([name])=>name);
  fs.writeFileSync(path.join(path.dirname(registry),id,'hub-plugin-loaded.json'),JSON.stringify({pid:process.pid,projectId:id,mode:'hub',sessionId:project.executorSessionId}));
  const authorization=async()=>{const r=await fetch(apiOrigin+'/hub/runtime-authorization/'+encodeURIComponent(id),{signal:AbortSignal.timeout(30000)});const v=await r.json();if(!r.ok)throw Error(v.error||'HUB_ENGINE_OPERATION_DENIED');return v;};
  const boundary=hubToolBoundary({project,authorization,commands,skills,getProject:()=>JSON.parse(fs.readFileSync(registry,'utf8')).find(p=>p.projectId===id)});
  const {root,state,settings,bindings}=await import('./runtime.mjs');
  const {createPackages}=await import('../registry/service.mjs');
  const getContext=()=>{try{const r=JSON.parse(fs.readFileSync(path.join(path.dirname(registry),id,'result.json'),'utf8'));return r.projectId===id&&r.sessionId===project.executorSessionId?r.hubAssets:null;}catch{return null;}};
  const images=viewportModelCapabilities();
  return {'chat.params':images.observe,'tool.execute.before':boundary,tool:await hubAgentTools({project,boundary,getContext,materialState:state,imageCapability:images.get,packages:createPackages({root,state,bindings,engine:async()=>({})}),zodFile:path.join(settings.agentRoot,'node_modules/zod/v4/index.js')})};
}
import {fileURLToPath} from 'node:url';
