# LIT-001 2D 光照（Lit 1.1.7）

精确身份：kokora.modules.lit@0.1.0-candidate.1 / LIT-001。先用 `hub_assets(list, scope=installed, assetIds=["LIT-001"], packageId="kokora.modules.lit", version="0.1.0-candidate.1")` 确认，用返回的 readmeAI 引用读本文。

## 0. 先看这四条（最容易出错）

1. **默认不要用 Lit。** 只有用户明确想要强光影、大量灯光（超过大约 15 盏照到同一个物体）或软阴影时才考虑它；简单场景用 Godot 自带灯光（第 3 节）。
2. **Lit 只支持 Forward+ 渲染方式；KOKORA 新建的空白工程默认是 Compatibility（兼容模式）。** 不一致时，**不要自己改渲染设置，也不要自己手改 `project.godot`**。流程是：先问用户，用户同意后用“导入”带同意参数完成切换（第 7 节），导入程序会自己写那一个设置、先试着启动一次，失败就自动恢复。
3. **询问用户的标准话术（原话讲给用户听，不要替用户决定）**：“这个光照模块需要把工程切换到 Forward+ 渲染方式。切换后画面效果更好（光照、阴影、后期效果）；但它对显卡要求更高，显卡必须支持 Vulkan；比较老的电脑可能无法运行；将来玩你游戏的人的电脑也需要支持，否则打不开。要切换吗？”
4. **用 `hub_game_screenshot` 看 Lit 场景之前要关掉 Lit 的“启动预编译”**，否则截图会失败（见第 7 节“截图失败”），而且改之前要告诉用户。

## 1. 这是什么

Lit 是一个成熟的开源 2D 灯光插件（作者 Shawn Deprey / Fading Lantern Games，MIT 许可，版本 1.1.7），原样放在工程的 `res://addons/lit/`，一个字都没改。它是 Godot 自带 2D 灯光的“替代品”：没有“每个物体最多约 15 盏灯”的上限，有真正的软阴影，还有一组后期效果。你用的是它的节点：`LitCanvasModulate`、`LitSprite2D`、`LitAnimatedSprite2D`、`LitTileMapLayer`、`LitPointLight2D`、`LitSpotLight2D`、`LitDirectionalLight2D`、`LitPostProcess`。

模块导入时，**导入程序**已经替你做了：把插件原样复制进 `addons/lit/`；在 `project.godot` 里启用插件并登记自动加载 `LitManager`；之后 Godot 第一次导入时插件自己会往 `project.godot` 写一组 `lit_*` 的着色器全局参数。这些都能被完整回退。**你不要自己手改 `project.godot` 里的插件项**，只负责搭场景、检查和说明。

随模块来的 `lit_recipes.gd`（导入后的位置看导入回执，别猜路径）是几行就能用的帮手：`renderer_ok()`、`add_darkness()`、`add_lit_sprite()`、`add_light()`，以及自带灯光版本 `add_builtin_darkness()`、`add_builtin_light()`。

## 2. 适合什么画面

夜晚的村庄、洞穴、地牢、火把和灯笼、魔法光效、大量发光物（萤火虫、霓虹）。如果只是“让整个画面暗一点再放一两盏灯”，自带灯光就够了。

## 3. 自带灯光的正确配方（简单场景默认用这个）

Godot 自带的 `CanvasModulate` 管整体暗度，`PointLight2D` 是灯。**`PointLight2D` 必须有一张贴图才会发光**（没有贴图什么也看不到）：

```gdscript
var dark := CanvasModulate.new()
dark.color = Color(0.12, 0.12, 0.2)                 # 整体变暗
add_child(dark)
var light := PointLight2D.new()
light.texture = <一张中心亮、边缘透明的圆形渐变图>   # 用 add_builtin_light() 会替你生成
light.color = Color(1.0, 0.8, 0.5)
light.energy = 1.5
light.position = Vector2(220, 160)
light.shadow_enabled = false                          # 要阴影再打开，并给挡光物加 LightOccluder2D
add_child(light)
```
最省事：`recipes.add_builtin_darkness(self)` 加 `recipes.add_builtin_light(self, Vector2(220,160), Color(1,0.8,0.5), 1.5, 128.0)`。限制：同一个物体最多受约 15 盏灯影响，阴影比较硬。

## 4. 用 Lit：加光源、阴影、调颜色

```gdscript
var recipes = <导入回执里 lit_recipes.gd 的路径>       # 用导入后的真实路径，不要猜
if recipes.renderer_ok():                                # 不是 Forward+ 会打印 LIT_RENDERER 并返回 false
    recipes.add_darkness(self, Color(0.12, 0.12, 0.2))   # 用 Lit 的 LitCanvasModulate，不要和 CanvasModulate 一起用
    recipes.add_lit_sprite(self, texture, Vector2(320, 180), Vector2(2.6, 2.6))   # 要受光的图必须是 LitSprite2D
    recipes.add_light(self, Vector2(220, 160), Color(1.0, 0.8, 0.5), 1.6, 220.0, false)
```
- **颜色和亮度**：`LitPointLight2D` 的 `color`（颜色）、`energy`（亮度）、`range`（照多远，像素）、`falloff`（衰减）。整体暗度用 `LitCanvasModulate.color`。
- **让图受光**：普通 `Sprite2D`、`AnimatedSprite2D`、`TileMapLayer` 不会受 Lit 的光，要换成 `LitSprite2D`、`LitAnimatedSprite2D`、`LitTileMapLayer`（场景文件里就是给原节点挂上 `res://addons/lit/nodes/lit_sprite_2d.gd` 这类脚本）。**普通 Sprite2D 放在 Lit 场景里会一直是原样亮度。**
- **阴影**：灯上把 `shadow_enabled` 打开；再给“挡光的东西”加 `LightOccluder2D`（精灵上），瓦片则在 TileSet 的遮挡层里打开 SDF Collision。（**阴影这一项我没有在 4.7.2 里实测**，用了要看截图确认并如实说明。）
- **后期效果**：加一个 `LitPostProcess` 节点，再选泛光、调色、CRT 等（同样没有实测，要看截图）。
- **很多灯**：灯数没有上限，我们实测过 50 盏同时亮（见第 6 节）。

## 5. 和玩家、背景、地形配合的常见问题

- **玩家不受光**：玩家的图要用 `LitAnimatedSprite2D`（或给 `AnimatedSprite2D` 挂 Lit 的脚本）。
- **背景太亮或太暗**：背景图也要是 Lit 的受光节点，整体暗度由 `LitCanvasModulate` 统一管；不要再加一个自带的 `CanvasModulate`。
- **地形（TERRAIN-001 铺出来的 `TileMapLayer`）不受光**：把它换成 `LitTileMapLayer`，或用插件的 Project → Tools → “Make Selected Nodes Lit”（这是编辑器菜单，AI 用不了，要用就请用户点）。
- **UI 被灯光影响**：UI 放在 `CanvasLayer` 里，不要放在被调暗的世界节点下面。

## 6. 实测数据（这台机器：Intel Iris Xe 核显，Godot 4.7.2，窗口 640×360，关垂直同步，240 帧平均）

| 灯数 | 平均每帧 |
|---|---|
| 1 盏 | 约 0.8 毫秒 |
| 15 盏 | 约 1.5–2.1 毫秒 |
| 50 盏 | 约 2.9–3.3 毫秒 |

这是新一点的电脑上的数字，**旧电脑（例如 Win10 8GB 旧笔记本）会慢得多**，而且旧显卡可能根本不支持 Forward+（Vulkan）。灯多时先在目标电脑上自己跑一下。

## 7. 常见失败与自救与渲染器切换

**原则：你只负责检查和说明。** 除非导入本身失败，否则不要自己改 `project.godot` 里的插件项，也不要改 `addons/lit/` 里任何文件。`hub_godot_check` 的返回里如果有 `pluginProblems`，那是导入代码根据收据 `.kokora/editor-plugins/LIT-001.json` 和 `project.godot` 对照出的结论，读它、照它说的做，并如实写在回复里。

### 失败一：插件没启用
- **现象**：`pluginProblems` 写“没有启用……找不到 res://addons/lit/plugin.cfg”。场景里 Lit 节点报找不到类（例如 `Cannot get class 'LitPointLight2D'`），脚本里写 `LitCanvasModulate.new()` 报 `Identifier "LitCanvasModulate" not declared`，运行时报缺少 `LitManager`。
- **原因**：`project.godot` 的 `[editor_plugins]` 里没有这个插件（被手动改过或还原）。
- **怎么查**：只读 `project.godot` 看 `[editor_plugins]` 和 `[autoload]`；看 `.kokora/editor-plugins/LIT-001.json` 在不在。
- **怎么办**：不要手改。请用户重新导入 LIT-001（导入程序会补上启用项和自动加载）。

### 失败二：渲染器不对（或切换后引擎退回了 OpenGL）
- **现象**：导入时直接返回“需要用户同意……Forward+”（`RENDERER_CHANGE_CONSENT_REQUIRED`，这时什么都还没写）；或 `pluginProblems` 写“需要 Forward+ 渲染器，当前工程用的是 Compatibility”；`renderer_ok()` 打印 `LIT_RENDERER`；Lit 场景没有灯光效果。
- **原因**：KOKORA 默认空白工程是 `gl_compatibility`，Lit 只支持 Forward+。
- **怎么办（照这个顺序）**：① 用上面第 0 节第 3 条的话问用户；② 用户同意后，**重新导入 LIT-001，并设置 `confirmRendererChange: true`**；③ 导入程序会把渲染设置改成 Forward+（只改这一个设置，原值记在收据里，可以回退），然后真实启动一次检查；④ 如果返回“这台电脑不支持 Forward+（……），已经恢复成原来的样子”（`RENDERER_UNSUPPORTED`），说明这台电脑跑不了 Forward+（常见情况：没有 Vulkan，引擎悄悄退回 OpenGL，这时 Lit 不会有效果）：设置已自动恢复，**如实告诉用户**，改用第 3 节的自带灯光。用户不同意就不要导入。

### 失败三：截图里没有效果、或截图失败
- **截图失败，报 `HUB_VIEWPORT_NOT_RENDERED`**：Lit 默认在每次第一次启动时先“预编译着色器”并盖一层“Lit Shaders Precompiling”画面（实测约 30 秒）；`hub_game_screenshot` 每次都用全新的项目副本，所以每次都要重新编译，来不及截到画面。**实测做法**：在 `project.godot` 里加一段
  ```
  [lit]

  startup/precompile_shaders=false
  ```
  （Lit 自己文档里的设置）。关掉以后着色器在第一次用到时才编译，截图正常（我们用 `hub_game_screenshot` 的同一段代码实测拍到了前后对比图）。这是改一个 Lit 的工程设置：**做之前要告诉用户**，游戏正式发布前由用户决定要不要改回去（改回去启动时会有一次预编译等待）。
- **截图里没有灯光**：先确认 ① 场景里有 `LitCanvasModulate`（没有它整个画面不会变暗，灯看不出来）；② 受光的图是 `LitSprite2D` 之类，不是普通 `Sprite2D`；③ 灯的 `range` 不为 0、`energy` 不为 0、位置在图上；④ 渲染器是 Forward+。
- **整个画面全黑**：`LitCanvasModulate.color` 太暗，或灯离图太远；调亮颜色或加大 `range`。

### 其他
- 想去掉这个模块：由导入代码的“移除”流程恢复 `project.godot` 并删除 `addons/lit/`（包括插件自己写的 `lit_*` 着色器全局参数和 `[lit]` 设置），不要手工删文件。移除目前只是代码里的函数，没有界面入口。

## 8. 许可与来源

插件：Lit 1.1.7，作者 Shawn Deprey（Fading Lantern Games），MIT 许可（完整许可证文本在 `addons/lit/LICENSE`，同时见本模块的 `LICENSE-Lit.txt`），文档 https://fadinglantern.com/docs/lit ，来源是用户资源库里的压缩包 lit-1.1.7.zip（构建时逐个文件核对哈希，原样复制）。KOKORA 只加了本说明、`lit_recipes.gd` 和导入时的启用逻辑，没有修改插件源码。
