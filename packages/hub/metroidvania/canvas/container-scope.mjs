// Toolkit data over the existing Creator definition, not a second scene store.
import {scopePath as corePath,parentReference} from '../../creator/containers.mjs';
export {parentReference};
export const containerTypes=[
 {id:'ROOM',name:'可玩地图',isPlayable:true,mapMode:'PLAYABLE_MAP',allowsChildren:true},
 {id:'INDEX_MAP',name:'图片索引地图',isPlayable:false,mapMode:'INDEX_MAP',allowsChildren:true}
];
export const portalBindingFields=['connectionId','sourceContainerId','sourceEndpointId','targetContainerId','targetEndpointId'];
export function containerRecords(c){return c.creator.containers||Object.fromEntries(Object.values(c.rooms).map(r=>[r.id,{id:r.id,displayName:r.name,parentId:'WORLD',type:'ROOM',isPlayable:true,mapMode:'PLAYABLE_MAP',allowsChildren:true}]));}
export function containerRecord(c,id){return id==='WORLD'?{id,displayName:'世界',parentId:null,type:'WORLD',isPlayable:false,allowsChildren:true,mapMode:'INDEX_MAP'}:containerRecords(c)[id];}
export const childContainers=(c,id)=>Object.values(containerRecords(c)).filter(r=>r.parentId===id);
export function scopePath(c,id){const path=corePath(containerRecords(c),id);return path.map(r=>r.id==='WORLD'?containerRecord(c,'WORLD'):r);}
export function initializeContainers(c){c.creator.containers??=structuredClone(containerRecords(c));return c.creator.containers;}
export function validateContainers(c){
 if(!c.creator.containers)return;
 const records=containerRecords(c),id=v=>typeof v==='string'&&/^[a-zA-Z0-9_:.-]{1,100}$/.test(v),keys=['id','displayName','parentId','type','isPlayable','mapMode','allowsChildren'];
 for(const [key,r]of Object.entries(records)){
  const t=containerTypes.find(t=>t.id===r.type),parent=containerRecord(c,r.parentId);
  if(!id(key)||key==='WORLD'||r.id!==key||Object.keys(r).some(k=>!keys.includes(k))||typeof r.displayName!=='string'||!r.displayName.trim()||r.displayName.length>80||!t||t.isPlayable!==r.isPlayable||t.mapMode!==r.mapMode||typeof r.allowsChildren!=='boolean'||!parent?.allowsChildren||r.parentId===key)throw Object.assign(Error('CONTAINER_PARENT_INVALID'),{code:'CONTAINER_PARENT_INVALID'});
  scopePath(c,key);
  if(r.isPlayable?!c.rooms[key]||c.rooms[key].name!==r.displayName:!!c.rooms[key])throw Object.assign(Error('CONTAINER_MODE_INVALID'),{code:'CONTAINER_MODE_INVALID'});
 }
 if(Object.keys(c.rooms).some(id=>!records[id])||Object.keys(records).some(id=>!c.creator.world_layout?.[id]))throw Object.assign(Error('CONTAINER_IDENTITY_INVALID'),{code:'CONTAINER_IDENTITY_INVALID'});
}
export function scopeBounds(c,id){const r=c.rooms[id];if(r)return {x:r.bounds[0][0],y:r.bounds[0][1],width:r.bounds[1][0],height:r.bounds[1][1]};const a=c.creator.semantic?.rooms[id]?.background;if(a)return {x:0,y:0,width:a.size[0],height:a.size[1]};const ps=childContainers(c,id).map(r=>c.creator.world_layout[r.id]);return ps.length?{x:Math.min(0,...ps.map(p=>p[0]-40)),y:Math.min(0,...ps.map(p=>p[1]-40)),width:Math.max(1280,...ps.map(p=>p[0]+260)),height:Math.max(720,...ps.map(p=>p[1]+180))}:{x:0,y:0,width:1280,height:720};}
