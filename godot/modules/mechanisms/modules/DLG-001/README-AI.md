# DLG-001 对话系统（Dialogue Manager 4.2.0）

精确身份：kokora.modules.dialogue@0.1.0-candidate.1 / DLG-001。先用 `hub_assets(list, scope=installed, assetIds=["DLG-001"], packageId="kokora.modules.dialogue", version="0.1.0-candidate.1")` 确认，用返回的 readmeAI 引用读本文。

## 1. 这是什么

一个成熟的开源对话插件（Dialogue Manager，作者 Nathan Hoad，MIT 许可，版本 4.2.0），原样放在工程的 `res://addons/dialogue_manager/`，一个字都没改。你用它做：分支对话、选项、条件、变量、让对话去改游戏状态。对话写在 `.dialogue` 文本文件里，不用写一堆 GDScript。

模块导入时，**导入程序**已经替你做了两件事：把插件文件原样复制进 `addons/dialogue_manager/`；在 `project.godot` 里启用这个插件并登记自动加载 `DialogueManager`。这两步由确定的代码完成，**你不要自己手改 `project.godot` 里的插件项**。你只负责写 `.dialogue`、写触发对话的脚本、检查结果并如实说明。

随模块来的还有一个小帮手脚本 `dialogue_helper.gd`（导入后的位置看导入回执，别猜路径）：它会把一段对话从头走完并打印每一行，方便你在无头运行里证明对话真的跑通。

## 2. 写 `.dialogue` 文件

把文件放在你自己的目录里，例如 `res://dialogue/village.dialogue`（文件名用英文，内容可以是中文）。最小例子：

```
~ start
老村长: 你终于来了。
老村长: 想先了解什么？
- 村子的来历 => history
- 附近的危险 => danger
- 不用了，再见 => END

~ history
老村长: 这里原来是一片荒地。
=> start

~ danger
老村长: 北边的树林最好别去。
=> END
```

要点（以插件 4.2.0 自带文档为准）：
- `~ 名字` 是一个起点（插件文档里叫 cue），名字不带空格；默认从 `start` 开始。
- `角色名: 话` 是一句台词；不写角色名就是旁白。
- `- 选项文字` 是一个选项；后面可以缩进写这个选项之后的台词，或用 `=> 起点名` 直接跳转。
- `=> 起点名` 跳到另一个起点；`=> END` 结束对话。
- 条件：`if 表达式` / `elif` / `else`，下面缩进写台词。选项也可以带条件：`- 买药水 [if gold >= 10 /]`（条件放在跳转前面）。
- 变量：台词里写 `{{变量}}` 会换成它的值，例如 `你有 {{gold}} 枚金币。`
- 改状态：一行以 `$>` 开头，例如 `$> gold -= 10`。
- 随机一句：几行都以 `%` 开头，会随机说其中一句。

## 3. 怎么触发对话

两种，按需要选：

**A. 用插件自带的示例气泡（最快，适合先看到效果）**
```gdscript
var resource = load("res://dialogue/village.dialogue")
DialogueManager.show_dialogue_balloon(resource, "start")
```
`DialogueManager` 是自动加载，在任何脚本里都能直接用。示例气泡的外观和中文字体取决于工程的默认字体；要换样式，用插件菜单“Project → Tools → Create copy of example dialogue balloon”复制一份再改。**中文是否显示正常要截图确认**，本模块没有替你验证中文字体。

**B. 自己取每一行（自己做对话框、或要在无头运行里检查）**
```gdscript
var resource = load("res://dialogue/village.dialogue")
var line = await DialogueManager.get_next_dialogue_line(resource, "start")
# line.character 是说话人，line.text 是话，line.responses 是选项列表
# 下一句：await DialogueManager.get_next_dialogue_line(resource, line.next_id)
# 选了某个选项：用 line.responses[i].next_id 作为下一次的起点
```
返回 `null` 就是对话结束。

**用随模块来的帮手脚本走完一段对话并打印（推荐用来验证）**
```gdscript
var helper = <导入回执里 dialogue_helper.gd 的路径>.new()   # 用导入后真实路径，不要猜
add_child(helper)
await helper.play(load("res://dialogue/village.dialogue"), "start", 0)
```
会打印 `DLG_LINE 角色: 话`、`DLG_CHOICE 序号 选项`、最后 `DLG_END`。出错时打印 `DLG_ERROR ...`（原因写在后面）。

## 4. 与背包、状态栏等模块配合

对话里能改的是“你传给它的对象”。把背包模型、状态栏模型放进 `extra_game_states` 数组，台词里就能直接用名字调用它们的方法（名字取决于你放进字典的键）：

```gdscript
# 假设 inventory_model 是 INV-001 的 inventory_model.gd 实例，hud_model 是 HUD-001 的 hud_model.gd 实例
DialogueManager.show_dialogue_balloon(load("res://dialogue/shop.dialogue"), "start", [{"inventory": inventory_model, "hud": hud_model}])
```
```
~ start
商人: 这瓶药水送你。
$> inventory.add_item("potion", 1)
$> hud.set_health(80, 100)
=> END
```
`add_item(物品ID, 数量)` 返回放不下的数量；物品要先 `register_item` 注册。以上两个方法名以各自模块的 README-AI 为准，用之前先去读。对话本身不保存状态：游戏状态始终在你的游戏里。

## 5. 怎么证明它真的能用

写好后，用 `hub_godot_check` 的 `run` 跑一个会走完对话的场景，并让脚本打印 `DLG_LINE`、`DLG_END`。回复里写出打印的几行原文，不要只说“应该可以”。看画面（气泡、字体、按键）要用 `hub_game_screenshot`，并如实说明哪些没验证（例如没人试玩）。

## 6. 常见失败与自救

**原则：你只负责检查和说明。** 除非导入本身失败，否则不要自己改 `project.godot` 里的插件项，也不要改 `addons/dialogue_manager/` 里任何文件。`hub_godot_check` 的返回里如果有 `pluginProblems`，那是导入代码根据收据 `.kokora/editor-plugins/DLG-001.json` 和 `project.godot` 对照出的结论，读它、照它说的做，并在回复里如实写出（它只是提示，不改变 `passed`）。下面三种是真实 Godot 4.7.2 下实测出现过的情况，现象里的英文是引擎原文。

### 失败一：插件没启用
- **现象**：`pluginProblems` 里写“没有启用……找不到 res://addons/dialogue_manager/plugin.cfg”。运行时：`Failed loading resource: res://dialogue/xxx.dialogue`、`Cannot open file 'res://.godot/imported/xxx.dialogue-….tres'`、`Assertion failed: No dialogue resource provided`。导入模式反而可能显示通过，因为这时对话文件只是没被当成对话资源。
- **原因**：`project.godot` 的 `[editor_plugins]` 里没有 `res://addons/dialogue_manager/plugin.cfg`，插件没启用，`.dialogue` 的导入器没有注册；常见于 `project.godot` 被手动改过或被还原。
- **怎么查**：读 `project.godot`（只读），看 `[editor_plugins]` 的 `enabled=`；看 `.kokora/editor-plugins/DLG-001.json` 是否在。
- **怎么办**：不要手改。请用户重新导入 DLG-001（导入程序会补上启用项，实测补回后运行正常）；在回复里写明“插件未启用，已请用户重新导入”。

### 失败二：自动加载路径不对
- **现象**：`pluginProblems` 里写“自动加载 DialogueManager 路径不对（现在是…，应为…）”或“缺失”。运行时：`Failed to instantiate an autoload, can't load from path: res://addons/dialogue_manager/…`、`Compile Error: Failed to compile depended scripts`、`Invalid call. Nonexistent function 'get_next_dialogue_line' in base 'Nil'`；帮手脚本打印 `DLG_ERROR autoload DialogueManager is missing`。
- **原因**：`[autoload]` 里的 `DialogueManager="*res://addons/dialogue_manager/dialogue_manager.gd"` 缺失，或路径被改，或 `addons/dialogue_manager/` 里的文件被移动、被删。
- **怎么查**：读 `project.godot` 的 `[autoload]`，对照 `pluginProblems` 给出的“现在是/应为”；用文件列表确认 `res://addons/dialogue_manager/dialogue_manager.gd` 存在。
- **怎么办**：不要手改。请用户重新导入 DLG-001：导入程序会把它自己登记过的自动加载改回正确路径、补回缺失文件（实测补回后运行正常）。如果是别的东西占用了 `DialogueManager` 这个名字，导入会拒绝并报冲突，这时如实告诉用户。

### 失败三：版本不兼容
- **现象**：`pluginProblems` 里写“脚本在当前 Godot 版本下无法编译，可能是插件版本与 Godot 不兼容”。引擎原文类似：`SCRIPT ERROR: Parse Error: Could not find type "…" in the current scope.`，指向 `res://addons/dialogue_manager/…`，接着 `Failed to create an autoload, script '…' is not compiling.`。
- **原因**：本模块里的插件是 4.2.0，按 Godot 4.7.2 验证；Godot 版本差得远时，插件里用到的类或 API 在引擎里不存在。
- **怎么查**：看返回的 `stderr` 里是否有来自 `addons/dialogue_manager/` 的 `Parse Error`；读 `project.godot` 的 `config/features` 看工程的引擎版本。
- **怎么办**：不要自己降级或改插件源码（`pluginProblems` 还会报“文件被改动”，说明已经改过了）。如实告诉用户“插件与当前 Godot 版本不兼容”，建议使用 4.7.2 的工程，或等待适配的模块版本。

### 其他提示
- 改了 `.dialogue` 文件后，Godot 需要重新导入才会生效；`hub_godot_check` 的 `import` 模式就是做这件事。
- 对话文件里有语法错误时，导入或运行日志会指出行号；改对话文件本身即可，不要碰插件。
- 想去掉这个模块：由导入代码的“移除”流程恢复 `project.godot` 并删除 `addons/dialogue_manager/`，不要手工删文件。

## 7. 许可与来源

插件：Dialogue Manager 4.2.0，作者 Nathan Hoad，MIT 许可（完整许可证文本在 `addons/dialogue_manager/LICENSE`，同时见本模块的 `LICENSE-DialogueManager.txt`），来源 https://github.com/nathanhoad/godot_dialogue_manager ，标签 v4.2.0，提交 bbf9d2a5f6a9eaa276310eea8b1379a936239d2e。KOKORA 只加了本说明、帮手脚本和导入时的启用逻辑，没有修改插件源码。

## 8. 联网行为（只告知，不处理）

- 用 Godot 编辑器打开工程，或导入本模块时，插件会向 GitHub 查询一次有没有新版本（公开请求，不带账号、密钥和工程内容）。
- 运行游戏时不联网。
- **不要替用户点击“下载更新”**（会覆盖插件文件），也**不要尝试修改插件文件或写 user:// 配置来关闭它**。
