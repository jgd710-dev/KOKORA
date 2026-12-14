# COMBAT-001 2D 战斗反馈

精确身份：kokora.modules.foundation@0.2.0-stage4.2 / COMBAT-001。先 hub_assets(list,scope=installed,assetIds=["COMBAT-001"],packageId="kokora.modules.foundation",version="0.2.0-stage4.2")，用返回的 readmeAI 调用 hub_reference。再由授权的 hub_assets(import) 导入；使用返回 files[].sourceRef/ref 映射和 assets[].ref，切勿照抄原始路径或凭编号重新生成。

入口：combat_feedback.tscn。Godot 4.7.2 实测；无 Autoload、InputMap 或 project.godot 安装修改，无跨包依赖。文件导入≠宿主接线≠运行验收。

# COMBAT-001 · 0.1.0-prototype.1

Godot 4.7.2 / 2D。无Autoload、InputMap、Hub、主题工具包或第三方插件依赖。复制整个本目录，实例化combat_feedback.tscn或combat_feedback.gd；资源引用均为本目录相对路径。light.tres/heavy.tres是真实Resource预设，flash.gdshader为局部闪白材质。

```gdscript
var feedback = preload("res://modules/COMBAT-001/combat_feedback.tscn").instantiate()
add_child(feedback)
feedback.bind_camera($Camera2D)
feedback.knockback_requested.connect(on_knockback)
feedback.vfx_requested.connect(on_vfx)
feedback.sfx_requested.connect(on_sound)
feedback.apply_hit(target_sprite, {
    "preset": feedback.HEAVY,
    "direction": attacker.global_position.direction_to(target_sprite.global_position)
}, [attacker, target_actor])
```

- apply_hit(target: CanvasItem, hit: Dictionary, participants: Array)：target必须在树内。preset为hit_preset.gd资源，默认LIGHT；direction为Vector2。participants是由宿主明确选择的Node，只临时关闭它们自身_process/_physics_process，不暂停整棵树或其自动动画子节点；宿主需把动画/状态tick等实际参与者一并列入。控制器请在_process/_physics_process里消费攻击意图，避免暂停期间_unhandled_input直接发动攻击。
- knockback_requested(target, direction, impulse)：方向归一化，impulse以宿主速度单位消费。宿主必须核对目标属于哪个角色，不对任意父节点直接赋速度。模块不控制CharacterBody2D，不计算伤害。
- vfx_requested(world_position, direction, preset)、sfx_requested(event, preset)：由宿主播放真实资源。测试宿主绘制命中特效，合成短提示音；这些表现不属于模块运行依赖。hit_applied(target, hit)可用于调试/宿主事件。
- LIGHT：45ms顿帧、100ms闪白、3.5px/150ms震屏、110击退、8测试伤害；HEAVY：85ms、160ms、7px/240ms、235击退、18测试伤害。damage只供宿主读取。数值为初始原型，手感待用户确认。
- bind_camera(camera)：明确传入Camera2D；换绑先移除自身震动贡献。跟随应修改相机position；offset是加法通道，宿主不可每帧以绝对值覆盖该通道。模块退出/取消时只撤销自身贡献，保留其它加法贡献。
- cancel_all()：恢复自身暂停前的处理标记，释放临时闪白和震屏；退出树自动调用。模块PROCESS_MODE_ALWAYS保证外部暂停时仍能清理，不擅自取消SceneTree.paused。
- 连击扩展当前暂停/闪白剩余时间，不修改共享材质。闪白结束只在目标仍持有自身overlay时恢复原material引用；外部替换的材质保留。

边界：同一参与者只由一个反馈控制器管理；不支持多个控制器互相争用处理标记，也不支持宿主在暂停期间直接改这些标记而要求模块识别其意图。自定义Shader在闪白期间临时被本模块overlay替换，结束恢复原引用；不保证叠加任意shader效果。复杂Animator/相机系统需宿主适配，未经测试不声称兼容。

验证入口：两个ModuleLab工程的main.tscn；checks.gd通过Godot输入事件执行真实键盘攻击及集成检查。无需KOKORA运行。用户实际试玩仍USER_REVIEW_PENDING。


授权：保留随模块导入的 LICENSE-*.txt/NOTICE.txt。Ev01 为 MIT；Godot 原生 API/模板为 MIT。KOKORA 薄适配层与原型仅为本地授权开发交付，未公开发布。没有新增第三方美术、字体、音效或可执行插件。导出游戏时将第三方许可证与版权声明随发行文件保留；不以本次本地验收替代最终发行授权检查。

验证：阶段4隔离工程真实导入/运行及 probe/gui_probe；新模块仍待用户手测。
