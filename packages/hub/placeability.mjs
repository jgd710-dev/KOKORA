// P4a S1: which assets may enter the build tray ("建造栏"). Only A-class static pictures: one PNG that is just a picture.
// Mechanism pictures and terrain modules are placeable too, as "wiring pending" items: the picture goes into the scene with a marker and the user
// later asks the AI to wire it (the hint is a suggestion, never a limit). Animations, effects, UI, backgrounds, atlases and audio are refused with a plain reason,
// never silently. A package may state its own intent with `placement` ('decoration' | 'mechanism' | 'terrain' | 'background' | 'atlas');
// for packages that do not (the Q-version pack today) the folder hints below are the fallback. Pure functions, no file access.
export const MAX_PLACEABLE_EDGE=2048;
const NO={
 audio:'音频不能放进场景。',animation:'动画素材，暂不支持放入场景。',character:'角色、敌人和首领带有动作与玩法，暂不支持放入场景。',vfx:'特效暂不支持放入场景。',
 ui:'界面素材不能放进场景。',preset:'整个房间预设，不是单个物件。',mechanism:'这是带机制的物件，只有图片放进去不会有机制效果，暂不支持。',terrain:'地形模块自身没有碰撞，只放图片会穿过去，暂不支持。',
 background:'背景图不放进建造栏。',atlas:'图集或源图，不是单个物件。',format:'仅支持 PNG 图片。',large:'图片尺寸超过限制，无法放置。',changed:'素材文件已变化，请重新导入。',missing:'素材文件不存在。',unavailable:'来源不可用（素材包已卸载）。'
};
const deny=(code,category)=>({placeable:false,code,reason:NO[code],category});
// Suggested purpose from the picture's name (hint only; the AI may make the object into anything the user asks for).
export const WIRING_HINTS=['hazard','interactable','spring','checkpoint','exit','platform','breakable','collectible','collision'];
export function wiringHint(name,code){
 const n=String(name||'').toLowerCase();
 if(code==='terrain')return 'collision';
 if(/spike|trap|thorn|saw|lava|fire|刺|陷阱/.test(n))return 'hazard';
 if(/spring|bounce|trampoline|弹/.test(n))return 'spring';
 if(/checkpoint|save|flag|检查点|存档/.test(n))return 'checkpoint';
 if(/exit|goal|door|gate|portal|出口|终点|门/.test(n))return 'exit';
 if(/moving|platform|lift|elevator|falling|平台/.test(n))return 'platform';
 if(/breakable|crate|cracked|可破坏|碎/.test(n))return 'breakable';
 if(/seed|coin|gem|pickup|collect|种子|金币/.test(n))return 'collectible';
 if(/chest|box|lever|switch|button|宝箱|机关|开关/.test(n))return 'interactable';
 return 'interactable';
}
const TYPE_DENY={ENEMY:'character',BOSS:'character',PLAYER:'character',NPC:'character',VFX:'vfx',HUD:'ui',UI:'ui',AUDIO:'audio',SCENE_PRESET:'preset'};
const folderHint=ref=>{
 const p=String(ref||'').toLowerCase();
 if(/(^|\/)(backgrounds?|bg)\//.test(p))return 'background';
 if(/(^|\/)(source|atlas|atlases)\//.test(p))return 'atlas';
 if(/(^|\/)interactive\//.test(p))return 'mechanism';
 if(/(^|\/)modules\//.test(p)&&!/_decor\.png$/.test(p))return 'terrain';
 return null;
};
// Friendly kind for the picture itself (used by the inventory and the card label); order matters.
export function decorKind(name){
 const n=String(name||'').toLowerCase();
 if(/tree|bush|plant|flower|grass|leaf|vine|mushroom|树|草|花|灌木/.test(n))return '植物';
 if(/rock|stone|boulder|pebble|crystal|石|岩/.test(n))return '石头';
 if(/house|building|castle|tower|wall|fence|gate|bridge|hut|roof|房|屋|塔|墙|桥/.test(n))return '建筑';
 if(/barrel|crate|box|pot|lamp|torch|sign|chest|book|key|coin|gem|桶|箱|灯|牌/.test(n))return '物品';
 return '其他';
}
// asset: a package manifest entry, or a project asset card ({source:{kind:'PROJECT'},ref:'res://….png',size,mediaKind,...}).
export function placeability(asset){
 if(!asset)return deny('missing');
 // M4a: an official prefab block (verified registration, see prefab-map.mjs): placeable as a "积木"; it never carries a wiring marker (its behaviour is built in).
 if(asset.prefab?.custom)return {placeable:true,code:'prefab',reason:'',category:'block',badge:'custom',kind:'自定义',prefab:asset.prefab};   // a user-purpose block (asset-purposes.mjs), verified by a real run
 if(asset.prefab)return {placeable:true,code:'prefab',reason:'',category:'block',badge:'prefab',kind:'积木',prefab:asset.prefab};
 const ref=String(asset.ref||asset.resourceRef||''),name=asset.displayName||ref.split('/').pop().replace(/\.[^.]+$/,'');
 const out=r=>({...r,kind:decorKind(name),badge:r.placeable?'decoration':undefined});
 if(asset.format||asset.mediaKind==='AUDIO'||asset.semanticType==='AUDIO'||/\.(ogg|wav|mp3|flac)$/i.test(ref))return out(deny('audio','audio'));
 if(asset.primaryRef||asset.resourceRef||asset.animationStates?.length||asset.mediaKind==='ANIMATION')return out(deny('animation','animation'));
 if(TYPE_DENY[asset.semanticType]){const c=TYPE_DENY[asset.semanticType];return out(deny(c,c));}
 if(!/\.png$/i.test(ref))return out(deny('format','format'));
 let wiringCode=null;
 if(asset.placement&&asset.placement!=='decoration'){if(['mechanism','terrain'].includes(asset.placement))wiringCode=asset.placement;else return out(deny(asset.placement in NO?asset.placement:'mechanism',asset.placement));}
 if(!asset.placement){const h=folderHint(ref);if(h){if(['mechanism','terrain'].includes(h))wiringCode=h;else return out(deny(h,h));}}
 if(Array.isArray(asset.size)&&Math.max(...asset.size)>MAX_PLACEABLE_EDGE)return out(deny('large','large'));
 if(asset.category==='UI'||asset.semanticCategory==='UI')return out(deny('ui','ui'));
 if(asset.semanticCategory==='VFX'||asset.category==='VFX')return out(deny('vfx','vfx'));
 if(wiringCode)return out({placeable:true,code:'wiring',reason:'外观可以放置，机制待接线（放好后让 AI 接线）。',category:wiringCode,wiring:'pending',hint:wiringHint(name+' '+ref.split('/').pop(),wiringCode)});
 return out({placeable:true,code:'ok',reason:'',category:'decoration'});
}
