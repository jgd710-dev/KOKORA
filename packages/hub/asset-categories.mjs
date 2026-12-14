// Read-only presentation of registered semantic metadata. Never changes an asset.
export const assetCategories=['全部','角色','敌人','场景与地形','武器与装备','道具','UI-HUD','VFX特效','音频','未分类'];
export const subcategories={角色:['主角','NPC','伙伴','友军'],敌人:['普通敌人','精英敌人','Boss'],'场景与地形':['背景','地面','墙体','建筑','装饰','预制组合','门与入口'],'武器与装备':['武器','护甲','饰品'],道具:['拾取物','奖励物件','交互物件'],'UI-HUD':['技能图标','道具图标','装备图标','界面框架','菜单背景','图标','组件','界面'],'VFX特效':['攻击特效','命中特效','环境特效'],音频:['音效','环境音','BGM']};
const table={};const group=(primary,secondary,types)=>{for(const type of types)table[type]={primary,secondary};};
group('角色','主角',['PLAYER','PROTAGONIST']);group('角色','NPC',['NPC']);group('角色','伙伴',['COMPANION','PARTY_MEMBER']);group('角色','友军',['ALLY','FRIENDLY']);group('角色',null,['CHARACTER']);
group('敌人','普通敌人',['ENEMY']);group('敌人','精英敌人',['ELITE','ELITE_ENEMY']);group('敌人','Boss',['BOSS']);
group('场景与地形','背景',['BACKGROUND','FAR','MIDGROUND','FOREGROUND','SCENE']);group('场景与地形','地面',['GROUND','PLATFORM','TERRAIN','STAIRS','ONE_WAY_PLATFORM','BREAKABLE_TERRAIN']);group('场景与地形','墙体',['WALL']);group('场景与地形','建筑',['BUILDING','HOUSE']);group('场景与地形','装饰',['DECORATION','SCENE_DECORATION','MASK']);group('场景与地形','预制组合',['SCENE_PRESET','SCENE_BLOCK','PREFAB']);group('场景与地形','门与入口',['ENTRANCE','ABILITY_GATE','DOOR']);
group('武器与装备','武器',['WEAPON']);group('武器与装备','护甲',['ARMOR']);group('武器与装备','饰品',['ACCESSORY']);
group('道具','拾取物',['ITEM','CONSUMABLE','QUEST_ITEM','KEY_ITEM','ABILITY_ITEM','ABILITY_PICKUP']);group('道具','奖励物件',['REWARD','ONE_TIME_REWARD']);group('道具','交互物件',['CHECKPOINT','TRAP','OBJECT']);
group('UI-HUD','界面',['UI','HUD','DIALOGUE_BOX','INVENTORY_PANEL']);group('UI-HUD','图标',['ICON','PORTRAIT_FRAME']);group('UI-HUD','技能图标',['SKILL_ICON']);group('UI-HUD','道具图标',['ITEM_ICON']);group('UI-HUD','装备图标',['EQUIPMENT_ICON','WEAPON_ICON']);group('UI-HUD','菜单背景',['MENU_BACKGROUND']);group('UI-HUD','界面框架',['UI_FRAME']);group('UI-HUD','组件',['SKILL_BAR','HP_BAR','MP_BAR','EXP_BAR','INVENTORY_SLOT','EQUIPMENT_SLOT','MINIMAP_FRAME','BUTTON','CURSOR']);
group('VFX特效','攻击特效',['ATTACK_VFX','SKILL_VFX','ACTION_EFFECT']);group('VFX特效','命中特效',['HIT_VFX','HURT_VFX']);group('VFX特效','环境特效',['ENVIRONMENT_VFX','ENVIRONMENT_EFFECT']);group('VFX特效',null,['VFX','INTERACTION_VFX']);
group('音频','BGM',['MUSIC','BGM']);group('音频','环境音',['AMBIENCE','AMBIENT_AUDIO']);group('音频','音效',['SFX','COMBAT_SFX','INTERACTION_SFX','UI_SFX','VOICE']);group('音频',null,['AUDIO','SOUND']);
const broad={CHARACTER:'角色',TERRAIN:'场景与地形',SCENE:'场景与地形',OBJECT:'道具',UI:'UI-HUD',VFX:'VFX特效',AUDIO:'音频'};
export function assetClassification(a){
 const type=a.semanticType||a.type;if(table[type]){const c=table[type];return subcategories[c.primary]?.includes(a.subcategory)?{...c,secondary:a.subcategory}:c;}
 const declared=[a.semanticCategory,a.category].find(c=>assetCategories.includes(c)&&c!=='全部');if(declared)return {primary:declared,secondary:subcategories[declared]?.includes(a.subcategory)?a.subcategory:null};
 const primary=broad[a.semanticCategory]||broad[a.category];if(primary)return {primary,secondary:null};
 if(a.mediaKind==='AUDIO'||a.mediaType==='AUDIO'||a.format)return {primary:'音频',secondary:null};
 return {primary:'未分类',secondary:null}; // Explicit browse bucket; never inferred from names.
}
export function uniqueAssets(list=[]){const seen=new Set();return list.filter(a=>{if(!a.assetId)return true;if(seen.has(a.assetId))return false;seen.add(a.assetId);return true;});}
export function categoryCounts(list){const assets=uniqueAssets(list),counts=Object.fromEntries(assetCategories.map(c=>[c,c==='全部'?assets.length:0]));for(const a of assets)counts[assetClassification(a).primary]++;return {counts,unknown:counts['未分类']};}
export function filterAssets(list,{primary='全部',secondary='全部',query=''}={}){const text=query.trim().toLocaleLowerCase();return uniqueAssets(list).filter(a=>{const c=assetClassification(a);return (primary==='全部'||c.primary===primary)&&(secondary==='全部'||(secondary==='未细分'?!c.secondary:c.secondary===secondary))&&(!text||[a.displayName,...(a.tags||[])].filter(Boolean).some(v=>String(v).toLocaleLowerCase().includes(text)));});}
