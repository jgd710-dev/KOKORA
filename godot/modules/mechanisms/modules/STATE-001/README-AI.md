# STATE-001 状态图（Godot State Charts 0.22.5）

精确身份：kokora.modules.statecharts@0.1.0-candidate.1 / STATE-001。先用 `hub_assets(list, scope=installed, assetIds=["STATE-001"], packageId="kokora.modules.statecharts", version="0.1.0-candidate.1")` 确认，用返回的 readmeAI 引用读本文。

## 1. 这是什么

一个成熟的开源状态图插件（Godot State Charts，作者 Jan Thomä，MIT 许可，版本 0.22.5），原样放在工程的 `res://addons/godot_state_charts/`，一个字都没改。它让“角色/敌人现在处于什么状态、什么事件让它换状态”变成清楚的节点结构，而不是满屏的 `if state == ...`。这个插件没有自动加载，也不改输入映射；它提供的是一组节点类型：`StateChart`、`CompoundState`、`AtomicState`、`ParallelState`、`HistoryState`、`Transition`，以及条件（Guard）。

模块导入时，**导入程序**已经替你做了两件事：把插件文件原样复制进 `addons/godot_state_charts/`，并在 `project.godot` 里启用这个插件（只加一条 `[editor_plugins]`）。这两步由确定的代码完成，**你不要自己手改 `project.godot` 里的插件项**。你只负责写用到它的脚本/场景、检查结果并如实说明。

随模块来的 `example_patrol_enemy.gd` 是一个**已经在 Godot 4.7.2 里真实跑通过**的示例：敌人“巡逻 → 发现玩家 → 追击 → 攻击 → 回巡逻”。它的位置看导入回执，别猜路径。

## 2. 核心概念（够用就行）

- 一个 `StateChart` 节点**必须正好有一个子节点**，这个子节点是一个状态（通常是 `CompoundState`）。
- `CompoundState`：里面每次只有一个子状态是活动的；用 `initial_state`（节点路径）指定开始的那个。
- `AtomicState`：最小的状态，没有子状态。
- `Transition`（转换）：放在某个状态下面，`to` 指向目标状态（节点路径），`event` 是触发它的事件名；也可以没有事件（自动转换）、带延迟或带条件。
- 事件：游戏代码调用 `chart.send_event("player_seen")`，图里在当前活动状态（及其父状态）上找带这个事件名的转换并执行。事件名拼错不会换状态（调试版会警告）。
- 状态上的信号：`state_entered`、`state_exited`、`state_processing(delta)`、`state_physics_processing(delta)`。**状态里要做的事（播动画、移动）接在这些信号上**，不要在 `_process` 里再写一遍“现在是什么状态”的判断。
- 初始状态在第一帧之后才进入（插件有意延后一帧）；**不要在 `_ready` 里发事件**，等一帧或放进信号回调里。

## 3. 做一个“巡逻 → 发现玩家 → 追击 → 攻击 → 回巡逻”的敌人

最快的办法：用示例脚本。

```gdscript
var enemy = <导入回执里 example_patrol_enemy.gd 的路径>.new()   # 用导入后真实路径，不要猜
enemy.global_position = Vector2(300, 200)
enemy.target = player            # 玩家节点（Node2D）
add_child(enemy)
enemy.attacked.connect(func(t): print("敌人攻击了 ", t.name))
```

示例里的结构（改成自己的敌人时照这个来）：

```
StateChart
└─ Root (CompoundState, 初始状态 = Patrol)
   ├─ Patrol (AtomicState)   ← 下面挂转换：事件 player_seen → Chase
   ├─ Chase  (AtomicState)   ← 转换：player_in_range → Attack；player_lost → Patrol
   └─ Attack (AtomicState)   ← 转换：player_out_of_range → Chase；player_lost → Patrol
```

- **看见玩家 / 丢失玩家 / 进入攻击范围**由游戏代码判断（示例里按距离：看见 160、丢失 240、攻击 30，丢失距离比看见距离大，避免在边界上来回抖动），判断到变化时发一次事件。状态图只负责“收到这个事件该去哪”。
- 每个状态做什么：巡逻在 `state_physics_processing` 里往返于巡逻点；追击里朝玩家移动；进入攻击状态时发出 `attacked` 信号，由游戏去扣血或播放攻击动画。
- 每次换状态都会打印 `SC_STATE Patrol/Chase/Attack`，用它证明状态真的切换过。

**与玩家检测配合**：不要让敌人每帧去“问”状态图；让检测代码（距离判断、`Area2D` 的 `body_entered`/`body_exited`、射线）在变化时发事件。例如用 `Area2D`：`body_entered` → `chart.send_event("player_seen")`，`body_exited` → `chart.send_event("player_lost")`。

**与动画配合**：在状态的 `state_entered` 里播动画，例如 `chase.state_entered.connect(func(): sprite.play("run"))`；朝向（`flip_h`）在移动那一帧按速度方向设置。动画和朝向的逻辑要放在敌人自己的节点或子节点的脚本上（见守则里“动画逻辑放在角色节点上”的规则）。KOKORA 实时交互里敌人脚本是否照常运行未验证，要在独立试玩里验证。

## 4. 用编辑器节点还是用代码

两种都行。代码建图（示例就是）好处是一份脚本就能完整复现，适合 AI 生成和检查；在场景里用节点搭图可以用编辑器侧边栏和调试器看状态，但需要插件已启用（导入程序已启用）。两种方式运行时行为一样。

## 5. 怎么证明它真的能用

写一个会真实走完整个流程的场景或脚本，用 `hub_godot_check` 的 `run` 跑，并让脚本打印 `SC_STATE …` 序列。回复里写出打印的原文（例如 `SC_STATE Patrol → Chase → Attack → Chase → Patrol`），不要只说“应该可以”。画面和手感要用 `hub_game_screenshot` 看，并如实说明哪些没验证（例如没人试玩）。

## 6. 常见失败与自救

**原则：你只负责检查和说明。** 除非导入本身失败，否则不要自己改 `project.godot` 里的插件项，也不要改 `addons/godot_state_charts/` 里任何文件。`hub_godot_check` 的返回里如果有 `pluginProblems`，那是导入代码根据收据 `.kokora/editor-plugins/STATE-001.json` 和 `project.godot` 对照出的结论，读它、照它说的做，并在回复里如实写出（它只是提示，不改变 `passed`）。

### 失败一：插件没启用
- **现象**：`pluginProblems` 里写“没有启用……找不到 res://addons/godot_state_charts/plugin.cfg”。编辑器里看不到状态图的侧边栏和调试器；**运行时代码建的状态图通常照常工作**（插件的运行时部分是普通脚本，不依赖启用），所以这种失败容易被忽略。
- **原因**：`project.godot` 的 `[editor_plugins]` 里没有这个插件，常见于被手动改过或还原。
- **怎么查**：读 `project.godot`（只读）看 `[editor_plugins]`；看 `.kokora/editor-plugins/STATE-001.json` 是否在。
- **怎么办**：不要手改。请用户重新导入 STATE-001（导入程序会补上启用项）。

### 失败二：插件文件缺失或路径不对
- **现象**：`pluginProblems` 里写“有 N 个文件缺失”；运行时 `Identifier "StateChart" not declared in the current scope`、`Could not find type "StateChart"`，或 `Parse Error` 指向 `res://addons/godot_state_charts/…`。这个插件没有自动加载，所以“自动加载路径不对”在这里不会发生；对应的情形是 `addons/godot_state_charts/` 被移动或被删，类名找不到。
- **原因**：插件的类名（`StateChart` 等）是靠 `addons/godot_state_charts/` 里的脚本注册的；文件不在，类名就不存在。刚导入或刚改过文件后，Godot 也需要重新导入一次才能认出这些类名。
- **怎么查**：用文件列表确认 `res://addons/godot_state_charts/state_chart.gd` 存在；先跑一次 `hub_godot_check` 的 `import` 模式再试。
- **怎么办**：文件缺失请用户重新导入 STATE-001（会补回缺的文件）；只是类名还没注册就先跑 `import` 模式。

### 失败三：版本不兼容
- **现象**：`pluginProblems` 里写“脚本在当前 Godot 版本下无法编译，可能是插件版本与 Godot 不兼容”；引擎原文类似 `SCRIPT ERROR: Parse Error: …`，路径指向 `res://addons/godot_state_charts/…`。
- **原因**：本模块里的插件是 0.22.5，按 Godot 4.7.2 验证（插件更新日志写明 0.22.5 修复了 Godot 4.7 的类型提示兼容问题，插件文档写要求 Godot 4.0.3 或更高）。用差得远的 Godot 版本可能出错。
- **怎么查**：看返回的 `stderr` 里有没有来自 `addons/godot_state_charts/` 的解析错误；读 `project.godot` 的 `config/features`。
- **怎么办**：不要自己降级或改插件源码。如实告诉用户“插件与当前 Godot 版本不兼容”，建议使用 4.7.2 的工程。

### 状态图自己最常见的错
- **事件发早了**：在 `_ready` 里发事件没有效果（初始状态延后一帧才进入）。等一帧，或在 `state_entered` 回调里发。
- **事件名拼错**：转换上写的 `event` 和 `send_event` 的字符串必须完全一样；拼错不会报错，只是不换状态（调试版会警告）。
- **StateChart 不是只有一个子节点**：会打印 `StateChart must have exactly one child`，整个图不工作。用代码建图时最常见的原因是**太早把 StateChart 加进场景树**：它一加进场景树就立刻检查子节点，所以要先把整棵状态树建好，最后一步才 `add_child(chart)`（示例脚本就是这样做的，这个错误也是我们自己在写示例时真实踩到的）。
- **没有指定初始状态**：`CompoundState` 要设 `initial_state`。
- **转换指错目标**：`to` 要是相对转换节点的路径，用 `转换节点.get_path_to(目标状态)` 生成，不要手写。

## 7. 许可与来源

插件：Godot State Charts 0.22.5，作者 Jan Thomä 和贡献者，MIT 许可（完整许可证文本在 `addons/godot_state_charts/LICENSE`，同时见本模块的 `LICENSE-GodotStateCharts.txt`），来源 https://github.com/derkork/godot-statecharts ，标签 v0.22.5，提交 76d226a3efac66a72aea825382b320c94808f409。只包含插件本体 `addons/godot_state_charts/`，不含仓库里的测试框架 `addons/gut` 和示例工程。KOKORA 只加了本说明、示例脚本和导入时的启用逻辑，没有修改插件源码。
