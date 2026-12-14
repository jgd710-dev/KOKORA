import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {config} from '../godot/config.mjs';
import {creatorTools} from './tool-contract.mjs';
import {storyOperations} from './story-tools.mjs';
const c=config(),sdk=path.join(c.mcpRoot,'node_modules/@modelcontextprotocol/sdk/dist/esm');
const {McpServer}=await import(pathToFileURL(path.join(sdk,'server/mcp.js')));
const {StdioServerTransport}=await import(pathToFileURL(path.join(sdk,'server/stdio.js')));
const {z}=await import(pathToFileURL(path.join(c.mcpRoot,'node_modules/zod/index.js')));
const projectId=process.env.WORKBENCH_PROJECT_ID;
if(!/^[a-zA-Z0-9_-]+$/.test(projectId||''))throw Error('Project ID required');
const base='http://127.0.0.1:19350',ps=await fetch(base+'/projects').then(r=>r.json()),p=ps.find(p=>p.projectId===projectId);
if(p?.creatorModel!=='generic'||!p.canvasId||!p.executorSessionId)throw Error('Bound Generic Project required');
const invoke=async(action,args)=>{try{const r=await fetch(base+'/creator/'+projectId+'/tool-'+action,{method:'POST',headers:{'content-type':'application/json',origin:'http://127.0.0.1:19300'},body:JSON.stringify({...args,canvasId:p.canvasId,sessionId:p.executorSessionId}),signal:AbortSignal.timeout(15000)});return {content:[{type:'text',text:JSON.stringify(await r.json())}],...(!r.ok?{isError:true}:{})};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}};
const server=new McpServer({name:'kokora-creator',version:'0.1.0'}),vec=z.tuple([z.number(),z.number()]),values=z.object({name:z.string().optional(),description:z.string().max(1000).optional(),x:z.number().optional(),y:z.number().optional(),width:z.number().positive().optional(),height:z.number().positive().optional(),scaleX:z.number().positive().optional(),scaleY:z.number().positive().optional(),flip:z.boolean().optional(),rotation:z.number().optional(),visible:z.boolean().optional(),locked:z.boolean().optional(),assetId:z.string().optional(),animationAssetId:z.string().optional(),vfxAssetId:z.string().optional(),audioAssetId:z.string().optional(),data:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),vec,z.null()])).optional(),mapMode:z.enum(['STRUCTURE_ONLY','PLAYABLE_MAP','INDEX_MAP','FLOW','TIMELINE','UI_LAYOUT']).optional()}).strict();
server.tool('read_canvas',creatorTools.read_canvas,{scope:z.string().optional()},a=>invoke('state',a));
server.tool('list_assets',creatorTools.list_assets,{search:z.string().optional(),category:z.string().optional(),mediaKind:z.enum(['IMAGE','ANIMATION','AUDIO']).optional(),source:z.enum(['PROJECT','INSTALLED_PACK','SHARED_LIBRARY']).optional()},a=>invoke('assets',a));
const property=z.object({key:z.string(),label:z.string(),type:z.enum(['number','text','boolean','enum','color','vector','asset','object','container']),min:z.number().optional(),max:z.number().optional(),required:z.boolean().optional(),mediaKind:z.enum(['IMAGE','ANIMATION','AUDIO']).optional(),options:z.array(z.object({value:z.string(),label:z.string()})).optional()}).strict();
const op=z.discriminatedUnion('type',[
 ...storyOperations(z),
 z.object({type:z.literal('UPDATE_PROJECT_BRIEF'),values:z.object({title:z.string().max(80).optional(),direction:z.string().max(3000).optional(),status:z.enum(['DISCUSSING','DESIGN']).optional()}).strict()}),
 z.object({type:z.literal('CREATE_DEFINITION'),objectId:z.string().optional(),name:z.string(),assetId:z.string().optional(),schema:z.array(property).optional(),data:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),vec,z.null()])).optional()}),
 z.object({type:z.literal('ADD_OBJECT'),assetId:z.string(),objectId:z.string().optional(),position:vec,definitionId:z.string().optional(),name:z.string().optional()}),
 z.object({type:z.literal('UPDATE_OBJECT'),objectId:z.string(),values,editScope:z.enum(['CURRENT','SIMILAR','FUTURE']).optional()}),
 z.object({type:z.literal('CREATE_ANCHOR'),objectId:z.string().optional(),ownerObjectId:z.string().describe('Optional GENERIC_OBJECT ID in scope for a local anchor. Omit for scene anchors; the edit scope identifies their Container. Never a Container ID.').optional(),name:z.string(),position:vec}),
 z.object({type:z.literal('UPDATE_ANCHOR'),objectId:z.string(),name:z.string().optional(),position:vec.optional()}),
 z.object({type:z.literal('DEFINE_PROPERTIES'),objectId:z.string(),schema:z.array(property),values:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),vec,z.null()]))}),
 z.object({type:z.literal('CONNECT_PORTAL'),objectId:z.string().optional(),name:z.string().optional(),sourceAnchorId:z.string(),targetContainerId:z.string(),targetAnchorId:z.string(),returnTarget:z.object({containerId:z.string(),anchorId:z.string()}).optional()}),
 z.object({type:z.literal('DISCONNECT_PORTAL'),objectId:z.string()}),
 z.object({type:z.literal('REMOVE_OBJECT'),objectId:z.string()}),
 z.object({type:z.literal('CREATE_CONTAINER'),containerType:z.enum(['STRUCTURE_ONLY','PLAYABLE_MAP','INDEX_MAP','FLOW','TIMELINE','UI_LAYOUT']),name:z.string(),description:z.string().max(1000).optional(),objectId:z.string().optional(),position:vec.optional(),size:vec.optional()}),
 z.object({type:z.literal('MOVE_CONTAINER'),objectId:z.string(),position:vec}),
 z.object({type:z.literal('DELETE_CONTAINER'),objectId:z.string(),disconnectReferences:z.boolean().optional()}),
 z.object({type:z.literal('CONNECT'),objectId:z.string(),targetId:z.string(),bidirectional:z.boolean().optional()}),
 z.object({type:z.literal('DISCONNECT'),connectionId:z.string()}),
 z.object({type:z.literal('SET_CONTAINER_VISUAL'),objectId:z.string(),usage:z.enum(['CUSTOM_COVER','INDEX_BACKGROUND']),assetId:z.string()})
]);
server.tool('edit_draft',creatorTools.edit_draft,{scope:z.string(),expectedRevision:z.number().int().nonnegative(),operations:z.array(op.and(z.object({scope:z.string().describe("Optional per-operation scope for one atomic multi-scope design edit; use for entrance arrival/connection and dialogue content. All scopes must belong to this project.").optional()}))).min(1).max(100)},a=>invoke('edit',a));
await server.connect(new StdioServerTransport());
