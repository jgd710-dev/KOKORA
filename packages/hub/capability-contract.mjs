import fs from'node:fs';import{hubAgentToolNames}from'./agent-tools.mjs';import{requiredEngineVersion}from'./access.mjs';import{projectSkills}from'./project-skills.mjs';import{storyTaskContext,isStoryDocument,storyIntent}from'./story-contract.mjs';import{projectIndexView}from'./scene-index.mjs';
import {EXECUTION_EFFICIENCY_BLOCK} from './execution-efficiency.mjs';
const buildInfo=JSON.parse(fs.readFileSync(new URL('../../apps/desktop/build-info.json',import.meta.url),'utf8'));
const packageInfo=JSON.parse(fs.readFileSync(new URL('../../apps/desktop/package.json',import.meta.url),'utf8'));
export const capabilitySources=['hub/scene-index.mjs','hub/story-contract.mjs','hub/agent-tools.mjs','hub/agent-assets.mjs','hub/project-skills.mjs','project/binding.mjs'];
// A compact projection of the real plugin registration, not another permission
// registry. UI actions intentionally have no invented agent tool equivalents.
export function capabilityDirectory({project,tools,imageSupported,knowledge}){
 const query=(tool,args)=>({tool,args}),registered=Object.keys(tools);
 const capabilities=[
  {id:'project',title:'工程管理',status:'USER_UI',userActions:['我的工程：创建空白游戏、切换、打开Godot、运行、导出'],note:'这些按钮不是新增AI工具。原生文件工具仅可在当前授权工程自由创作。'},
  {id:'modules',title:'游戏功能模块',tool:'hub_assets',queries:[query('hub_assets',{action:'list',scope:'installed'})],details:'按精确moduleId查询；返回真实入口、版本、README-AI和导入状态。',reference:'使用结果readmeAI的packageId/version/ref调用hub_reference；导入成功与接线/运行不同。'},
  {id:'materials',title:'素材典藏',tool:'hub_assets',queries:[query('hub_assets',{action:'list',scope:'installed'}),query('hub_assets',{action:'list',scope:'project'}),query('hub_assets',{action:'list',scope:'game'})],details:'用search或assetIds缩小查询，按真实来源受控导入独立副本；资源包安装属于用户素材库界面。'},
  {id:'world',title:'世界场景',tool:'hub_assets',queries:[query('hub_assets',{action:'list',scope:'game',view:'scenes'})],details:'读取现有场景索引；世界浏览和实时交互窗口是用户界面，索引不证明试玩或截图。'},
  {id:'story',title:'剧情',tool:'hub_assets',queries:[query('hub_assets',{action:'list',scope:'game',view:'story'})],details:'读取现有剧情索引；项目约定与实际源码为准，文件写入不等于剧情页已识别。'},
  {id:'godot',title:'Godot运行检查',tool:'hub_godot_check',queries:[query('hub_godot_check',{mode:'import'}),query('hub_godot_check',{mode:'run'})],details:'原有受控Godot检查；headless结果不证明画面、人工交互或手感。'},
  {id:'screenshot-v3',title:'截图V3',tool:'hub_game_screenshot',modelImageInput:imageSupported===true?'SUPPORTED':imageSupported===false?'UNSUPPORTED':'UNKNOWN',details:'明确当前工程已保存的res://场景；原始玩家相机/可见UI，隔离真实渲染。模型不支持图片或未知时不能宣称AI已看图。'},
  {id:'skills',title:'通用Skill知识',tool:'hub_reference',queries:[query('hub_reference',{source:'knowledge',action:'list'})],catalog:{id:knowledge.catalogId,version:knowledge.catalogVersion,count:knowledge.skills.length},projectSkills:projectSkills(project.rootPath).map(s=>({name:s.name})),details:'通用知识按skillId/version读取；项目原生Skill保留原机制；模块API另读精确README-AI，不重复正文。'}
 ].map(c=>({...c,...(c.tool?{status:registered.includes(c.tool)?'REGISTERED_IN_CURRENT_PLUGIN':'UNAVAILABLE'}:{})}));
 return {source:'capabilities',projectId:project.projectId,rootPath:project.rootPath,readOnly:true,capabilities,tools:registered.map(name=>({name,arguments:Object.keys(tools[name].args),summary:tools[name].description.split('. ')[0]})),sources:capabilitySources,note:'登记不是一次成功执行，写入/运行仍受当前工程授权检查。此目录不增加权限、固定流程或创作规模限制。'};
}
const attachmentFooter='需要把附件放入画布或作为生成参考图时，先调用 canvas_create_attachment_nodes，再使用返回的画布节点 ID 创建生成流程。';
export function normalizeHubPrompt(prompt,attachments=[]){
 // Remove only the locked Agent's generated suffix, never the user's own text.
 return attachments.length&&prompt.includes('\n\n本轮可用图片附件（顺序与图片输入一致）：')&&prompt.endsWith(attachmentFooter)?prompt.slice(0,-attachmentFooter.length).trimEnd():prompt;
}
// P0: advice (never a requirement or a gate) for projects of the Q platformer toolkit. Placeable objects written as scene nodes (or layout
// data with stable ids) can later be selected, moved and saved in the tour; procedural content stays welcome.
// IMPORTANT: this text ends up in the request's SYSTEM prompt, which sits before the whole conversation history. Anything in it that varies
// from one task to the next breaks the provider's prefix cache for the entire history (measured on the 10-27 bill: 85% of all uncached input
// tokens were the first request of each task). So this advice is constant for a project: always present for Q toolkit projects, never
// switched on and off by keywords of the current request.
export const EDITABLE_STRUCTURE_ADVICE='\n【可编辑结构建议（建议，不是要求）】可摆放的建筑、装饰、机关、NPC 等，优先写成场景（.tscn）里的节点，或写进带稳定 id 的布局数据，方便用户之后在巡览里点选、移动、缩放并保存；复杂算法、程序化生成、刷怪等真正适合用代码的内容，照常用代码；不需要把所有地图物体都改成静态节点。';
export function editableStructureAdvice(project){
 return (project?.enabledToolkits||[]).some(k=>String(k).startsWith('kokora.toolkit.amber-glade.'));
}
// The SYSTEM part: constant for a project (see the note above). Request-dependent paragraphs live in capabilityRequestContext and go to the user message.
export function capabilitySystemContext({project}){
 const scope={projectId:project.projectId,rootPath:project.rootPath,canvasId:project.canvasId,sessionId:project.sessionId};
 let text='\n【KOKORA '+packageInfo.version+' '+buildInfo.buildId+' 运行时能力约定】\n本次冻结工程：'+JSON.stringify(scope)+'。res://相对上述根目录；授权范围、模型、现有工具权限保持不变。新会话和继续会话都以本次绑定为准，切换导航不改写正在执行任务的归属。Godot目标版本为'+requiredEngineVersion+'，此说明没有启动引擎，不宣称本次已实测版本。\n当前Hub插件声明的工具：'+hubAgentToolNames.join('、')+'；其余原生工具、MCP和Skills以本轮实际工具定义及技能发现为准，不根据名称猜测可调用性。Hub不是Canvas编辑器；当前未提供canvas_create_attachment_nodes，不要求先建画布附件节点。工程内原创玩法、脚本、场景、Shader、VFX和剧情不受本说明限制。\n文件写入、软件索引识别、页面实际展示、Godot导入、实际交互是不同证据。分别报告完成/部分完成/失败；文件存在但索引不识别时明确缺失条件，不把README或模型文字当成功证据。';
 text+='\n【按需参考】hub_reference可发现当前工作台能力目录(source=capabilities,action=list)与通用Skill目录(source=knowledge,action=list)。按任务选择，正文不随会话加载；模块接口另读真实README-AI，未覆盖玩法可自由开发。';
 if(editableStructureAdvice(project))text+=EDITABLE_STRUCTURE_ADVICE;
 text+=EXECUTION_EFFICIENCY_BLOCK;
 return text;
}
// Paragraphs the current request selects by keyword. They are advice, nothing is withheld from the model: they travel in the user message, after the history, so they never break the prefix cache.
export function capabilityRequestContext({project,prompt,attachments=[],imageSupported=false}){
 let text='';
 text+=storyTaskContext(project,prompt);
 if(/关卡|场景|世界浏览|截图|坐标|level|scene/i.test(prompt))text+='\n【世界浏览】沿用当前工程scene-index：主场景、真实关联/声明场景，以及脚本/继承链建立玩家和相机的独立空间关卡可被发现；HUD、角色/特效预制体等辅助资源不会无条件当成关卡。新建后用hub_assets(action=list,scope=game,view=scenes)读取实际ref/role/excluded；缺少截图不是场景创建失败。自动任务事件及“刷新场景”更新列表，“刷新画面”另行生成Godot真实截图。坐标1～10来自用户已选截图；这只是单次位置参考上限，不限制实际场景的创建或修改数量；WORLD_2D才可按记录的变换/版本参考，VISUAL_REFERENCE或过期图不可当精确工程坐标。不要替用户编造坐标、场景或已生成截图。';
 if(/素材|资源|贴图|动画|音效|asset|texture/i.test(prompt))text+='\n【素材】沿用hub_assets查询：scope=game是本工程已有资源，project是个人导入记录，package是当前选择的默认包，installed或显式包ID可查其他已安装包。采用返回的真实res://引用，不猜素材母库绝对路径。已安装包经现有import进入assets/installed/<packageId>/<version>/；文件存在、场景已引用、动画/声音实际播放需分别验证。';
 if(attachments.length||/附件|上传|拖入|图片|视频|音频|attachment/i.test(prompt))text+='\n【附件】当前提交图片数量：'+attachments.length+'；当前模型声明图片输入能力：'+imageSupported+'。实际图片文件part已由原生适配器传递，不能把文件名或路径当成理解内容。现有入口与适配器不处理视频帧/音频转写，不能宣称支持。聊天图片不是自动落盘的Godot资源，不编造其文件路径；已有授权文件来源可继续使用正常文件工具及素材导入，缺少可读文件来源时准确说明。无需调用不存在的附件建节点工具。';
 if(/skills?|技能包|工具包|MCP|可用工具/i.test(prompt)){const skills=projectSkills(project.rootPath);text+='\n【项目Skills】当前项目元数据发现：'+(skills.map(s=>s.name).join('、')||'未在.opencode/skills发现')+'。发现不等于已调用，执行能力及权限仍以原生工具返回为准，不承诺未暴露的MCP。';}
 return text;
}
export function capabilityContext(args){return capabilitySystemContext(args)+capabilityRequestContext(args);}

// Completion evidence only; never authorizes, blocks, retries or rolls back writes.
export function verifyCapabilityResult({project,prompt,changes=[]}){
 if(storyIntent(prompt)&&changes.some(c=>/\.(?:tscn|gd|json)$/i.test(c.path||''))){
  try{const index=projectIndexView(project,'story'),paths=new Set(changes.map(c=>'res://'+String(c.path||'').replaceAll('\\','/'))),warnings=index.storyWarnings.filter(w=>paths.has(w.source)||paths.has(w.sceneRef)||paths.has('res://.kokora/hub-index.json'));
   const matched=index.chapters.filter(c=>c.contractVersion&&[c.source,c.sceneRef,...Object.keys(c.sourceHashes||{})].some(ref=>paths.has(ref)));
   const legacy=index.chapters.filter(c=>c.state==='SOURCE_CONNECTED'&&[c.source,c.sceneRef].some(ref=>paths.has(ref)));
   const metadataChanged=paths.has('res://.kokora/hub-index.json'),explicit=/NPC|对话|剧情|对白|区域触发|Boss.{0,8}事件|dialogue|story/i.test(prompt);
   if(matched.length||metadataChanged||explicit){const readable=!warnings.length&&(matched.length+legacy.length>0||metadataChanged&&index.chapters.every(c=>!c.contractVersion));return {kind:'story',projectId:project.projectId,indexReadable:readable,pageDisplayVerified:false,gameplayVerified:false,files:changes.map(c=>c.path),recognized:[...matched,...legacy].map(c=>({storyId:c.storyId,title:c.title,source:c.source,documentSha256:c.documentSha256})),warnings,message:readable?'剧情数据引用已校验；脚本消费、状态条件及页面/试玩未自动证明。':'文件写入成功、剧情展示未完成：存在缺失登记或引用问题，请读取storyWarnings并核对同一真实数据来源。'};}
  }catch(error){return {kind:'story',projectId:project.projectId,indexReadable:false,pageDisplayVerified:false,message:'剧情引用验证失败（'+error.message+'）；文件改动仍保留。'};}
 }
 if(!/剧情总览|(?:新增|修改|更新|补充|写入|编写).{0,12}剧情章节|story\s+(?:overview|chapter)/i.test(prompt))return null;
 const documents=changes.filter(c=>/\.md$/i.test(c.path||''));if(!documents.length)return null;
 try{const index=projectIndexView(project,'story'),written=documents.filter(c=>c.kind!=='deleted'),matched=index.chapters.filter(c=>written.some(f=>c.source==='res://'+f.path.replaceAll('\\','/'))),removed=documents.filter(c=>c.kind==='deleted'&&isStoryDocument(c.path));
 const indexReadable=matched.some(c=>c.bodyChars>0)||!written.length&&removed.length>0;
 return {kind:'story',projectId:project.projectId,indexReadable:!!indexReadable,pageDisplayVerified:false,files:documents.map(c=>c.path),recognized:matched.map(c=>({title:c.title,source:c.source,documentSha256:c.documentSha256,bodyChars:c.bodyChars})),message:indexReadable?'剧情索引已读取本次文件变化；页面实际展示尚未验证。':'文件写入成功、剧情展示未完成：本次Markdown变化未形成可读取的剧情正文入口；请核对实际剧情路径与内容，修改README不等于接入。'};
 }catch(error){return {kind:'story',projectId:project.projectId,indexReadable:false,pageDisplayVerified:false,message:'文件写入成功、剧情展示未完成：剧情索引读取失败（'+error.message+'）。'};}
}
