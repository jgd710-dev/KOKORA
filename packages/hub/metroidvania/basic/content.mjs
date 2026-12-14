import {validate,profile} from '../adapter/contract.mjs';
export const packageId='kokora.metroidvania.classic.basic';
export const packageVersion='0.1.0-candidate.1';
export const packageKey=packageId+'@'+packageVersion;
// Chapter content only. Geometry and abilities use the accepted Runtime/Adapter contract.
export function chapter(projectId='mv-basic-template'){
 const c={version:packageVersion,toolkit_id:'metroidvania-classic-basic',adapter_schema:1,start:{room_id:'R01',entrance_id:'checkpoint'},abilities:[...profile.abilities],gates:{},rewards:['RELIC_01'],ending_reward:'RELIC_01',rooms:{},connections:{},main_route:['R01','R02','R03','R04','R05','R06','R07','R08'],creator:{project_id:projectId,profile_id:profile.profile_id,revision:0,receipts:{}}};
 const names=['边境营地','遗迹岔路','巡守长廊','跃迁圣所','上层回廊','滑行圣所','封存遗物庭','边境出口'];
 const cells=[[0,0],[1,0],[2,0],[3,0],[1,-1],[2,-1],[0,-1],[0,-2]];
 const solid=(r,key,p,s)=>{r.solids.push({id:r.id+':solid:'+key,position:p,size:s});return r.id+':solid:'+key;};
 for(let n=1;n<=8;n++){const id='R0'+n,r={id,name:names[n-1],scene:'res://rooms/'+id+'.tscn',bounds:[[0,0],[1280,720]],camera_view:[1280,720],cell:[...cells[n-1],0],entrances:{},checkpoints:[],solids:[],exits:[],objects:[],enemies:[]};c.rooms[id]=r;solid(r,'floor',[0,600],[1280,20]);solid(r,'left_wall',[0,0],[20,720]);solid(r,'right_wall',[1260,0],[20,720]);}
 const entry=(id,key,p,facing=1)=>c.rooms[id].entrances[key]={id:id+':entry:'+key,position:p,facing};
 const object=(id,key,kind,value,p,label)=>c.rooms[id].objects.push({id:id+':'+key,kind,value,position:p,label});
 const checkpoint=(id,x)=>{entry(id,'checkpoint',[x,600]);c.rooms[id].checkpoints.push('checkpoint');object(id,'checkpoint','checkpoint','checkpoint',[x,562],'检查点');};
 checkpoint('R01',170);checkpoint('R06',450);checkpoint('R07',700);
 solid(c.rooms.R02,'upper_route',[440,470],[240,20]);
 solid(c.rooms.R05,'low_pass',[440,512],[280,48]);
 solid(c.rooms.R07,'shortcut_ledge',[780,470],[220,20]);
 c.rooms.R03.enemies.push({id:'R03:patrol',position:[620,600],patrol:[595,645]});
 object('R04','double_jump','ability','DOUBLE_JUMP',[340,562],'二段跳');
 object('R06','slide','ability','SLIDE',[270,562],'滑行');
 object('R07','relic','reward','RELIC_01',[650,562],'一次性遗物');
 object('R08','ending','ending','RELIC_01',[1050,564],'完成本章');
 function link(key,a,b,point,landing,{ability='',geometry=null,pair='',label='通往 '+c.rooms[b].name}={}){
  const direction=c.rooms[b].cell[0]>c.rooms[a].cell[0]?'RIGHT':c.rooms[b].cell[0]<c.rooms[a].cell[0]?'LEFT':c.rooms[b].cell[1]>c.rooms[a].cell[1]?'DOWN':'UP';
  const entranceKey='from_'+a.toLowerCase();entry(b,entranceKey,landing,direction==='LEFT'?-1:1);
  const exitId=a+':exit:'+key,gateId=ability?a+':gate:'+key:'';
  c.rooms[a].exits.push({id:exitId,position:point,label,connection_id:key});
  c.connections[key]={source:{room_id:a,entrance_id:exitId},target:{room_id:b,entrance_id:entranceKey},ability,gate_id:gateId,direction,mode:pair?'BIDIRECTIONAL':'ONE_WAY',transition_guard:'ARM_AFTER_LEAVE_AND_COOLDOWN',pair_id:pair,geometry};
  if(ability)c.gates[gateId]=ability;
 }
 function pair(key,a,b,p,q,landB,landA,opt={}){link(key+'_FORWARD',a,b,p,landB,{...opt,pair:key+'_BACK'});link(key+'_BACK',b,a,q,landA,{pair:key+'_FORWARD'});}
 pair('C01','R01','R02',[1100,564],[80,564],[170,600],[950,600]);
 pair('C02','R02','R03',[1100,564],[80,564],[170,600],[950,600]);
 pair('C03','R03','R04',[1100,564],[80,564],[170,600],[950,600]);
 pair('C04','R02','R05',[600,432],[80,564],[170,600],[500,470],{ability:'DOUBLE_JUMP',geometry:{kind:'HIGH_LEDGE',platform_id:'R02:solid:upper_route',floor_id:'R02:solid:floor'},label:'二段跳上层路线'});
 // Slide acquisition stays on the approach side of the low passage, avoiding self-lock.
 pair('C05','R05','R06',[300,564],[80,564],[170,600],[350,600]);
 pair('C06','R05','R07',[790,564],[80,564],[170,600],[950,600],{ability:'SLIDE',geometry:{kind:'LOW_CLEARANCE',platform_id:'R05:solid:low_pass',floor_id:'R05:solid:floor'},label:'滑行低矮通道'});
 pair('C07','R07','R08',[1150,564],[80,564],[170,600],[1060,600]);
 // Existing opened_gates state persists this one-way revisit shortcut, without a new state owner.
 link('SHORTCUT','R07','R01',[900,432],[300,600],{ability:'DOUBLE_JUMP',geometry:{kind:'HIGH_LEDGE',platform_id:'R07:solid:shortcut_ledge',floor_id:'R07:solid:floor'},label:'回访捷径 → 营地'});
 return validate(c);
}
