// Read-only, bounded hints from the authorized entry and its actual scripts. No code execution.
const fs=require('node:fs/promises'),path=require('node:path');
const labels={move_left:'左移',move_right:'右移',move_up:'上移',move_down:'下移',melee:'近战',ranged:'法术/远程',dash:'闪避',interact:'交互',inventory:'背包',pause:'暂停'};
const key=k=>({SPACE:'空格',ESCAPE:'Esc',TAB:'Tab',LEFT:'←',RIGHT:'→',UP:'↑',DOWN:'↓'}[k]||k);
async function previewInfo(root,args=[]){
 const real=await fs.realpath(root),seen=new Set(),hints=new Map(),queue=[];let automated=false,documented="";
 const within=f=>{const r=path.relative(real,f);return r!==''&&!r.startsWith('..')&&!path.isAbsolute(r);};
 async function read(file){
  if(seen.size>=24||seen.has(file)||!within(file))return;seen.add(file);
  try{if(await fs.realpath(file)!==file)return;const st=await fs.stat(file);if(!st.isFile()||st.size>524288)return;
   const text=await fs.readFile(file,'utf8');
   // Literal InputMap dictionaries only; unknown/dynamic bindings remain unspecified.
   for(const m of text.matchAll(/"([\w.-]+)"\s*:\s*\[((?:\s*KEY_[A-Z0-9_]+\s*,?)+)\]/g))hints.set(m[1],m[2].match(/KEY_([A-Z0-9_]+)/g).map(x=>key(x.slice(4))).join('/'));
   if(file.endsWith('project.godot')){const section=text.split('[input]')[1]?.split(/\n\[[^\]]+\]/)[0]||'';for(const m of section.matchAll(/(^|\n)([\w.-]+)\s*=\s*\{([\s\S]*?)\n\}/g)){const codes=[...m[3].matchAll(/"(?:physical_keycode|keycode)"\s*:\s*(\d+)/g)].map(x=>Number(x[1])).filter(x=>x>=32&&x<=126);if(codes.length)hints.set(m[2],[...new Set(codes)].map(x=>x===32?'空格':String.fromCharCode(x)).join('/'));}}
   if(/Input\.action_press\s*\(/.test(text))automated=true;
   for(const m of text.matchAll(/(?:label\s*\(\s*|\.text\s*=\s*)"([^"\r\n]{1,240})"/g))if(/移动|move/i.test(m[1])&&/背包|攻击|跳跃|jump|attack/i.test(m[1]))documented=m[1];
   for(const m of text.matchAll(/(?:path=|extends\s+|(?:preload|load)\s*\()"res:\/\/([^"\r\n]+\.(?:gd|tscn))"/g))queue.push(path.resolve(real,m[1]));
  }catch{}
 }
 await read(path.join(real,'project.godot'));
 for(const entry of args.filter(a=>typeof a==='string'&&a.endsWith('.tscn')))queue.push(path.resolve(entry));
 while(queue.length&&seen.size<24)await read(queue.shift());
 return{inputHint:hints.size?[...hints].slice(0,16).map(([a,k])=>k+' '+(labels[a]||a)).join(' · '):documented||'未找到可静态确认的按键声明，请查看当前游戏内说明。',automationHint:automated?'场景脚本包含主动输入/自动演示逻辑；是否执行取决于游戏状态与参数。非手动移动时请核对该场景说明。':''};
}
module.exports={previewInfo};
