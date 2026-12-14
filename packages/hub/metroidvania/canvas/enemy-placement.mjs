// Visual placement assistance over the same Runtime collision solids used by Validator.
// Only the nearby top face is magnetized. No horizontal relocation or safe-position search.
import {placement} from './model.mjs';
export function enemySurfacePoint(room,point,{rawPoint=point,viewport={k:1}}={}){
 const tolerance=Math.min(16,12/viewport.k),surfaces=room.solids.filter(s=>point[0]>=s.position[0]&&point[0]<=s.position[0]+s.size[0]&&Math.abs(rawPoint[1]-s.position[1])<=tolerance).sort((a,b)=>Math.abs(rawPoint[1]-a.position[1])-Math.abs(rawPoint[1]-b.position[1]));
 return surfaces.length?[point[0],surfaces[0].position[1]]:[...point];
}
export function enemyPlacementReason(room,module){const [x,y]=module.position,patrol=module.properties.patrol;
 if(![x,y,...patrol].every(Number.isFinite)||patrol.length!==2||patrol[0]>x||patrol[1]<x||patrol[1]-patrol[0]<20)return '巡逻范围必须包含落脚点，并有至少 20px 的可巡逻距离';
 const [w,h]=[28,64],body={x:x-w/2,y:y-64.1,w,h},[origin,size]=room.bounds;
 if(body.x<origin[0]||body.y<origin[1]||body.x+w>origin[0]+size[0]||body.y+h>origin[1]+size[1])return '敌人身体超出房间边界';
 const collisions=room.solids.filter(s=>body.x<s.position[0]+s.size[0]&&body.x+w>s.position[0]&&body.y<s.position[1]+s.size[1]&&body.y+h>s.position[1]);
 if(collisions.length)return '敌人身体与地面或墙体碰撞区域重叠';
 const support=room.solids.filter(s=>Math.abs(s.position[1]-y)<.2&&s.position[0]<=x-w/2&&s.position[0]+s.size[0]>=x+w/2);
 if(!support.length)return '脚底没有可站立碰撞面；请靠近地面或平台上表面';
 if(!support.some(s=>s.position[0]<=module.properties.patrol[0]-16&&s.position[0]+s.size[0]>=module.properties.patrol[1]+16))return '巡逻范围需要完整支撑，左右各留 16px 安全余量';
 if(Object.values(room.entrances).some(e=>Math.abs(e.position[0]-x)<90))return '距离出生或返回入口太近，请避开入口保护区域';
 return null;
}
export function enemyPlacementPreview(room,module){const reason=enemyPlacementReason(room,module);return {valid:!reason,...(reason?{reason}:{})};}
export function rewardVisualReason(room,module){
 if(module.module_type!=='ONE_TIME_REWARD'||!module.properties.presentation)return null;
 const p=placement(module),a=module.properties.presentation.asset,b=a.bbox||[0,0,...a.size],box={x:p.x+b[0]*p.width/a.size[0],y:p.y+b[1]*p.height/a.size[1],w:(b[2]-b[0])*p.width/a.size[0],h:(b[3]-b[1])*p.height/a.size[1]},[origin,size]=room.bounds;
 if(box.x<origin[0]||box.y<origin[1]||box.x+box.w>origin[0]+size[0]||box.y+box.h>origin[1]+size[1])return '物品轮廓超出房间边界';
 if(room.solids.some(s=>box.x<s.position[0]+s.size[0]&&box.x+box.w>s.position[0]&&box.y<s.position[1]+s.size[1]&&box.y+box.h>s.position[1]))return '物品轮廓穿入地面或墙体；底部接触地面可以放置';
 return null;
}
// Fast Room geometry feedback only. The existing final Drop Validator remains authoritative.
export function modulePlacementPreview(room,module){
 if(module.module_type==='ENEMY')return enemyPlacementPreview(room,module);
 const [x,y]=module.position,[origin,size]=room.bounds,inside=b=>b.x>=origin[0]&&b.y>=origin[1]&&b.x+b.w<=origin[0]+size[0]&&b.y+b.h<=origin[1]+size[1],reject=reason=>({valid:false,reason});
 if(module.module_type==='PLATFORM'){const [w,h]=module.properties.size;
  if(![x,y,w,h].every(Number.isFinite)||w<8||h<8||w>4096||h>4096||!inside({x,y,w,h}))return reject('超出房间范围或平台尺寸无效');
  const feet=[...Object.values(room.entrances).map(e=>e.position),...room.enemies.map(e=>e.position),...room.objects.filter(o=>o.kind!=='ending').map(o=>[o.position[0],o.position[1]+38])];
  if(feet.some(([px,py])=>x<px+14&&x+w>px-14&&y<py-.1&&y+h>py-64.1))return reject('平台与已有入口、敌人或拾取物的站立区域重叠');
  return {valid:true};}
 if(!['ONE_TIME_REWARD','ABILITY_PICKUP','CHECKPOINT'].includes(module.module_type))return null;
 if(module.module_type==='CHECKPOINT'&&room.enemies.some(e=>Math.abs(e.position[0]-x)<90))return reject('检查点会创建安全入口；需要与现有敌人保持至少90px水平距离');
 const visualReason=rewardVisualReason(room,module);if(visualReason)return reject(visualReason);
 if(![x,y].every(Number.isFinite)||!inside({x:x-16,y:y-24,w:32,h:48}))return reject('超出房间范围');
 if(module.module_type==='ABILITY_PICKUP')return room.solids.some(s=>x-16<s.position[0]+s.size[0]&&x+16>s.position[0]&&y-24<s.position[1]+s.size[1]&&y+24>s.position[1])?reject('拾取范围与地面或墙体重叠'):{valid:true};
 const feet=y+38,body={x:x-14,y:feet-64.1,w:28,h:64};
 if(!inside(body))return reject('落脚范围超出房间边界');
 if(room.solids.some(s=>body.x<s.position[0]+s.size[0]&&body.x+body.w>s.position[0]&&body.y<s.position[1]+s.size[1]&&body.y+body.h>s.position[1]))return reject('当前位置与地面或墙体碰撞区域重叠');
 if(!room.solids.some(s=>Math.abs(s.position[1]-feet)<.2&&s.position[0]<=x-14&&s.position[0]+s.size[0]>=x+14))return reject('物体底部没有可站立承载面，请靠近地面或平台上表面');
 return {valid:true};
}
