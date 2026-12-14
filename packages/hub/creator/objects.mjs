// Core object data in the existing Draft modules. No gameplay or second storage.
export const objectTypes=['OBJECT_DEFINITION','GENERIC_ANCHOR','DESIGN_PORTAL'];
export const vector=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
export const stableId=v=>typeof v==='string'&&/^[a-zA-Z0-9_:.-]{1,100}$/.test(v);
const id=prefix=>prefix+crypto.randomUUID().replaceAll('-','');
const fields=['name','rotation','visible','locked','animationAssetId','vfxAssetId','audioAssetId','assetId'];
export const definitions=ms=>ms.filter(m=>m.module_type==='OBJECT_DEFINITION');
export const anchors=ms=>ms.filter(m=>m.module_type==='GENERIC_ANCHOR');
export const portals=ms=>ms.filter(m=>m.module_type==='DESIGN_PORTAL');
const schemaTypes=['number','text','boolean','enum','color','vector','asset','object','container'];
export function validateProperty(schema,value,modules){
 const t=schema.type;if(!schemaTypes.includes(t)||!stableId(schema.key)||!schema.label?.trim())throw Error('PROPERTY_SCHEMA_INVALID');
 if(value===undefined||value===null||value===''){if(schema.required)throw Error('PROPERTY_REQUIRED');return;}
 if(t==='number'&&(!Number.isFinite(value)||schema.min!==undefined&&value<schema.min||schema.max!==undefined&&value>schema.max)||t==='text'&&(typeof value!=='string'||value.length>1000)||t==='boolean'&&typeof value!=='boolean'||t==='enum'&&!schema.options?.some(o=>o.value===value)||t==='color'&&!/^#[a-f0-9]{6}(?:[a-f0-9]{2})?$/i.test(value)||t==='vector'&&!vector(value))throw Error('PROPERTY_VALUE_INVALID');
 if(t==='asset'&&!stableId(value)||['object','container'].includes(t)&&!modules.some(m=>m.instance_id===value&&m.module_type===(t==='object'?'GENERIC_OBJECT':'CONTAINER')))throw Error('PROPERTY_REFERENCE_INVALID');
}
export function validateObjectData(ms){
 const find=i=>ms.find(m=>m.instance_id===i),container=i=>i==='WORLD'||find(i)?.module_type==='CONTAINER';
 for(const m of ms){const p=m.properties;
  if(m.module_type==='GENERIC_OBJECT'){
   if(p.rotation!==undefined&&!Number.isFinite(p.rotation)||p.visible!==undefined&&typeof p.visible!=='boolean'||p.locked!==undefined&&typeof p.locked!=='boolean'||p.definitionId&&find(p.definitionId)?.module_type!=='OBJECT_DEFINITION')throw Error('OBJECT_DATA_INVALID');
   const schema=p.propertySchema||[],keys=new Set();for(const f of schema){if(keys.has(f.key))throw Error('PROPERTY_SCHEMA_DUPLICATE');keys.add(f.key);validateProperty(f,p.data?.[f.key],ms);}for(const key of Object.keys(p.data||{}))if(!keys.has(key))throw Error('PROPERTY_NOT_DECLARED');
   for(const key of['animationAssetId','vfxAssetId','audioAssetId'])if(p[key]&&!stableId(p[key]))throw Error('OBJECT_ASSET_REFERENCE_INVALID');
  }else if(m.module_type==='OBJECT_DEFINITION'){
   const d=p.defaults;if(!p.name?.trim()||(!d||d.assetId!==undefined&&!stableId(d.assetId))||!Array.isArray(p.schema)||!container(p.parentId)||!d.name?.trim()||!vector(d.size)||d.size.some(n=>n<=0)||!vector(d.pivot)||!vector(d.scale)||d.scale.some(n=>n<=0)||typeof d.flip!=='boolean'||d.rotation!==undefined&&!Number.isFinite(d.rotation)||d.visible!==undefined&&typeof d.visible!=='boolean'||d.locked!==undefined&&typeof d.locked!=='boolean')throw Error('DEFINITION_INVALID');for(const f of p.schema)validateProperty(f,p.defaults.data?.[f.key],ms);
  }else if(m.module_type==='GENERIC_ANCHOR'){
   const owner=p.ownerObjectId?find(p.ownerObjectId):null;if(!p.name?.trim()||!container(p.parentId)||!vector(m.position)||p.ownerObjectId&&(!owner||owner.module_type!=='GENERIC_OBJECT'||owner.properties.parentId!==p.parentId))throw Error('ANCHOR_REFERENCE_INVALID: ownerObjectId must reference a GENERIC_OBJECT in the same scope. For a scene anchor, omit ownerObjectId and edit in the target Container scope using scene-local coordinates.');
  }else if(m.module_type==='DESIGN_PORTAL'){
   const from=find(p.sourceAnchorId),to=find(p.targetAnchorId),back=p.returnTarget;
   if(from?.module_type!=='GENERIC_ANCHOR'||to?.module_type!=='GENERIC_ANCHOR'||to.properties.parentId!==p.targetContainerId||!container(p.targetContainerId)||p.state!=='DESIGN_ONLY'||p.parentId!==from.properties.parentId||back&&(!container(back.containerId)||find(back.anchorId)?.module_type!=='GENERIC_ANCHOR'||find(back.anchorId).properties.parentId!==back.containerId))throw Error('PORTAL_REFERENCE_INVALID');
  }
 }return ms;
}
export function anchorPosition(m,ms){const owner=ms.find(o=>o.instance_id===m.properties.ownerObjectId);if(!owner)return [...m.position];const p=owner.properties,r=(p.rotation||0)*Math.PI/180,x=(m.position[0]-p.pivot[0])*p.scale[0]*(p.flip?-1:1),y=(m.position[1]-p.pivot[1])*p.scale[1];return[owner.position[0]+x*Math.cos(r)-y*Math.sin(r),owner.position[1]+x*Math.sin(r)+y*Math.cos(r)];}
export function anchorLocal(point,owner){if(!owner)return point;const p=owner.properties,r=-(p.rotation||0)*Math.PI/180,x=point[0]-owner.position[0],y=point[1]-owner.position[1];return[(x*Math.cos(r)-y*Math.sin(r))/p.scale[0]*(p.flip?-1:1)+p.pivot[0],(x*Math.sin(r)+y*Math.cos(r))/p.scale[1]+p.pivot[1]];}
const defaults=p=>Object.fromEntries(Object.entries(p).filter(([k])=>!['parentId','definitionId'].includes(k)));
function update(m,v){const p=m.properties;for(const key of Object.keys(v))if(![...fields,'x','y','width','height','scaleX','scaleY','flip','data'].includes(key))throw Error('CREATOR_PROPERTY_INVALID');p.name=v.name?.trim()??p.name;m.position=[v.x??m.position[0],v.y??m.position[1]];p.size=[v.width??p.size[0],v.height??p.size[1]];p.scale=[v.scaleX??p.scale[0],v.scaleY??p.scale[1]];p.flip=v.flip??p.flip;for(const key of fields.filter(k=>k!=='name'))if(v[key]!==undefined)p[key]=v[key];if(v.data)p.data={...p.data,...v.data};}
export function editObject(ms,i,scope){const next=structuredClone(ms),m=next.find(m=>m.instance_id===i.objectId),p=m?.properties;
 if(i.type==='CREATE_DEFINITION'){
  if(next.some(m=>m.instance_id===i.objectId))throw Error('DEFINITION_ID_EXISTS');
  const a=i.asset;next.push({instance_id:i.objectId||id('definition:'),module_type:'OBJECT_DEFINITION',position:null,properties:{name:i.name,parentId:scope,schema:i.schema||[],defaults:{name:i.name,...(a?{assetId:a.assetId}:{}),size:a?.size||[128,96],pivot:a?.pivot||[64,96],scale:[1,1],flip:false,data:i.data||{},propertySchema:i.schema||[]}}});
 }else if(i.type==='ADD_OBJECT'){
  if(!i.asset)throw Error('ASSET_NOT_REGISTERED');const a=i.asset,d=i.definitionId?definitions(next).find(d=>d.instance_id===i.definitionId):definitions(next).find(d=>d.properties.libraryAssetId===a.assetId);if(i.definitionId&&!d)throw Error('DEFINITION_MISSING');next.push({instance_id:i.objectId||id('object:'),module_type:'GENERIC_OBJECT',position:i.position,properties:{name:a.displayName,size:a.size,pivot:a.pivot||[0,0],scale:[1,1],flip:false,rotation:0,visible:true,locked:false,...structuredClone(d?.properties.defaults||{}),parentId:scope,assetId:d?.properties.defaults.assetId||a.assetId,...(d?{definitionId:d.instance_id}:{}),...(i.name?{name:i.name}:{}),...(i.propertySchema?{propertySchema:i.propertySchema,data:i.data||{}}:{})}});
 }else if(i.type==='UPDATE_OBJECT'&&m?.module_type==='OBJECT_DEFINITION'){const proxy={position:[0,0],properties:p.defaults};update(proxy,i.values);p.name=p.defaults.name;
 }else if(i.type==='UPDATE_OBJECT'&&m?.module_type==='GENERIC_OBJECT'){
  const mode=i.editScope||'CURRENT';if(!['CURRENT','SIMILAR','FUTURE'].includes(mode))throw Error('EDIT_SCOPE_INVALID');const candidate=structuredClone(m);update(candidate,i.values);
  if(mode==='FUTURE'){let d=definitions(next).find(d=>d.instance_id===p.definitionId);if(!d){d={instance_id:id('definition:'),module_type:'OBJECT_DEFINITION',position:null,properties:{name:p.name,parentId:scope,schema:p.propertySchema||[],defaults:defaults(p),libraryAssetId:p.assetId}};next.push(d);p.definitionId=d.instance_id;}d.properties.defaults=defaults(candidate.properties);d.properties.name=candidate.properties.name;d.properties.schema=candidate.properties.propertySchema||[];d.properties.libraryAssetId=p.assetId;
  }else if(mode==='SIMILAR'){if(!p.definitionId)throw Error('请先设为后续对象默认值，再创建同类对象');for(const o of next.filter(o=>o.module_type==='GENERIC_OBJECT'&&o.properties.definitionId===p.definitionId&&o.properties.parentId===scope))update(o,i.values);
  }else update(m,i.values);
 }else if(i.type==='DEFINE_PROPERTIES'){
  if(m?.module_type!=='GENERIC_OBJECT'||!Array.isArray(i.schema))throw Error('OBJECT_MISSING');p.propertySchema=i.schema;p.data={...i.values};
 }else if(i.type==='CREATE_ANCHOR'){
  const owner=i.ownerObjectId?next.find(m=>m.instance_id===i.ownerObjectId):null;next.push({instance_id:i.objectId||id('anchor:'),module_type:'GENERIC_ANCHOR',position:i.position,properties:{name:i.name?.trim()||'入口锚点',parentId:scope,...(owner?{ownerObjectId:owner.instance_id}:i.ownerObjectId?{ownerObjectId:i.ownerObjectId}:{})}});
 }else if(i.type==='UPDATE_ANCHOR'){
  if(m?.module_type!=='GENERIC_ANCHOR')throw Error('ANCHOR_MISSING');if(i.name!==undefined)p.name=i.name.trim();if(i.position)m.position=i.position;
 }else if(i.type==='CONNECT_PORTAL'){
  const from=anchors(next).find(a=>a.instance_id===i.sourceAnchorId);if(!from)throw Error('ANCHOR_MISSING');const existing=i.objectId?portals(next).find(r=>r.instance_id===i.objectId):portals(next).find(r=>r.properties.sourceAnchorId===i.sourceAnchorId&&r.properties.targetAnchorId===i.targetAnchorId);if(existing&&existing.properties.sourceAnchorId!==i.sourceAnchorId)throw Error('PORTAL_SOURCE_IDENTITY_MISMATCH');const properties={name:i.name||'设计入口',parentId:from.properties.parentId,sourceAnchorId:i.sourceAnchorId,targetContainerId:i.targetContainerId,targetAnchorId:i.targetAnchorId,state:'DESIGN_ONLY',...(i.returnTarget?{returnTarget:i.returnTarget}:{})};if(existing)existing.properties=properties;else next.push({instance_id:i.objectId||id('portal:'),module_type:'DESIGN_PORTAL',position:null,properties});
 }else if(i.type==='DISCONNECT_PORTAL'){return next.filter(m=>m.instance_id!==i.objectId||m.module_type!=='DESIGN_PORTAL');
 }else if(i.type==='REMOVE_OBJECT'&&['GENERIC_OBJECT','GENERIC_ANCHOR'].includes(m?.module_type)){
  if(anchors(next).some(a=>a.properties.ownerObjectId===m.instance_id)||portals(next).some(r=>[r.properties.sourceAnchorId,r.properties.targetAnchorId,r.properties.returnTarget?.anchorId].includes(m.instance_id)))throw Error('请先处理引用此对象的锚点或设计入口');return next.filter(o=>o!==m);
 }else return null;return next;
}
export function objectInspector(description,m,assets,ms){
 const desc=structuredClone(description);if(m.module_type!=='GENERIC_OBJECT')return desc;
 const t=desc.objects.find(t=>t.id==='GENERIC_OBJECT');t.editScopes=[{value:'CURRENT',label:'仅当前对象'},{value:'SIMILAR',label:'应用到当前区域同类实例'},{value:'FUTURE',label:'设为后续对象默认值'}];
 t.fields.push({key:'rotation',label:'旋转角度',type:'number',default:0,path:['properties','rotation']},{key:'visible',label:'显示',type:'boolean',default:true,path:['properties','visible']},{key:'locked',label:'锁定',type:'boolean',default:false,path:['properties','locked']});
 for(const[key,label,usage]of[['assetId','外观','VISUAL'],['animationAssetId','动画','ANIMATION'],['vfxAssetId','视觉特效','VFX'],['audioAssetId','音频','AUDIO']])t.fields.push({key,label,type:'option',options:[...(key==='assetId'?[]:[{value:'',label:'未绑定'}]),...assets.filter(a=>usage==='AUDIO'?!!a.format:usage==='ANIMATION'?a.animationStates?.length:usage==='VFX'?a.semanticCategory==='VFX'&&!a.format:!a.format).map(a=>({value:a.assetId,label:a.displayName}))],path:['properties',key],group:'媒体引用'});
 for(const f of m.properties.propertySchema||[]){const field={...f,key:'data:'+f.key,type:f.type==='enum'?'option':f.type,path:['properties','data',f.key],group:'对象属性'};if(['asset','object','container'].includes(f.type)){field.type='option';field.options=[{value:'',label:'未绑定'},...(f.type==='asset'?assets.filter(a=>!f.mediaKind||(a.format?'AUDIO':a.animationStates?.length?'ANIMATION':'IMAGE')===f.mediaKind).map(a=>({value:a.assetId,label:a.displayName})):ms.filter(o=>o.module_type===(f.type==='object'?'GENERIC_OBJECT':'CONTAINER')).map(o=>({value:o.instance_id,label:o.properties.name})))];}t.fields.push(field);}
 return desc;
}
