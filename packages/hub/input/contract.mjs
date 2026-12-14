// Canonical logical actions; native Godot InputMap remains the runtime owner.
const key=(code,label)=>({type:'key',physical_keycode:code,label});
const pad=(button,logical)=>({type:'joy_button',button_index:button,logical});
const axis=(index,direction,logical)=>({type:'joy_axis',axis:index,axis_value:direction,logical});
export const actions={
 move_left:{name:'向左移动',keyboard:[key(65,'A'),key(4194319,'←')],mouse:[],gamepad:[axis(0,-1,'LeftStickX-'),pad(13,'DPadLeft')]},
 move_right:{name:'向右移动',keyboard:[key(68,'D'),key(4194321,'→')],mouse:[],gamepad:[axis(0,1,'LeftStickX+'),pad(14,'DPadRight')]},
 move_up:{name:'向上移动',keyboard:[key(87,'W'),key(4194320,'↑')],mouse:[],gamepad:[axis(1,-1,'LeftStickY-'),pad(11,'DPadUp')]},
 move_down:{name:'向下移动',keyboard:[key(83,'S'),key(4194322,'↓')],mouse:[],gamepad:[axis(1,1,'LeftStickY+'),pad(12,'DPadDown')]},
 jump:{name:'跳跃',keyboard:[key(32,'Space')],mouse:[],gamepad:[pad(0,'South')]},
 attack_primary:{name:'主攻击',keyboard:[key(74,'J')],mouse:[{type:'mouse',button_index:1,label:'鼠标左键'}],gamepad:[pad(2,'West')]},
 attack_secondary:{name:'副攻击',keyboard:[key(75,'K')],mouse:[{type:'mouse',button_index:2,label:'鼠标右键'}],gamepad:[pad(3,'North')]},
 interact:{name:'交互',keyboard:[key(69,'E')],mouse:[],gamepad:[pad(1,'East')]},
 dash:{name:'冲刺',keyboard:[key(4194325,'Shift')],mouse:[],gamepad:[pad(10,'RightShoulder')]},
 pause:{name:'暂停',keyboard:[key(4194305,'Esc')],mouse:[],gamepad:[pad(6,'Menu')]},
};
export const profiles={
 PLATFORMER:{required_actions:['move_left','move_right','jump','pause'],pause_handler:'PLATFORMER_TREE'},
 SURVIVOR:{required_actions:['move_left','move_right','move_up','move_down','pause'],pause_handler:'EXISTING_SURVIVOR'},
};
export const deadzone=.25;
export function defaults(family){
 const p=profiles[family];if(!p)throw Error('不支持当前工具包控制');
 return Object.fromEntries(p.required_actions.map(a=>[a,{deadzone,events:[...actions[a].keyboard,...actions[a].mouse,...actions[a].gamepad].map(({label,logical,...e})=>e)}]));
}
export const eventDevice=e=>e.type==='key'?'keyboard':e.type==='mouse'?'mouse':e.type==='joy_button'||e.type==='joy_axis'?'gamepad':null;
export function validateEvent(e,device){
 if(!e||eventDevice(e)!==device)throw Error('设备与输入类型不一致');
 const allowed={key:['type','physical_keycode'],mouse:['type','button_index'],joy_button:['type','button_index'],joy_axis:['type','axis','axis_value']}[e.type];
 if(Object.keys(e).some(k=>!allowed.includes(k)))throw Error('绑定包含未支持字段');
 if(e.type==='key'&&(!Number.isInteger(e.physical_keycode)||e.physical_keycode<1||e.physical_keycode>0x1ffffff))throw Error('键盘码无效');
 if(e.type==='mouse'&&(!Number.isInteger(e.button_index)||e.button_index<1||e.button_index>9))throw Error('鼠标按钮无效');
 if(e.type==='joy_button'&&(!Number.isInteger(e.button_index)||e.button_index<0||e.button_index>20))throw Error('手柄按钮无效');
 if(e.type==='joy_axis'&&(!Number.isInteger(e.axis)||e.axis<0||e.axis>5||![1,-1].includes(e.axis_value)))throw Error('摇杆方向无效');
 return e;
}
export function rebind(mapping,family,action,device,event){
 if(!profiles[family]?.required_actions.includes(action)||!['keyboard','mouse','gamepad'].includes(device))throw Error('当前工具包未声明该动作或设备');
 validateEvent(event,device);const next=structuredClone(mapping),warnings=[];
 const sig=e=>e.type+':'+(e.type==='key'?e.physical_keycode:e.type==='joy_axis'?e.axis+':'+e.axis_value:e.button_index);
 for(const [a,v]of Object.entries(next))if(a!==action&&v.events.some(e=>sig(e)===sig(event)))warnings.push({action:a,message:actions[a]?.name+'也使用相同输入'});
 next[action]={...next[action],events:[...next[action].events.filter(e=>eventDevice(e)!==device),structuredClone(event)]};
 return {mapping:next,warnings};
}
export function browserKey(code){
 const special={ArrowLeft:4194319,ArrowRight:4194321,ArrowUp:4194320,ArrowDown:4194322,Space:32,Escape:4194305,ShiftLeft:4194325,ShiftRight:4194325,Enter:4194309,Tab:4194306,Backspace:4194308,ControlLeft:4194326,ControlRight:4194326,AltLeft:4194328,AltRight:4194328};
 if(special[code])return special[code];
 if(/^Key[A-Z]$/.test(code))return code.charCodeAt(3);
 if(/^Digit[0-9]$/.test(code))return code.charCodeAt(5);
 if(/^F([1-9]|1[0-2])$/.test(code))return 4194331+Number(code.slice(1));
 return null;
}
export function labelEvent(e){
 if(e.type==='key'){
  for(const a of Object.values(actions)){const k=a.keyboard.find(k=>k.physical_keycode===e.physical_keycode);if(k)return k.label;}
  return e.physical_keycode>=48&&e.physical_keycode<=90?String.fromCharCode(e.physical_keycode):'按键 '+e.physical_keycode;
 }
 if(e.type==='mouse')return {1:'鼠标左键',2:'鼠标右键',3:'鼠标中键'}[e.button_index]||'鼠标按钮 '+e.button_index;
 if(e.type==='joy_button')return {0:'South',1:'East',2:'West',3:'North',6:'Menu',10:'右肩键',11:'十字键上',12:'十字键下',13:'十字键左',14:'十字键右'}[e.button_index]||'手柄按钮 '+e.button_index;
 return ['左摇杆 X','左摇杆 Y','右摇杆 X','右摇杆 Y','左扳机','右扳机'][e.axis]+(e.axis_value<0?'−':'+');
}
