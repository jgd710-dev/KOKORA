// Family projection only: Adapter entities remain the creator source of truth.
export {names} from './creator-description.mjs';
export const layers={bounds:false,camera:false,objects:true,far:true,foreground:'DIMMED',entrances:true};
export function visualKey(m){return m.properties.presentation?.asset.assetId||({PLATFORM:m.properties.size?.[1]>64?'stone':'platform',ENEMY:'enemy',CHECKPOINT:'checkpoint',ABILITY_PICKUP:m.properties.value==='SLIDE'?'slide':'double_jump',ABILITY_GATE:'gate',ONE_TIME_REWARD:'reward',ENTRANCE:m.properties.endpoint_kind==='LANDING'?'player':'entrance',COMPLETION_TARGET:'entrance',DECORATION:'stone'})[m.module_type];}
export function placement(m,visuals=null){
 const custom=m.properties.presentation?.asset;
 if(custom&&m.module_type!=='PLATFORM'){const size=m.module_type==='DECORATION'?m.properties.size.map((v,i)=>v*m.properties.scale[i]):custom.displaySize||custom.size,pivot=custom.pivot.map((v,i)=>v*size[i]/custom.size[i]),offset=pivot.map((v,i)=>-v+(['CHECKPOINT','ABILITY_PICKUP','ONE_TIME_REWARD','ENTRANCE'].includes(m.module_type)&&['BOTTOM_CENTER','FEET_CENTER'].includes(custom.anchor)&&i===1?38:0));return {x:m.position[0]+offset[0],y:m.position[1]+offset[1],width:size[0],height:size[1],offset};}
 if(visuals?.module_visuals&&m.module_type!=='PLATFORM'){
  const art=visuals.assets[visualKey(m)],spec=visuals.module_visuals[m.module_type];
  if(art&&m.position){const point=m.properties.endpoint_kind==='LANDING'||spec?.anchor==='FEET_CENTER'?[0,0]:spec?.runtime_offset||[0,38],offset=[point[0]-art.pivot[0],point[1]-art.pivot[1]];return {x:m.position[0]+offset[0],y:m.position[1]+offset[1],width:art.size[0],height:art.size[1],offset};}
 }
 const size=m.module_type==='PLATFORM'?m.properties.size:({ENEMY:[64,64],CHECKPOINT:[60,84],ABILITY_PICKUP:[40,48],ABILITY_GATE:[68,96],ONE_TIME_REWARD:[56,48],ENTRANCE:m.properties.endpoint_kind==='LANDING'?[64,64]:[68,96],COMPLETION_TARGET:[68,96]})[m.module_type];
 if(!size||!m.position)return null;
 const offset=m.module_type==='PLATFORM'?[0,0]:m.module_type==='ENEMY'||m.properties.endpoint_kind==='LANDING'?[-size[0]/2,-size[1]]:[-size[0]/2,-size[1]+38];
 return {x:m.position[0]+offset[0],y:m.position[1]+offset[1],width:size[0],height:size[1],offset};
}
export function worldPosition(m,p,visuals=null){const b=placement(m,visuals);return [Math.round((p.x-b.offset[0])*100)/100,Math.round((p.y-b.offset[1])*100)/100];}
export function navigator(c){return Object.values(c.rooms).map(r=>({id:r.id,label:r.name,connections:Object.entries(c.connections).filter(([,l])=>l.source.room_id===r.id).map(([id,l])=>({id,...l,targetLabel:c.rooms[l.target.room_id].name,safeLanding:c.rooms[l.target.room_id].entrances[l.target.entrance_id]}))}));}
export const roomObjects=(d,r)=>d.modules.filter(m=>m.room_id===r&&placement(m));
// A stale native snapshot after source projection is not a user's drag.
export const currentProjection=(module,node)=>JSON.stringify(node.metadata.module)===JSON.stringify(module);
