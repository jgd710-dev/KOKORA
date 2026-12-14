// Presentation classification only. No asset becomes a Gameplay Capability here.
export const categories={CHARACTER:'角色 / 生物外观',TERRAIN:'环境 / 地形',SCENE:'场景视觉',OBJECT:'物件 / 道具外观',VFX:'特效',UI:'UI / HUD',AUDIO:'音频',UNCLASSIFIED:'其他 / 未分类'};
export const mediaKinds={IMAGE:'图片',ANIMATION:'动画',AUDIO:'音频'};
// Media is detected from actual decoded metadata; legacy labels never grant gameplay.
export const mediaKind=a=>a.format?'AUDIO':a.animationStates?.length?'ANIMATION':'IMAGE';
const groups={
 CHARACTER:[['PLAYER','玩家外观'],['NPC','人物外观'],['ENEMY','敌人外观'],['BOSS','首领外观']],
 TERRAIN:[['GROUND','地面'],['PLATFORM','平台外观'],['WALL','墙面'],['STAIRS','楼梯'],['DECORATION','环境装饰'],['ONE_WAY_PLATFORM','平台外观（单向）'],['BREAKABLE_TERRAIN','可破坏地形外观']],
 SCENE:[['BACKGROUND','背景'],['FAR','远景'],['MIDGROUND','中景'],['FOREGROUND','前景'],['SCENE_DECORATION','场景装饰'],['MASK','遮罩'],['SCENE','场景图片']],
 OBJECT:[['WEAPON','武器外观'],['ARMOR','防具外观'],['ACCESSORY','饰品外观'],['CONSUMABLE','消耗品外观'],['QUEST_ITEM','任务物件外观'],['KEY_ITEM','钥匙外观'],['ABILITY_ITEM','能力物件外观'],['REWARD','奖励物件外观'],['CHECKPOINT','检查点外观'],['ENTRANCE','门与入口外观'],['ABILITY_GATE','机关门外观'],['ABILITY_PICKUP','能力拾取物外观'],['ONE_TIME_REWARD','宝箱外观'],['TRAP','机关外观'],['OBJECT','物件 / 道具外观']],
 ANIMATION:[['ANIMATION','动画']],
 VFX:[['ATTACK_VFX','攻击特效'],['HIT_VFX','命中特效'],['SKILL_VFX','技能特效'],['HURT_VFX','受击特效'],['INTERACTION_VFX','互动特效'],['ENVIRONMENT_VFX','环境特效'],['ENVIRONMENT_EFFECT','环境效果'],['ACTION_EFFECT','动作效果'],['VFX','特效']],
 UI:[['HUD','界面总览'],['SKILL_BAR','技能栏'],['HP_BAR','生命条'],['MP_BAR','魔力条'],['EXP_BAR','经验条'],['INVENTORY_PANEL','背包面板'],['INVENTORY_SLOT','背包格'],['EQUIPMENT_SLOT','装备格'],['SKILL_ICON','技能图标'],['ITEM_ICON','物品图标'],['PORTRAIT_FRAME','肖像框'],['DIALOGUE_BOX','对话框'],['MINIMAP_FRAME','小地图框'],['BUTTON','按钮'],['CURSOR','光标'],['UI','UI / HUD']],
 AUDIO:[['MUSIC','音乐'],['AMBIENCE','环境音'],['COMBAT_SFX','战斗音效'],['INTERACTION_SFX','交互音效'],['UI_SFX','界面音效'],['VOICE','语音'],['AUDIO','音频']],
 UNCLASSIFIED:[['UNCLASSIFIED','其他 / 未分类'],['IMAGE','图片（未细分）']]
};
groups.UI.push(['ICON','通用图标']);
export const types=Object.values(groups).flat();
export const typeCategory=type=>Object.entries(groups).find(([,values])=>values.some(([id])=>id===type))?.[0]||'UNCLASSIFIED';
export const category=a=>a.semanticCategory in categories?a.semanticCategory:typeCategory(a.semanticType) in categories&&typeCategory(a.semanticType)!=='UNCLASSIFIED'?typeCategory(a.semanticType):a.category in categories?a.category:mediaKind(a)==='AUDIO'?'AUDIO':'UNCLASSIFIED';
export function assetMetadata(a){const {recommendedCapability,...visual}=a;return {...visual,mediaKind:mediaKind(a),semanticCategory:category(a),...(recommendedCapability||['PLAYER','ENEMY','BOSS','PLATFORM','CHECKPOINT','ABILITY_PICKUP','ONE_TIME_REWARD','WEAPON','TRAP'].includes(a.semanticType)?{legacyToolkitSemantic:{type:a.semanticType,...(recommendedCapability?{recommendedCapability}:{})}}:{})};}
export const compatibleUsage=(a,usage)=>usage==='AUDIO'?mediaKind(a)==='AUDIO':usage==='ANIMATION'?mediaKind(a)==='ANIMATION':usage==='VFX'?mediaKind(a)!=='AUDIO'&&category(a)==='VFX':usage==='UI'?mediaKind(a)!=='AUDIO'&&category(a)==='UI':mediaKind(a)!=='AUDIO';
export const genericSize=a=>a.format?[160,48]:a.displaySize||a.size.map(n=>Math.round(n*Math.min(1,320/Math.max(...a.size))));
export const genericPivot=a=>a.format?[0,0]:a.pivot||[0,0];
// Context eligibility only; does not change an asset's identity or classification.
export const indexBackgroundEligible=a=>!!a&&mediaKind(a)==='IMAGE'&&!['VFX','UI','OBJECT','AUDIO'].includes(category(a))&&['UNCLASSIFIED','IMAGE','SCENE','SCENE_VISUAL','STATIC_VISUAL','BACKGROUND','FAR','MIDGROUND','FOREGROUND','DECORATION'].includes(a.semanticType||'UNCLASSIFIED');
