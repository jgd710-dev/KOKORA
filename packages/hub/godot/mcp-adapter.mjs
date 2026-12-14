// Native MCP SDK, forwarding guarded operations to the one project-owned bridge.
import path from "node:path";
import {pathToFileURL} from "node:url";
import {config} from "./config.mjs";
import {modelPlanSchema} from '../platformer/plan-dispatch.mjs';
import {modelPlanSchema as metroidvaniaPlanSchema} from '../metroidvania/plan-dispatch.mjs';
import {contextToolDescription} from '../metroidvania/runtime-context.mjs';
import {profile as metroidvaniaProfile} from '../metroidvania/adapter/contract.mjs';
const c=config(), sdk=path.join(c.mcpRoot,"node_modules","@modelcontextprotocol","sdk","dist","esm");
const {McpServer}=await import(pathToFileURL(path.join(sdk,"server/mcp.js")));
const {StdioServerTransport}=await import(pathToFileURL(path.join(sdk,"server/stdio.js")));
const {z}=await import(pathToFileURL(path.join(c.mcpRoot,"node_modules/zod/index.js")));
const projectId=process.env.WORKBENCH_PROJECT_ID;
// P6 requests the same user-visible action; it cannot choose Apply or bypass review.
if (!/^[a-zA-Z0-9_-]+$/.test(projectId||"")) throw Error("Project ID required");
const server=new McpServer({name:"workbench-godot",version:"0.1.0"});
if(process.env.WORKBENCH_METROIDVANIA_PLAN==='1'){
 const originalPlanParser=z.fromJSONSchema(metroidvaniaPlanSchema);
 const invoke=async(args)=>{try{const plan=Object.hasOwn(args,'plan'),context=!plan&&args.context===true,status=!plan&&!context&&args.runtime_status===true;if(!plan&&!context&&!status)throw Error('PLAN_SCHEMA_INVALID');
   // Advertise a small conditional envelope; enforce the original complete typed schema on submission.
   if(plan){const parsed=originalPlanParser.safeParse(args.plan);if(!parsed.success)return {isError:true,content:[{type:'text',text:JSON.stringify({error:'PLAN_SCHEMA_INVALID',fields:parsed.error.issues.slice(0,8).map(issue=>({field:issue.path.join('.').slice(0,120),reason:issue.message.slice(0,180)})),feedback:'Use {context:true} for the current parameter contract. The original plan was rejected unchanged.',draftWrites:0,engineWrites:0})}]};}
   const r=await fetch('http://127.0.0.1:19350/metroidvania/'+projectId+'/'+(status?'plan-status':context?'plan-context':'plan-propose'),{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:19300'},body:JSON.stringify(args),signal:AbortSignal.timeout(30000)});return {content:[{type:'text',text:JSON.stringify(await r.json())}],...(!r.ok?{isError:true}:{})};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}};
 server.tool('metroidvania_propose_plan',contextToolDescription,{runtime_status:z.literal(true).optional(),context:z.literal(true).optional(),modules:z.array(z.enum(metroidvaniaProfile.supported_modules)).min(1).max(metroidvaniaProfile.supported_modules.length).optional(),operations:z.array(z.enum(metroidvaniaProfile.supported_operations)).min(1).max(metroidvaniaProfile.supported_operations.length).optional(),plan:z.unknown().optional()},invoke);
}else if(process.env.WORKBENCH_PLATFORMER_PLAN==='1'){
 const invoke=async(action,args={})=>{try{const r=await fetch('http://127.0.0.1:19350/platformer/'+projectId+'/'+action,{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:19300'},body:JSON.stringify(args),signal:AbortSignal.timeout(30000)});return {content:[{type:'text',text:JSON.stringify(await r.json())}],...(!r.ok?{isError:true}:{})};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}};
 server.tool('platformer_plan_context','Read frozen Platformer Room/Camera/Spawn/Goal/Kill Plane, registered capabilities, actual support positions and required preserve. Read before proposing; never writes Draft or Godot.',{},()=>invoke('plan-context'));
 server.tool('platformer_propose_plan','Submit ONE structured Platformer plan for user review. Enemy patrol requires solid support: range.left >= support_left + 16, range.right <= support_right - 16, width >= 40, containing Enemy X. Use dispatched final platform bounds; choose other support or omit an unsafe placement. Invalid plans are rejected. CLARIFY asks one question with no operations. Never applies or writes files.',{plan:z.fromJSONSchema(modelPlanSchema)},args=>invoke('plan-propose',args));
}else{
const arena=async(action,args={})=>{
  try{const r=await fetch('http://127.0.0.1:19350/survivor/'+projectId+'/'+action,{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:19300'},body:JSON.stringify(args),signal:AbortSignal.timeout(20000)});return {content:[{type:'text',text:JSON.stringify(await r.json())}],...(!r.ok?{isError:true}:{})};}
  catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}
};
server.tool('godot_request_product_play','Request the existing product Play action for the frozen project. Does NOT apply Draft or launch directly. UI offers version choices and the user decides. Use for play/run requests.',{},async()=>{
  const r=await fetch('http://127.0.0.1:19350/delivery/'+projectId+'/request-play',{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:19300'},body:'{}'});return {content:[{type:'text',text:JSON.stringify(await r.json())}],...(!r.ok?{isError:true}:{})};
});
server.tool('godot_arena_plan_context','Read the active frozen Survivor Arena scope and registered visual modules. Required before proposing. No Draft or engine writes.',{},()=>arena('plan-context'));
server.tool('godot_arena_propose_plan','Submit a versioned ScenePlan for user review only. Use the exact context contract. Never writes Draft or Godot; no automatic application.',{plan:z.object({version:z.literal('kokora.scene-plan/1'),planId:z.string(),projectId:z.string(),sceneId:z.string(),draftRevision:z.number(),engineFingerprint:z.string(),scope:z.object({canvasId:z.string(),sessionId:z.string(),coordinateSpaceId:z.string()}).strict(),operations:z.array(z.object({id:z.string(),operation:z.enum(['ADD_INSTANCE','MOVE_INSTANCE','DUPLICATE_INSTANCE','REMOVE_INSTANCE','APPEARANCE']),args:z.object({placementId:z.string(),moduleId:z.string().optional(),x:z.number().optional(),y:z.number().optional(),newPlacementId:z.string().optional(),scale:z.number().optional()}).strict(),reason:z.string(),dependencies:z.array(z.string())}).strict()).min(1).max(32),warnings:z.array(z.string())}).strict()},args=>arena('plan-propose',args));
const invoke=async(action,args={})=>{
  try{
    const response=await fetch("http://127.0.0.1:19350/godot/"+projectId+"/"+action,{method:"POST",headers:{"content-type":"application/json",origin:"http://127.0.0.1:19300"},body:JSON.stringify(args),signal:AbortSignal.timeout(45000)});
    const value=await response.json();
    return {content:[{type:"text",text:JSON.stringify(value)}],...(!response.ok?{isError:true}:{})};
  }catch(e){return {isError:true,content:[{type:"text",text:e.message}]};}
};
if(process.env.WORKBENCH_WORLD_DESIGN==='1'){
  server.tool('scene_plan_context','Read frozen Scene Layout bounds, grid, registered modules and placements. Only available when user entered Scene Layout. No files may be edited.',{},()=>invoke('scene-plan-context'));
  server.tool('scene_propose_plan','Submit registered module placements as design only. Must first read scene_plan_context. User applies later; never write tscn or claim applied/verified.',{plan:z.object({placements:z.array(z.object({placementId:z.string(),moduleId:z.string(),x:z.number(),y:z.number()})).min(1).max(12)})},args=>invoke('scene-propose',args));
  server.tool('world_plan_context','Read frozen current project/scope/coordinate space, existing places, allowed types and templates. Must read before proposing. Logical design only; no file or Godot writes.',{},()=>invoke('world-plan-context'));
  server.tool('world_propose_plan','Submit one constrained Spatial Plan as DESIGN_ONLY in the frozen scope. Use Chinese names and logical coordinates; do not overlap places. No arbitrary paths, scenes or scripts. Never claim game content was implemented.',{plan:z.object({nodes:z.array(z.object({id:z.string(),name:z.string(),type:z.string(),parentId:z.string(),x:z.number(),y:z.number(),thumbnailId:z.literal('official-place')})).max(12),relations:z.array(z.object({id:z.string(),from:z.string(),to:z.string(),type:z.string(),scopeId:z.string()})).max(16)})},args=>invoke('world-propose',args));
}else{
server.tool("godot_project_status","Read actual editor root, current scene, unsaved scenes and playing state. Never infer connection from cwd.",{},()=>invoke("status"));
server.tool('survivor_basic_read_enemies','Independently read real enemy definitions for the exact installed Basic candidate. Definitions create dynamic enemies, not saved instances.',{},()=>invoke('basic-read'));
server.tool('survivor_basic_set_tank_speed','Only the installed Basic candidate: change Tank shared definition speed within baseline 43.2 to 48. Select the real Enemy definitions card; frozen source hash, matching clean editor and stopped playtest required. Independently rereads using Godot. Never bypass a rejection or retry unknown writes.',{value:z.number().min(43.2).max(48),sourceHash:z.string()},args=>invoke('basic-tank',args));
server.tool("survivor_read_balance","For the audited existing Survivor template only: independently read actual shared JSON startup parameters using Godot. Read scripts/game.gd, player.gd and spawner.gd to identify consumers before edits.",{},()=>invoke("survivor-read"));
server.tool("survivor_set_parameter","Modify one audited shared startup parameter and independently reread with Godot. Requires frozen selected Player or Spawner with balanceHash, clean matching editor, stopped playtest. No script/scene edits. Do not retry rejection via another tool.",{parameter:z.enum(["player.move_speed","spawn.start_interval"]),value:z.number(),sourceHash:z.string()},args=>invoke("survivor-set",args));
server.tool("godot_read_scene","Read a bounded saved PackedScene using Godot SceneState; distinguish definitions, instances and shared references.",{sceneRef:z.string()},args=>invoke("read",args));
server.tool("godot_set_property_and_save","Modify only the frozen selected node through native Godot MCP, save the target scene and independently reread it. Reject stale/unsaved/wrong-project targets. Never retry unknown results.",{
  sceneRef:z.string(),nodePath:z.string(),property:z.enum(["position","scale","rotation","text"]),value:z.any(),sourceHash:z.string()
},args=>invoke("set-and-save",args));
server.tool('survivor_update_player_script','Update the selected KOKORA Starter Player shared script via native Godot MCP, save and independently parse/reread. Read relevant Skills and original full script first. Only existing Player script permitted; no new controllers, scene changes or assets. Rejected or uncertain writes must not be retried through other tools.',{scriptRef:z.literal('res://scripts/player.gd'),sourceHash:z.string(),content:z.string().max(14000)},args=>invoke('starter-script',args));
server.tool('survivor_set_dash','Enable or disable only the installed optional Dash in the selected 0.2.0-dev.1 Starter. Requires frozen Player, matching mechanics.json SHA-256, matching clean Godot editor and stopped playtest. Uses independent Godot engine write and reread. Do not bypass or retry uncertain writes.',{enabled:z.boolean(),sourceHash:z.string()},args=>invoke('survivor-dash',args));
}
}
await server.connect(new StdioServerTransport());
