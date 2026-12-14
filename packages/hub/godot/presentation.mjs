import fs from 'node:fs';
import {hash} from './config.mjs';
import {projectFile,verifyStarter,starterIdFor,starterFor} from './starter.mjs';

const read=(p,ref)=>fs.readFileSync(projectFile(p,ref),'utf8');
const json=(p,ref)=>JSON.parse(read(p,ref));
const assetOwners={
  player:{script:'res://scripts/character_visual.gd',pattern:/PLAYER_TEXTURE\s*=\s*preload\("(res:\/\/assets\/kenney\/[^"\r\n]+\.png)"\)/},
  enemy:{script:'res://scripts/character_visual.gd',pattern:/"normal"\s*:\s*\{\s*"texture"\s*:\s*preload\("(res:\/\/assets\/kenney\/[^"\r\n]+\.png)"\)/},
};
export function starterAsset(p,key){
  verifyStarter(p);
  const owner=assetOwners[key];
  if(!owner)throw Error('Unknown Starter asset');
  const ref=read(p,owner.script).match(owner.pattern)?.[1];
  if(!ref)throw Error('Starter asset reference unavailable');
  return fs.readFileSync(projectFile(p,ref));
}

export function presentationFacts(p){
  verifyStarter(p);
  const sceneRef='res://scenes/main.tscn';
  const balanceRef='res://config/game_balance.json';
  const enemiesRef='res://config/enemies.json';
  const weaponsRef='res://config/weapons.json';
  const playerRef='res://scripts/player.gd';
  const balance=json(p,balanceRef),enemies=json(p,enemiesRef),weapons=json(p,weaponsRef);
  const player=read(p,playerRef),spawner=read(p,'res://scripts/spawner.gd');
  const hud=read(p,'res://scripts/hud.gd'),upgrade=read(p,'res://scripts/upgrade_panel.gd');
  const flow=read(p,'res://scripts/game.gd');
  const scene=read(p,sceneRef);
  const names=Object.values(weapons).map(w=>w.display_name).filter(x=>typeof x==='string');
  const boss=Object.values(enemies).some(e=>e.is_boss===true);
  const selected=starterFor(p);
  const mechanic=selected.mechanicConfig?json(p,selected.mechanicConfig):null;
  const dash=/var dash_speed_multiplier\s*:=/.test(player)&&/velocity\s*=\s*dash_direction\s*\*\s*move_speed\s*\*\s*dash_speed_multiplier/.test(player);
  const mainNodes=['Player','Spawner','HUD','Player/WeaponController','HUD/UpgradePanel'];
  const sceneRelations=mainNodes.every(path=>path.includes('/')
    ?scene.includes(`name="${path.split('/').at(-1)}"`)&&scene.includes(`parent="${path.split('/')[0]}"`)
    :scene.includes(`name="${path}"`));
  const cards={
    Main:{title:'主游戏场景',category:'场景',icon:'◇',rows:[['场景','Main'],['文件','已保存']],sceneRef},
    Player:{title:'玩家',category:'角色',icon:'◉',thumbnail:'player',rows:[['基础移动速度',balance.player?.move_speed==null?'未识别':`${balance.player.move_speed} px/s`],['冲刺',dash?(mechanic?(mechanic.dash?.enabled?'已启用':'已安装，未启用'):'已实现'):'未识别']],tags:['角色脚本','生命 / 经验']},
    Spawner:{title:'敌人生成',category:'生成系统',icon:'✣',rows:[['起始间隔',balance.spawn?.start_interval==null?'未识别':`${balance.spawn.start_interval} 秒`],['最小间隔',balance.spawn?.minimum_interval==null?'未识别':`${balance.spawn.minimum_interval} 秒`],['敌人类型',String(Object.keys(enemies).length)],['Boss',boss?'有':'未识别']]},
    WeaponController:{title:'武器系统',category:'战斗',icon:'✦',rows:[['武器数量',String(Object.keys(weapons).length)],['当前配置',names.join(' · ')||'未识别']]},
    HUD:{title:'HUD',category:'界面',icon:'▣',rows:[['用途',/health_label/.test(hud)&&/experience_label/.test(hud)&&/timer_label/.test(hud)?'生命 · 经验 · 时间':'界面显示'],['关联',/boss_panel/.test(hud)?'Boss 提示':'主场景']]},
    'Upgrade Panel':{title:'升级面板',category:'界面',icon:'▤',rows:[['用途',/show_choices/.test(upgrade)?'升级选择':'界面面板'],['当前关联',/get_tree\(\)\.paused\s*=\s*true/.test(upgrade)?'选择时暂停游戏':'HUD']]},
    'Enemy definitions → dynamic spawn':{title:'敌人类型',category:'动态生成',icon:'♟',thumbnail:'enemy',rows:[['类型',Object.keys(enemies).length+' 种'],['Boss',boss?'包含':'未识别'],['关系',/EnemyScript\.new\(\)/.test(spawner)&&/world\.add_child\(enemy\)/.test(spawner)?'由敌人生成器运行时创建':'未确认']]},
    'Weapons: basic / piercing / radial / frost':{title:'武器配置',category:'共享配置',icon:'✧',rows:[['武器',names.join(' · ')||'未识别'],['基础伤害',weapons.basic?.damage==null?'未识别':String(weapons.basic.damage)],['基础冷却',weapons.basic?.cooldown==null?'未识别':`${weapons.basic.cooldown} 秒`]]},
    'Game Flow':{title:'游戏流程',category:'脚本',icon:'↗',rows:[['职责',/upgrade_panel/.test(flow)&&/boss_defeated/.test(flow)?'升级 · Boss · 游戏状态':'主流程脚本']]},
    'Game Balance':{title:'游戏平衡',category:'共享配置',icon:'◈',rows:[['基础生命',balance.player?.max_health==null?'未识别':String(balance.player.max_health)],['玩家速度',balance.player?.move_speed==null?'未识别':`${balance.player.move_speed} px/s`],['对局时长',balance.session_length==null?'未识别':`${balance.session_length} 秒`]]},
  };
  const sourceHashes={scene:hash(projectFile(p,sceneRef)),player:hash(projectFile(p,playerRef)),balance:hash(projectFile(p,balanceRef)),enemies:hash(projectFile(p,enemiesRef)),weapons:hash(projectFile(p,weaponsRef)),flow:hash(projectFile(p,'res://scripts/game.gd'))};
  if(mechanic)sourceHashes.mechanic=hash(projectFile(p,selected.mechanicConfig));
  return {starter:starterIdFor(p),cards,sourceHashes,technicalConfigs:{enemies,weapons,balance,...(mechanic?{mechanic}:{})},sceneRelations};
}
