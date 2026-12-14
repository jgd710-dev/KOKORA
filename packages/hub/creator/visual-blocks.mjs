// Presets compose existing Object/Definition/UI operations. They own no storage or runtime.
export const roleOptions=[['PLAYER','主角'],['COMPANION','伙伴'],['NPC','NPC'],['ENEMY','敌人']];
export const actionLabel=name=>({idle:'待机',walk:'行走',run:'奔跑',jump:'跳跃',fall:'下落',attack:'攻击',slide_pose:'滑行',hurt:'受击',death:'死亡'})[name.toLowerCase()]||name;
export function characterFields(asset){return [{key:'characterRole',label:'角色用途',type:'enum',options:roleOptions.map(([value,label])=>({value,label}))},...(asset.animationStates?.length?[{key:'animationClip',label:'当前动作',type:'enum',options:asset.animationStates.map(c=>({value:c.name,label:actionLabel(c.name)}))}]:[]),{key:'weaponVisual',label:'武器外观',type:'asset',mediaKind:'IMAGE'},{key:'actionPoint',label:'动作表现位置',type:'vector'}];}
export function characterDesign(m,asset,values={}){const fields=characterFields(asset),keys=new Set(fields.map(f=>f.key));return {type:'DEFINE_PROPERTIES',objectId:m.instance_id,schema:[...(m.properties.propertySchema||[]).filter(f=>!keys.has(f.key)),...fields],values:{...m.properties.data,characterRole:'NPC',...(asset.animationStates?.length?{animationClip:asset.animationStates[0].name}:{}),...values}};}
export const isCharacter=(m,pool)=>!!m&&(!!m.properties.data?.characterRole||pool.find(a=>a.assetId===m.properties.animationAssetId||a.assetId===m.properties.assetId)?.semanticCategory==='CHARACTER');
export const destinationMaps=(modules,source)=>modules.filter(m=>m.module_type==='CONTAINER'&&m.instance_id!==source&&['PLAYABLE_MAP','INDEX_MAP'].includes(m.properties.mapMode));
export function simulatedBarValues(properties,percentage){const value=percentage/100,standard=/^(HP|MP)\s+\d+\s*\/\s*(\d+)$/.exec(properties.text||'');return {value,...(standard?{text:standard[1]+' '+Math.round(value*Number(standard[2]))+' / '+standard[2]}:{})};}
// Keep cards outside playable scene content in presentation only. Stored map layout is unchanged.
export function childPresentation(m,parent){if(parent?.properties.mapMode!=='PLAYABLE_MAP')return [...m.position];const b=parent.properties.bounds;return [m.position[0]+b[0][0]+b[1][0]+100,m.position[1]];}
const element=(kind,name,position,size,values={})=>({type:'ADD_UI_ELEMENT',name,position,values:{kind,size,...values}});
export const hudBlocks=[['HEALTH','生命条'],['MANA','魔法条'],['PORTRAIT','角色头像'],['SKILLS','技能栏'],['BAG_BUTTON','背包按钮'],['DIALOGUE','对话框'],['MENU','菜单'],['INVENTORY','背包'],['STATUS','状态栏']];
export function hudRecipe(kind,{assetId='',slots=12,position=[80,80]}={}){
 const rootId='design:'+crypto.randomUUID().replaceAll('-',''),[x,y]=position;
 const root=(name,size)=>({...element('CONTAINER',name,[x,y],size,{background:'#222a36',color:'#eef1f6',text:''}),objectId:rootId});
 const child=(k,n,p,s,v={})=>element(k,n,p,s,{parentElementId:rootId,...v});
 if(kind==='RPG_HUD')return [root('RPG HUD',[420,120]),child(assetId?'IMAGE':'CONTAINER','角色头像',[12,12],[88,96],{...(assetId?{assetId}:{}),text:assetId?'':'角色',background:'#394554',align:'center'}),child('BAR','生命条',[112,20],[290,28],{text:'HP 75 / 100',value:.75,color:'#50816d',background:'#283340'}),child('BAR','魔法条',[112,62],[290,28],{text:'MP 60 / 100',value:.6,color:'#537caa',background:'#283340'}),element('CONTAINER','背包按钮',[1120,628],[120,60],{text:'背包',align:'center',background:'#394554'})];
 if(kind==='HEALTH'||kind==='MANA')return [element('BAR',kind==='HEALTH'?'生命条':'魔法条',[x,y],[280,32],{text:kind==='HEALTH'?'HP 75 / 100':'MP 60 / 100',background:'#283340',color:kind==='HEALTH'?'#50816d':'#537caa',value:kind==='HEALTH'?.75:.6})];
 if(kind==='PORTRAIT')return [element(assetId?'IMAGE':'CONTAINER','角色头像',[x,y],[80,80],{...(assetId?{assetId}:{}),text:assetId?'':'头像',background:'#465267',align:'center'})];
 if(kind==='BAG_BUTTON')return [element('CONTAINER','背包按钮',[x,y],[96,42],{text:'背包',align:'center',background:'#465267'})];
 if(kind==='DIALOGUE')return [root('对话框',[760,160]),child('TEXT','说话者',[24,16],[180,32],{text:'角色名称',color:'#e5cf93'}),child('TEXT','对话文字',[24,56],[712,76],{text:'在这里写下你的对话。',background:'#222a36'})];
 if(kind==='MENU')return [root('菜单',[260,240]),...['继续游戏','背包','设置','返回'].map((t,i)=>child('CONTAINER',t,[20,20+i*52],[220,42],{text:t,align:'center',background:'#3b4657'}))];
 if(kind==='STATUS')return [root('状态栏',[360,120]),child('BAR','生命条',[92,20],[248,28],{text:'HP 75 / 100',value:.75,color:'#50816d',background:'#283340'}),child('BAR','魔法条',[92,62],[248,28],{text:'MP 60 / 100',value:.6,color:'#537caa',background:'#283340'}),child(assetId?'IMAGE':'CONTAINER','角色头像',[12,20],[64,76],{...(assetId?{assetId}:{}),text:'头像',align:'center'})];
 const count=kind==='SKILLS'?5:Math.max(1,Math.min(48,Math.round(slots))),columns=kind==='SKILLS'?5:Math.min(6,count),rows=Math.ceil(count/columns),ops=[root(kind==='SKILLS'?'技能栏':'背包',[columns*60+24,rows*60+64]),child('TEXT','标题',[12,8],[columns*60,30],{text:kind==='SKILLS'?'技能':'背包',background:'#222a36'})];
 for(let i=0;i<count;i++)ops.push(child('CONTAINER','格子 '+(i+1),[12+i%columns*60,48+Math.floor(i/columns)*60],[52,52],{text:kind==='SKILLS'?String(i+1):'',align:'center',background:'#3b4657'}));return ops;
}
export function visualGroup(a){return ({CHARACTER:'角色',TERRAIN:'场景',SCENE:'场景',OBJECT:'物件',UI:'游戏界面',VFX:'特效与音频',AUDIO:'特效与音频'})[a.semanticCategory]||'其他素材';}
export function uiImageSize(asset,bounds){const fit=Math.min(bounds[1][0]/asset.size[0],bounds[1][1]/asset.size[1]);return asset.size.map(n=>n*fit);}
export function visualOrderChange(m,delta){return {type:'DEFINE_PROPERTIES',objectId:m.instance_id,schema:[...(m.properties.propertySchema||[]).filter(f=>f.key!=='visualOrder'),{key:'visualOrder',label:'显示前后',type:'number',min:-10,max:9}],values:{...m.properties.data,visualOrder:Math.max(-10,Math.min(9,(m.properties.data?.visualOrder||0)+delta))}};}
