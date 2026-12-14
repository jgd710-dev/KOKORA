import {descriptiveGameplay} from './gameplay-description.mjs';
// Presentation compatibility for one reviewed legacy package, not a registry or permission gate.
// Exact identity + actual evidence file hashes prevent stale display claims. Does not grant Demo/AI rights.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const legacy={
  "packageId": "kokora.toolkit.amber-glade.stage6",
  "packageVersion": "1.2.1-candidate.1",
  "zipSha256": "b57610edee91007232182618cf8d44705d9e49102cd6918b838c31f950841991",
  "features": [
    {
      "id": "movement-jump",
      "name": "移动与灵活跳跃",
      "description": "A/D或方向键移动；跳跃高度随按键时长变化，并有离边容错和落地前输入缓冲。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 53,
          "kind": "source",
          "symbol": "bind_input(\"move_left\"",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer_core/player.gd",
          "line": 53,
          "kind": "source",
          "symbol": "func _physics_process(",
          "sha256": "c153e76c7f4eea7c2b8ce0b62ccb79b0d5a48364ca66d3077ec34a6e663c3490"
        },
        {
          "ref": "starter/_Consumer/platformer_core/player.gd",
          "line": 89,
          "kind": "source",
          "symbol": "variable_jump_cut",
          "sha256": "c153e76c7f4eea7c2b8ce0b62ccb79b0d5a48364ca66d3077ec34a6e663c3490"
        }
      ]
    },
    {
      "id": "stomp-enemies",
      "name": "踩踏战斗与敌人巡逻",
      "description": "通过跳踩或空中下压攻击敌人；主场景已放置普通巡逻敌人和漂浮敌人，侧面接触会受伤。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 67,
          "kind": "source",
          "symbol": "spawn_enemy(\"Amberkern\"",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 204,
          "kind": "source",
          "symbol": "func resolve_enemy_contact(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/actor.gd",
          "line": 97,
          "kind": "source",
          "symbol": "func take_stomp(",
          "sha256": "f2986597e92258c2238b588b1740fa4990da7ce0f40eddc7f7193d76c58061a5"
        }
      ]
    },
    {
      "id": "platform-mechanisms",
      "name": "弹簧、移动与下落平台",
      "description": "弹簧提供弹跳；移动平台往返运行；下落平台踩踏后延迟掉落并具备复位逻辑。主场景已接入。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 107,
          "kind": "source",
          "symbol": "mechanism(\"bounce\"",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 110,
          "kind": "source",
          "symbol": "mechanism(\"falling\"",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer_core/mechanism.gd",
          "line": 78,
          "kind": "source",
          "symbol": "func _physics_process(",
          "sha256": "33204f115c184a77a2380c30408267ed90b0f26ed2e98309addc436752b9bad5"
        },
        {
          "ref": "starter/_Consumer/platformer_core/mechanism.gd",
          "line": 108,
          "kind": "source",
          "symbol": "func reset_mechanism(",
          "sha256": "33204f115c184a77a2380c30408267ed90b0f26ed2e98309addc436752b9bad5"
        }
      ]
    },
    {
      "id": "collect-break",
      "name": "收集种子与顶碎砖块",
      "description": "场景内可收集种子并更新计分；从下方顶碰可破坏指定砖块。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 159,
          "kind": "source",
          "symbol": "func make_collectible(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 153,
          "kind": "source",
          "symbol": "func break_block(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer_core/player.gd",
          "line": 101,
          "kind": "source",
          "symbol": "level.break_block(",
          "sha256": "c153e76c7f4eea7c2b8ce0b62ccb79b0d5a48364ca66d3077ec34a6e663c3490"
        }
      ]
    },
    {
      "id": "checkpoint-respawn",
      "name": "检查点、受伤与复活",
      "description": "接触检查点后更新重生位置；受伤、死亡和掉落有对应处理，死亡后从检查点恢复。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer_core/mechanism.gd",
          "line": 68,
          "kind": "source",
          "symbol": "level.activate_checkpoint(",
          "sha256": "33204f115c184a77a2380c30408267ed90b0f26ed2e98309addc436752b9bad5"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 215,
          "kind": "source",
          "symbol": "func hurt_player(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 223,
          "kind": "source",
          "symbol": "func kill_player(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 238,
          "kind": "source",
          "symbol": "func activate_checkpoint(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        }
      ]
    },
    {
      "id": "boss-battle",
      "name": "Boss预警与阶段战斗",
      "description": "庭院守卫Boss具有接近触发、攻击预警、攻击与恢复阶段，交替使用两种攻击并可被踩踏击败。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 72,
          "kind": "source",
          "symbol": "boss=spawn_enemy(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/actor.gd",
          "line": 62,
          "kind": "source",
          "symbol": "func boss_step(",
          "sha256": "f2986597e92258c2238b588b1740fa4990da7ce0f40eddc7f7193d76c58061a5"
        },
        {
          "ref": "starter/_Consumer/platformer/actor.gd",
          "line": 97,
          "kind": "source",
          "symbol": "func take_stomp(",
          "sha256": "f2986597e92258c2238b588b1740fa4990da7ce0f40eddc7f7193d76c58061a5"
        }
      ]
    },
    {
      "id": "goal-hud",
      "name": "单关目标与游戏状态显示",
      "description": "当前主Demo是一处横版关卡：击败Boss后可通过终点；HUD显示收集数、生命和Boss状态，通关后可重新开始。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 243,
          "kind": "source",
          "symbol": "func try_exit(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 248,
          "kind": "source",
          "symbol": "func complete_level(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 284,
          "kind": "source",
          "symbol": "func make_hud(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 254,
          "kind": "source",
          "symbol": "func restart(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        }
      ]
    },
    {
      "id": "local-save",
      "name": "本地存档与读档",
      "description": "F5保存、F9读取检查点、分数、生命、Boss与收集/碎砖状态；不包含联网或多槽存档声明。",
      "status": "implemented",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 56,
          "kind": "source",
          "symbol": "bind_input(\"save_game\"",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 356,
          "kind": "source",
          "symbol": "func save_game(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 366,
          "kind": "source",
          "symbol": "func load_game(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        }
      ]
    },
    {
      "id": "visual-presets",
      "name": "四种场景视觉预设",
      "description": "提供草地、洞穴、古堡机关、云层视觉预设供浏览；不等于四个完整可玩关卡。包内加载记录使用4.6.3，本轮未在4.7.2复验。",
      "status": "configured",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/_Consumer/platformer/main.gd",
          "line": 341,
          "kind": "source",
          "symbol": "func browse(",
          "sha256": "30893208b99b668c581a0cf6c75ce4e11277f6c759e200bd0af125bd255a48ba"
        },
        {
          "ref": "starter/Docs/readme_zh.md",
          "line": 19,
          "kind": "documentation",
          "symbol": "本套范围",
          "sha256": "67dcccad7c5cdd19321e7c3c5db4a3d0d914a288bb88b7385d9e958da1e8f3bf"
        },
        {
          "ref": "starter/Docs/environment_godot_status.json",
          "line": 2,
          "kind": "historical-record",
          "symbol": "4.6.3",
          "sha256": "4295bb25d42b1df5840260b519c0b88e8d626ce2f1bbf3a2b3a787f374e9d71d"
        }
      ]
    },
    {
      "id": "ai-extension-guide",
      "name": "AI扩展关卡的开发指导",
      "description": "随包Skill说明如何继续制作关卡、机关、敌人或Boss。新增内容仍需实际开发与验收，不是现成的新关卡或新系统。",
      "status": "guidance",
      "runtimeVerified": false,
      "evidence": [
        {
          "ref": "starter/project.godot",
          "line": 3,
          "kind": "source",
          "symbol": "run/main_scene=",
          "sha256": "c58b21dbd8e560600705b0675070cfb162835bae8e978e1b785192f2e1703e66"
        },
        {
          "ref": "starter/_Consumer/platformer/main.tscn",
          "line": 2,
          "kind": "source",
          "symbol": "main.gd",
          "sha256": "295176d846a648c2b2ef23a12af945cd913fa5d8ae5510b50d8ad2878bad435b"
        },
        {
          "ref": "starter/.opencode/skills/chibi-level-interactions/SKILL.md",
          "line": 3,
          "kind": "skill-guidance",
          "symbol": "description:",
          "sha256": "31d535ab7e85e88374202b9818c614339ced2141e49665fa74e5ccec43667a9c"
        },
        {
          "ref": "starter/.opencode/skills/chibi-level-interactions/SKILL.md",
          "line": 19,
          "kind": "skill-guidance",
          "symbol": "## 真实验收",
          "sha256": "31d535ab7e85e88374202b9818c614339ced2141e49665fa74e5ccec43667a9c"
        }
      ]
    }
  ]
};

export function gameplayView(record){
 const described=descriptiveGameplay(record);if(described)return described;
 const m=record.manifest;
 if(m.packageId!==legacy.packageId||m.packageVersion!==legacy.packageVersion||record.receipt?.zipHash!==legacy.zipSha256)return {features:[],source:'NOT_DOCUMENTED',runtimeVerified:false};
 const checked=new Map();
 const valid=e=>{if(checked.has(e.ref))return checked.get(e.ref);let ok=false;try{const f=path.resolve(record.folder,e.ref),relative=path.relative(record.folder,f);ok=!!relative&&!relative.startsWith('..')&&!path.isAbsolute(relative)&&fs.realpathSync(f)===f&&crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')===e.sha256;}catch{}checked.set(e.ref,ok);return ok;};
 return {source:'LEGACY_PACKAGE_PRESENTATION',runtimeVerified:false,features:legacy.features.map(feature=>{const verified=feature.evidence.every(valid);return {...feature,status:verified?feature.status:'unverified',description:verified?feature.description:'包内证据文件发生变化或缺失，当前能力尚不能确认；请重新核查。',evidenceVerified:verified,evidence:feature.evidence.map(({sha256,...publicEvidence})=>publicEvidence)};})};
}
