// Library card actions: Chinese display names, direction merging and the button split. Pure functions (no DOM, no React); display only - the registered data is never changed.
// Naming found in the real packs (hero-dragon 1.2.0-candidate.6, jp-adventure-arpg 1.2.0-candidate.5):
//  - plain names without a direction: run, attack2, air_attack, cast, interact, idle, move, hurt, death, breath_anticipation ...
//  - compass suffix _n _ne _e _se _s _sw _w _nw: jp-adventure hero has move_e/_se/_s/_sw/_w/_nw/_n/_ne (all eight); every other action there exists only as _se (idle_se, attack_se, attack_1_se ...).
// Word suffixes (_up, _down_left ...) are handled too because the card spec names them; no numbered directions (run_0..run_7) are guessed - none exist in the registered data.
export const DIRECTION_ORDER=['s','sw','w','nw','n','ne','e','se'];   // 下 左下 左 左上 上 右上 右 右下 (clockwise from the front)
export const DIRECTION_LABEL={s:'下',sw:'左下',w:'左',nw:'左上',n:'上',ne:'右上',e:'右',se:'右下'};
const COMPASS=new Set(DIRECTION_ORDER);
const WORD_DIR={up:'n',down:'s',left:'w',right:'e',up_left:'nw',up_right:'ne',down_left:'sw',down_right:'se',left_up:'nw',right_up:'ne',left_down:'sw',right_down:'se',north:'n',south:'s',west:'w',east:'e',northeast:'ne',northwest:'nw',southeast:'se',southwest:'sw'};
// whole-name labels (display only)
export const ACTION_LABELS={idle:'待机',stand:'待机',walk:'走路',run:'奔跑',move:'移动',attack:'攻击',attack1:'攻击',attack2:'攻击2',attack3:'攻击3',air_attack:'空中攻击',cast:'施法',interact:'互动',hurt:'受击',die:'倒下',death:'倒下',defeated:'倒下',jump:'跳跃',fall:'下落',climb:'攀爬',block:'防御',defend:'防御',dash:'冲刺',roll:'翻滚',skill:'技能',
  breath_anticipation:'吐息预备',breath_release:'吐息释放',recoil:'后仰',slide_pose:'滑铲',crouch:'蹲下',land:'落地',swim:'游泳',shoot:'射击',charge:'蓄力',stun:'眩晕',victory:'胜利',talk:'交谈'};
const TOKEN_LABELS={idle:'待机',walk:'走路',run:'奔跑',move:'移动',attack:'攻击',air:'空中',cast:'施法',interact:'互动',hurt:'受击',die:'倒下',death:'倒下',jump:'跳跃',fall:'下落',climb:'攀爬',block:'防御',defend:'防御',dash:'冲刺',roll:'翻滚',skill:'技能',breath:'吐息',anticipation:'预备',release:'释放',recoil:'后仰',defeated:'倒下',slide:'滑铲',pose:'姿势',crouch:'蹲下',land:'落地',swim:'游泳',shoot:'射击',charge:'蓄力',stun:'眩晕',start:'开始',end:'结束',loop:'循环',up:'上',down:'下',left:'左',right:'右',fast:'快速',slow:'慢速',heavy:'重',light:'轻',special:'特殊',hit:'受击',open:'打开',close:'关闭',pickup:'拾取',use:'使用'};
const norm=n=>String(n||'').trim().toLowerCase().replace(/[\s-]+/g,'_').replace(/([a-z])_(\d+)(?=_|$)/g,'$1$2');   // attack_1 == attack1
// name -> {base, dir}: dir is a compass key or null. A direction is only taken from a suffix when something is left in front of it.
export function parseAction(name){
  const n=norm(name),parts=n.split('_');
  for(const len of [2,1]){
    if(parts.length<=len)continue;
    const suffix=parts.slice(-len).join('_'),dir=len===1?(COMPASS.has(suffix)?suffix:WORD_DIR[suffix]):WORD_DIR[suffix];
    if(dir)return {base:parts.slice(0,-len).join('_'),dir};
  }
  return {base:n,dir:null};
}
// Chinese label for a base name: whole-name map first, then word by word. translated=false when a word is unknown (the original name is shown and the caller can list it).
export function labelFor(base){
  const key=norm(base);
  if(ACTION_LABELS[key])return {label:ACTION_LABELS[key],translated:true};
  const words=key.split('_').filter(Boolean),out=[];let ok=words.length>0;
  for(const w of words){
    const m=/^([a-z]+)(\d+)$/.exec(w);
    if(TOKEN_LABELS[w])out.push(TOKEN_LABELS[w]);
    else if(m&&TOKEN_LABELS[m[1]])out.push(TOKEN_LABELS[m[1]]+m[2]);
    else if(/^\d+$/.test(w))out.push(w);
    else{ok=false;break;}
  }
  return ok?{label:out.join(''),translated:true}:{label:String(base),translated:false};
}
const hasSequence=c=>Array.isArray(c?.frames)&&c.frames.length>=2;
// Merge directional variants into one button. Input: the card's actions (name + frames). Output: [{key,label,translated,directions:[{dir,clip}]|null,clip}], in the order the actions were registered.
// Only real frame sequences (2+ frames) get a button; a single pose is not something to play. directions is set only when 2+ directions really exist.
export function mergeActions(actions){
  const groups=new Map();
  for(const c of actions||[]){
    if(!hasSequence(c))continue;
    const {base,dir}=parseAction(c.name);
    if(!groups.has(base))groups.set(base,[]);
    groups.get(base).push({dir,clip:c});
  }
  const out=[];
  for(const [base,items] of groups){
    const {label,translated}=labelFor(base);
    const dirs=items.filter(i=>i.dir);
    if(dirs.length>=2){
      const ordered=DIRECTION_ORDER.map(d=>dirs.find(i=>i.dir===d)).filter(Boolean).map(i=>({dir:i.dir,clip:i.clip}));
      out.push({key:base,label,translated,directions:ordered,clip:ordered[0].clip});
    }else out.push({key:base,label,translated,directions:null,clip:items[0].clip});
  }
  return out;
}
// Number of registered actions after merging directions (poses included, they are still registered actions).
export function mergedActionCount(actions){
  const bases=new Set();for(const c of actions||[])bases.add(parseAction(c?.name).base);return bases.size;
}
// Buttons go to the right column first; when there are more than perColumn the rest go to the left column, as balanced as possible (right gets the extra one).
export function splitSides(buttons,perColumn=4){
  const n=buttons.length;
  if(n<=perColumn)return {right:buttons.slice(),left:[]};
  const right=Math.ceil(n/2);
  return {right:buttons.slice(0,right),left:buttons.slice(right)};
}
const cache=new WeakMap();
export function cardButtons(asset){
  if(!asset||typeof asset!=='object')return [];
  if(cache.has(asset))return cache.get(asset);
  const actions=asset.character?.actions||asset.animationStates||[],v=mergeActions(actions);cache.set(asset,v);return v;
}
// Names that no map could translate, for the report ("action names still shown as in the data").
export function untranslated(actions){
  const out=new Set();for(const c of actions||[]){const {base}=parseAction(c?.name),l=labelFor(base);if(!l.translated)out.add(c.name);}return [...out];
}
// Small facts that the old detail window showed, kept on the card in one tiny line: total frames of the playable actions and the registered size.
export function cardInfo(asset){
  const b=cardButtons(asset),frames=b.reduce((n,x)=>n+(x.directions?x.directions.reduce((m,d)=>m+d.clip.frames.length,0):x.clip.frames.length),0);
  return [frames?frames+' 帧':null,asset?.size?.length?asset.size.join('×')+' px':null].filter(Boolean).join(' · ');
}
