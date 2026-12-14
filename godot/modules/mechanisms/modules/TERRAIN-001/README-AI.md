# TERRAIN-001 地形自动铺砖

精确身份：kokora.modules.terrain@0.1.0-candidate.1 / TERRAIN-001。先用 `hub_assets(list, scope=installed, assetIds=["TERRAIN-001"], packageId="kokora.modules.terrain", version="0.1.0-candidate.1")` 确认，用返回的 readmeAI 引用读本文。

## 1. 这是什么，为什么要用

做地面、平台、草地、泥地，**用 Godot 自带的 `TileMapLayer` + `TileSet` 地形**，不要用大块 `Polygon2D`、`ColorRect` 或脚本里 `draw_rect` 拼。原因：

- 色块只有一种颜色，玩家看到的是一整片灰绿；贴图的纹理、边角、过渡才是“游戏的样子”。KOKORA 的检查会把没有贴图的大色块当作占位提醒你。
- 用地形铺砖，边缘、拐角、悬空的一端会**自动选对的图块**；用多边形你要自己算每条边。
- 碰撞、层级、镜头和导出都按瓦片来，改一块地形不用重画。
- 建 TileSet 一直是最麻烦的一步（地形集、图块、邻居位）。本模块的脚本把这一步变成一行：`make_tileset(...)`。

这个模块**没有插件**，不改 `project.godot`，没有自动加载。它只是一个辅助脚本 `terrain_tools.gd`（导入后的位置看导入回执，别猜路径），里面是 `static` 函数，用 `preload`/`load` 取得脚本后直接调用。

## 2. 三步用法

```gdscript
var tools = <导入回执里 terrain_tools.gd 的路径>            # 用导入后的真实路径加载这个脚本，不要猜
var atlas: Texture2D = <你的图集图片>                        # 已被 Godot 导入的 PNG；素材库里的草地/泥地图块
var tileset = tools.make_tileset(atlas, Vector2i(16, 16), "sides16")   # 图集按 16x16 切格
var layer := TileMapLayer.new()                              # 或场景里已有的 TileMapLayer 节点
layer.tile_set = tileset                                     # 必须先给 tile_set，再铺
add_child(layer)
tools.paint_rect(layer, Rect2i(0, 10, 20, 3))                # 左上角(0,10)，20 格宽 3 格高的地面，边缘自动连接
```

### 图集的两种排法（layout）

- **`"sides16"`（会自动连接边缘）**：4×4 格、共 16 个图块的图集。第 `x` 列第 `y` 行的图块表示“哪些边连着同类地面”，编号 `n = y*4 + x`：上边连着 +1，右边 +2，下边 +4，左边 +8。例如编号 15（第 3 列第 3 行）四边都连着，是中间的内部块；编号 6（第 2 列第 1 行）= 右 + 下，是地块的左上角；编号 0（左上第一块）四边都不连，是孤立的一格。图集图片的格子大小要和 `tile_size` 一致。
- **`"fill"`（单纯重复铺满）**：图集里每个图块都是完整的地面，随机变化，不处理边缘。适合俯视角的大片草地/泥地，或者没有边角图的素材。素材包里只有一张重复贴图（如 `ground_repeat.png`）时就用它，`tile_size` 填一个图块的大小。
- 素材的排法不是这两种时（例如 47 格的“混合”图集）：先用 `make_tileset(..., "fill")` 或在 Godot 里手工配地形；不要硬套 `sides16`，不然边缘会错。

## 3. 两种常见画法

**平台跳跃的地面和平台**
```gdscript
tools.paint_rect(layer, Rect2i(0, 12, 40, 4))      # 一整块 40 宽、4 厚的地面（上面是草，下面是泥）
tools.paint_strip(layer, 8, 14, 8)                 # 一块从第 8 列到第 14 列、在第 8 行的单层平台
```
单层平台两端会自动用“只连一边”的图块，中间用“左右相连”的图块。再把 `layer` 的 `TileSet` 加一个物理层并给图块画碰撞（Godot 编辑器的 TileSet 面板里做，或脚本里设 `tile_set.add_physics_layer()` 并给图块加多边形），这是另外一步。

**俯视角的地面**
```gdscript
tools.paint_rect(layer, Rect2i(-10, -6, 20, 12))   # 大片草地
tools.paint_rect(layer, Rect2i(0, 0, 8, 3))        # 在草地上再铺一块泥地：用第二个 TileMapLayer，换成泥地的 TileSet
```
不同地面（草/泥/水）用**不同的 `TileMapLayer`（每层一个 TileSet）**叠着画，最简单也最不容易出错。

两次 `paint_rect` 相邻时，接缝处的图块会自动重算连接；想去掉一块用 `erase_rect(layer, rect)`，周围会自动重新连接。

## 4. 怎么检查铺对了（要打印出来给用户看）

```gdscript
tools.print_grid(layer, Rect2i(0, 10, 20, 3))      # 打印 TERRAIN_GRID 行：每格的连接编号（十六进制），"." 是空
```
例如 4 宽 3 高的地块应该是：
```
6 e e c
7 f f d
3 b b 9
```
（编号按十六进制打印：a=10、b=11、c=12、d=13、e=14、f=15。左上 6、上边 e、右上 c，左边 7、中间 f、右边 d，左下 3、下边 b、右下 9。这就是本模块在 Godot 4.7.2 里实测的结果。一层的平台是 `2 a a a 8`：左端只连右边，中间左右相连，右端只连左边。）把打印的原文写进回复；看画面再用 `hub_game_screenshot`。

## 5. 常见失败与自救

- **铺了但什么也没显示**：`layer.tile_set` 是空的，或者图集图片没被导入（`atlas` 是 null）。先跑一次 `hub_godot_check` 的 `import` 模式；看有没有 `TERRAIN_ATLAS_MISSING`、`TERRAIN_NO_TILESET` 报错。
- **`TERRAIN_LAYOUT_MISMATCH`**：用了 `"sides16"`，但图集不是 4×4 个图块，或者 `tile_size` 和图集格子大小不一致。数一下图集有几格；格子大小改对，或换成 `"fill"`。
- **边缘不对、图块乱**：图集的排法不是 `sides16` 约定的顺序。不要手改编号规则去凑；换 `"fill"`，或在 Godot 里手工配地形。
- **整片只有一种图块、没有边角**：用了 `"fill"`（本来就没有边角），要边角请用 `"sides16"` 排法的图集。
- **`set_cells_terrain_connect` 没效果**：`terrain_set`/`terrain` 编号不对（`make_tileset` 建的是地形集 0、地形 0，默认就对）；或者格子坐标不在你以为的位置（`TileMapLayer` 的坐标是格子，不是像素；像素位置用 `layer.map_to_local(cell)` 换算）。
- **报 `TileMap` 已弃用**：Godot 4.7 里 `TileMap` 节点已弃用，用 `TileMapLayer`（本模块只支持 `TileMapLayer`）。
- **图片边缘有缝或发糊**：图集导入设置里把过滤改成“最近”（像素画）；这是图片导入问题，不是地形问题。
- **想替换为纯色占位**：不要。真没有合适图集时，用 `"fill"` 配一张单格贴图，并在回复里说明“暂用重复贴图，缺少边角图”。

## 6. 与其他部分配合

- **玩家和碰撞**：玩家用 `CharacterBody2D`，地面碰撞放在 TileSet 的物理层上（见上）。`TileMapLayer` 的 `collision_enabled` 保持开。
- **背景素材**：背景放在更靠后的 `CanvasLayer` 或 `ParallaxBackground` 里，地面层在它前面；背景要覆盖到世界边界之外。
- **相机**：`Camera2D` 的限位（`limit_left/right/bottom`）按地面范围设，别让相机看到地面以外的空白。
- 本模块不负责 `Polygon2D` 的替换以外的任何事；场景布局、镜头、UI 看通用 Skill `scene-layout-camera-ui` 和 `platformer-level-visual`。

## 7. 来源

KOKORA 自己写的辅助脚本，只用 Godot 自带的 `TileSet`、`TileSetAtlasSource`、`TileData`、`TileMapLayer.set_cells_terrain_connect` 等接口，没有任何第三方代码。
