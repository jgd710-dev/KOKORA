// Generic design data lives in the existing Creator Draft; no gameplay scheduler.
export const storyTypes=['FLOW_NODE','FLOW_EDGE','DESIGN_VARIABLE','EVENT_BINDING','TIMELINE_CLIP','UI_ELEMENT'];
export const storyModes=['FLOW','TIMELINE','UI_LAYOUT'];
export const nodeKinds=['START','DIALOGUE','CONDITION','BRANCH','ACTION','END'];
export const clipKinds=['IMAGE','TEXT','ANIMATION','AUDIO','TRANSITION','EVENT'];
export const byScope=(ms,scope)=>ms.filter(m=>storyTypes.includes(m.module_type)&&m.properties.parentId===scope);
const find=(ms,id)=>ms.find(m=>m.instance_id===id),finite=Number.isFinite;
const vector=v=>Array.isArray(v)&&v.length===2&&v.every(finite);
const text=v=>typeof v==='string',name=v=>text(v)&&!!v.trim()&&v.length<=200;
const optionalRef=(ms,id,types,label)=>{if(id&&!types.includes(find(ms,id)?.module_type))throw Error(label+'引用已失效，请重新选择');};
const containerRef=(ms,id,mode)=>{if(!id||id==='WORLD'&&!mode)return;const m=find(ms,id);if(m?.module_type!=='CONTAINER'||mode&&m.properties.mapMode!==mode)throw Error('设计容器引用无效');};
export function validateCondition(c,ms){
 if(!c)return;
 if(c.op==='all'||c.op==='any'){if(!Array.isArray(c.items)||!c.items.length)throw Error('逻辑条件需要至少一项');for(const v of c.items)validateCondition(v,ms);return;}
 if(c.op==='not'){if(!c.item)throw Error('取反条件缺少内容');validateCondition(c.item,ms);return;}
 const variable=find(ms,c.variableId);if(c.op!=='compare'||variable?.module_type!=='DESIGN_VARIABLE'||!['eq','ne','gt','gte','lt','lte'].includes(c.comparator))throw Error('条件变量或比较方式无效');
 validateValue(variable.properties,c.value,ms);if(!['eq','ne'].includes(c.comparator)&&variable.properties.valueType!=='NUMBER')throw Error('大小比较仅支持数字变量');
}
export function validateValue(p,value,ms){
 if(p.valueType==='BOOLEAN'&&typeof value!=='boolean'||p.valueType==='NUMBER'&&!finite(value)||['STRING','ENUM','OBJECT'].includes(p.valueType)&&!text(value))throw Error('变量值类型不匹配');
 if(p.valueType==='ENUM'&&(!Array.isArray(p.options)||!p.options.includes(value)))throw Error('变量值不在选项中');
 if(p.valueType==='OBJECT')optionalRef(ms,value,['GENERIC_OBJECT'],'变量对象');
}
export function evaluateCondition(c,values){
 if(!c)return true;
 if(c.op==='all')return c.items.every(v=>evaluateCondition(v,values));
 if(c.op==='any')return c.items.some(v=>evaluateCondition(v,values));
 if(c.op==='not')return !evaluateCondition(c.item,values);
 const a=values[c.variableId],b=c.value;return {eq:()=>a===b,ne:()=>a!==b,gt:()=>a>b,gte:()=>a>=b,lt:()=>a<b,lte:()=>a<=b}[c.comparator]?.()??false;
}
const fields={
 FLOW_NODE:['kind','speaker','speakerObjectId','portraitAssetId','audioAssetId','lines','choices','condition','timelineId','uiId','actionReference','assignments'],
 FLOW_EDGE:['sourceId','targetId','outcome','condition'],
 DESIGN_VARIABLE:['valueType','initialValue','options'],
 EVENT_BINDING:['sourceId','flowId','eventLabel','condition'],
 TIMELINE_CLIP:['kind','start','duration','track','assetId','text','transition','eventNodeId','position','size','opacity'],
 UI_ELEMENT:['kind','text','assetId','size','zIndex','visible','align','color','background','value','bindingId','stateVariableId','stateStyle','parentElementId']
};
export function validateStory(ms,pool){
 for(const m of ms.filter(m=>storyTypes.includes(m.module_type))){const p=m.properties;
  if(!name(p.name)||!vector(m.position))throw Error('设计元素需要名称及有效位置');containerRef(ms,p.parentId);if(!p.parentId||p.parentId==='WORLD'&&!['DESIGN_VARIABLE','EVENT_BINDING'].includes(m.module_type))throw Error('请在设计容器内创建剧情元素');
  for(const k of Object.keys(p))if(!['name','parentId',...fields[m.module_type]].includes(k))throw Error('不支持的设计属性：'+k);
  const media=(key,kind)=>{if(!p[key]||!pool)return;const a=pool.find(a=>a.assetId===p[key]);if(!a||kind==='AUDIO'&&!a.format||kind!=='AUDIO'&&a.format||kind==='ANIMATION'&&!a.animationStates?.length)throw Error('素材引用不存在或媒体类型不兼容');};
  if(m.module_type==='FLOW_NODE'){
   containerRef(ms,p.parentId,'FLOW');if(!nodeKinds.includes(p.kind))throw Error('流程节点类型无效');optionalRef(ms,p.speakerObjectId,['GENERIC_OBJECT'],'说话者');media('portraitAssetId','IMAGE');media('audioAssetId','AUDIO');
   if(!Array.isArray(p.lines)||p.lines.some(l=>!text(l))||!Array.isArray(p.choices))throw Error('对话内容类型无效');
   const seen=new Set();for(const c of p.choices){if(!name(c.id)||!name(c.text)||seen.has(c.id))throw Error('对话选项需要唯一标识和文字');seen.add(c.id);validateCondition(c.condition,ms);}
   validateCondition(p.condition,ms);containerRef(ms,p.timelineId,'TIMELINE');containerRef(ms,p.uiId,'UI_LAYOUT');
   for(const a of p.assignments||[]){const v=find(ms,a.variableId);if(v?.module_type!=='DESIGN_VARIABLE')throw Error('赋值变量无效');validateValue(v.properties,a.value,ms);}
  }else if(m.module_type==='FLOW_EDGE'){
   const a=find(ms,p.sourceId),b=find(ms,p.targetId);if(a?.module_type!=='FLOW_NODE'||b?.module_type!=='FLOW_NODE'||a.properties.parentId!==p.parentId||b.properties.parentId!==p.parentId)throw Error('流程连接必须引用当前流程中的节点');validateCondition(p.condition,ms);
   if(p.outcome&&!['next','true','false'].includes(p.outcome)&&!a.properties.choices.some(c=>c.id===p.outcome))throw Error('连接出口必须对应节点选项或条件分支');
   if(ms.some(o=>o!==m&&o.module_type==='FLOW_EDGE'&&o.properties.sourceId===p.sourceId&&o.properties.outcome===p.outcome&&o.properties.parentId===p.parentId))throw Error('同一节点出口已有连接，请先断开或更改出口');
  }else if(m.module_type==='DESIGN_VARIABLE'){
   if(!['BOOLEAN','NUMBER','STRING','ENUM','OBJECT'].includes(p.valueType))throw Error('变量类型无效');validateValue(p,p.initialValue,ms);
  }else if(m.module_type==='EVENT_BINDING'){
   optionalRef(ms,p.sourceId,['GENERIC_OBJECT','GENERIC_ANCHOR','CONTAINER'],'事件来源');if(!p.sourceId||!p.flowId)throw Error('请选择事件来源和流程');containerRef(ms,p.flowId,'FLOW');validateCondition(p.condition,ms);
  }else if(m.module_type==='TIMELINE_CLIP'){
   containerRef(ms,p.parentId,'TIMELINE');if(!clipKinds.includes(p.kind)||!finite(p.start)||p.start<0||!finite(p.duration)||p.duration<=0||!Number.isInteger(p.track)||p.track<0||!vector(p.position)||!vector(p.size)||p.size.some(n=>n<=0)||!finite(p.opacity)||p.opacity<0||p.opacity>1)throw Error('演出片段的时间、轨道或画面范围无效');media('assetId',p.kind);optionalRef(ms,p.eventNodeId,['FLOW_NODE'],'演出事件');if(!['NONE','FADE_IN','FADE_OUT','GODOT_EFFECT'].includes(p.transition))throw Error('过渡方式无效');
  }else if(m.module_type==='UI_ELEMENT'){
   containerRef(ms,p.parentId,'UI_LAYOUT');if(!['CONTAINER','IMAGE','TEXT','BAR'].includes(p.kind)||!vector(p.size)||p.size.some(n=>n<=0)||!finite(p.zIndex)||typeof p.visible!=='boolean'||!['left','center','right'].includes(p.align)||!/^#[0-9a-f]{6,8}$/i.test(p.color)||!/^#[0-9a-f]{6,8}$/i.test(p.background)||!finite(p.value)||p.value<0||p.value>1)throw Error('UI布局或样式数据无效');media('assetId','IMAGE');optionalRef(ms,p.bindingId,['DESIGN_VARIABLE'],'UI值');optionalRef(ms,p.stateVariableId,['DESIGN_VARIABLE'],'UI状态');
   if(p.stateStyle&&Object.entries(p.stateStyle).some(([k,v])=>k==='visible'?typeof v!=='boolean':!['color','background'].includes(k)||!/^#[0-9a-f]{6,8}$/i.test(v)))throw Error('UI状态样式无效');
   let current=m;const visited=new Set([m.instance_id]);while(current.properties.parentElementId){current=find(ms,current.properties.parentElementId);if(current?.module_type!=='UI_ELEMENT'||current.properties.parentId!==p.parentId||current.properties.kind!=='CONTAINER'||visited.has(current.instance_id))throw Error('UI父容器引用无效或循环');visited.add(current.instance_id);}
  }
 }return ms;
}
export function editStory(ms,i,scope){
 const add={ADD_FLOW_NODE:'FLOW_NODE',CONNECT_FLOW:'FLOW_EDGE',DEFINE_VARIABLE:'DESIGN_VARIABLE',BIND_EVENT:'EVENT_BINDING',ADD_TIMELINE_CLIP:'TIMELINE_CLIP',ADD_UI_ELEMENT:'UI_ELEMENT'}[i.type];
 if(!add&&!['UPDATE_DESIGN_ELEMENT','REMOVE_DESIGN_ELEMENT'].includes(i.type))return null;
 const next=structuredClone(ms),m=next.find(m=>m.instance_id===i.objectId);
 if(add){const kind=i.values?.kind,defaults={FLOW_NODE:{kind:'DIALOGUE',speaker:'',lines:[],choices:[],assignments:[]},FLOW_EDGE:{outcome:'next'},DESIGN_VARIABLE:{valueType:'BOOLEAN',initialValue:false},EVENT_BINDING:{eventLabel:'设计关联'},TIMELINE_CLIP:{kind:'TEXT',start:0,duration:3,track:0,text:'',transition:'NONE',position:[0,0],size:[1280,720],opacity:1},UI_ELEMENT:{kind:'TEXT',text:'文字',size:[260,70],zIndex:0,visible:true,align:'left',color:'#eeeeee',background:'#202630',value:.75}}[add];
  next.push({instance_id:i.objectId||'design:'+crypto.randomUUID().replaceAll('-',''),module_type:add,position:i.position||[80,80],properties:{...defaults,...i.values,name:i.name||i.values?.name||kind||'新设计',parentId:scope}});
 }else{if(!m||!storyTypes.includes(m.module_type)||m.properties.parentId!==scope)throw Error('设计元素不在当前范围');if(i.type==='REMOVE_DESIGN_ELEMENT'){const edges=next.filter(n=>n.module_type==='FLOW_EDGE'&&[n.properties.sourceId,n.properties.targetId].includes(m.instance_id));if(edges.length&&!i.disconnectEdges)throw Error('节点仍有连接，请明确断开连接后删除');return next.filter(n=>n!==m&&!edges.includes(n));}if(i.position)m.position=i.position;if(i.values){if('parentId'in i.values)throw Error('不能通过属性修改设计归属');Object.assign(m.properties,i.values);}}
 return next;
}
export const initialVariables=ms=>Object.fromEntries(ms.filter(m=>m.module_type==='DESIGN_VARIABLE').map(m=>[m.instance_id,m.properties.initialValue]));
export function uiPosition(m,ms){const parent=find(ms,m.properties.parentElementId);if(!parent)return [...m.position];const p=uiPosition(parent,ms);return [p[0]+m.position[0],p[1]+m.position[1]];}
export function flowStep(ms,flowId,nodeId,values,choice='next'){
 const nodes=byScope(ms,flowId).filter(m=>m.module_type==='FLOW_NODE'),node=nodeId?nodes.find(n=>n.instance_id===nodeId):nodes.find(n=>n.properties.kind==='START');if(!node)throw Error('流程缺少开始节点或连接目标');
 const p=node.properties,after={...values};for(const a of p.assignments||[])after[a.variableId]=a.value;
 if(p.kind==='END')return {node,values:after,choices:[],ended:true};
 if(p.kind==='CONDITION'&&!p.condition)return {node,values:after,choices:[],incomplete:'此条件尚未配置；请继续编辑变量和比较方式。'};
 const outcome=p.kind==='CONDITION'?(evaluateCondition(p.condition,after)?'true':'false'):choice;
 const edge=byScope(ms,flowId).find(m=>m.module_type==='FLOW_EDGE'&&m.properties.sourceId===node.instance_id&&m.properties.outcome===outcome&&evaluateCondition(m.properties.condition,after));
 return {node,values:after,nextId:edge?.properties.targetId,choices:p.choices.filter(c=>evaluateCondition(c.condition,after)),outcome};
}
export function timelineAt(ms,scope,time){return byScope(ms,scope).filter(m=>m.module_type==='TIMELINE_CLIP'&&time>=m.properties.start&&time<m.properties.start+m.properties.duration).sort((a,b)=>a.properties.track-b.properties.track).map(m=>{const p=m.properties,progress=(time-p.start)/p.duration;return{...m,progress,alpha:p.opacity*(p.transition==='FADE_IN'?progress:p.transition==='FADE_OUT'?1-progress:1),previewSupported:p.transition!=='GODOT_EFFECT'&&p.kind!=='EVENT'};});}
export function uiAt(ms,scope,values=initialVariables(ms)){return byScope(ms,scope).filter(m=>m.module_type==='UI_ELEMENT').map(m=>{const p={...m.properties,...(m.properties.stateVariableId&&values[m.properties.stateVariableId]?m.properties.stateStyle||{}:{})};return{...m,properties:p,boundValue:p.bindingId?values[p.bindingId]:undefined};}).filter(m=>m.properties.visible).sort((a,b)=>a.properties.zIndex-b.properties.zIndex);}
