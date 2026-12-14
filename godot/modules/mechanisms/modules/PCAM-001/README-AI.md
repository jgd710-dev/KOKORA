# PCAM-001 镜头控制（Phantom Camera 0.11.0.4）

精确身份：kokora.modules.phantom-camera@0.1.0-candidate.1 / PCAM-001。先用 `hub_assets(list, scope=installed, assetIds=["PCAM-001"], packageId="kokora.modules.phantom-camera", version="0.1.0-candidate.1")` 确认，用返回的 readmeAI 引用读本文。

## 0. 先看大局（最容易出错的几件事）

1. **这个模块是“镜头的指挥官”，不是新相机。** 游戏里真正看画面的仍然是 Godot 自带的 `Camera2D`（玩家工程里已有的那个也行）。Phantom Camera 只是在这个 `Camera2D` 下面挂一个 `PhantomCameraHost`（“主机”），再放一个或几个 `PhantomCamera2D`（“虚拟镜头”：这个镜头要看哪里、放大多少、跟着谁）。**优先级（priority）最高的那个虚拟镜头说了算**，切换时 Phantom Camera 会平滑地滑过去。
2. **没有 `PhantomCameraHost`，就什么都不会改变。** 导入这个模块本身不会动玩家原来的镜头。只有你（或 `pcam_recipes.gd`）给某个 `Camera2D` 挂上 Host，这个 `Camera2D` 才归 Phantom Camera 管。
3. **一旦归它管，下面这些原来 `Camera2D` 上的设置就由 Phantom Camera 说了算（实测）：** 镜头位置、缩放（`zoom`）、`offset`、旋转、边界（`limit_*`）每一帧都会被覆盖；Host 还会**强制关掉 `position_smoothing_enabled`**（平滑跟随改由虚拟镜头的 `follow_damping` 负责），并把这个 `Camera2D` 设成 `top_level`（不再随父节点一起移动）。所以：
   - 想改缩放/位置/边界，改的是 **`PhantomCamera2D`** 的 `zoom`、`follow_offset`、`limit_*`，**不要再去改 `Camera2D` 本身**（脚本里写 `camera.zoom = …`、`camera.position = …` 会被下一帧盖掉）；
   - 玩家脚本里如果自己在移动镜头（例如 `camera.global_position = player.global_position`），要去掉，否则两边互相打架，画面抖动；
   - 同一个 `Camera2D` 下只用第一个 Host，不要放两个。
4. **本模块只做 2D 用法。** 插件里也带 3D 的节点，但这里没有验证 3D，不要用。插件里的 C# 脚本（.cs）在 KOKORA 的 GDScript 工程里不会被用到。
5. **原样放在 `res://addons/phantom_camera/`**（一个字节都没改，许可文件在 `addons/phantom_camera/LICENSE`）。**不要改里面的任何文件**，也不要手改 `project.godot` 里的插件项；导入程序已经启用了插件并登记了自动加载 `PhantomCameraManager`（没有它 Host 会报错）。

## 1. 常见用法（三个现成配方）

先读导入回执找到 `pcam_recipes.gd` 的真实路径（不要猜），再这样用（**这些写法在 Godot 4.7.2 里实测过**）：

```gdscript
const R = preload("<导入回执里 pcam_recipes.gd 的路径>")   # 用真实路径
var cam: Camera2D      # 游戏里已有的 Camera2D（没有就新建一个，加到场景里）
var player: Node2D

# ① 跟随玩家（平滑跟随，保持镜头原有缩放）
var follow = R.follow_player(self, cam, player, Vector2.ZERO, true, cam.zoom)

# ② 切换房间镜头：先建好房间镜头（固定在某个位置、某个缩放），进房间时切过去，出房间时切回来
var room = R.add_room_camera(self, Vector2(1200, 600), Vector2(1.0, 1.0), 0, 0.6)
R.switch_to(room, [follow])     # 进房间：滑到 room
R.switch_to(follow, [room])     # 出房间：滑回玩家

# ③ 屏幕抖动（受击、爆炸）：振幅像素、持续秒数
R.shake(self, follow, 10.0, 0.35)

# ④ 限制镜头别拍到关卡外面：用关卡的像素范围
R.set_limits(follow, Rect2i(0, 0, 3200, 1800))
```
- `follow_player` 里 `damping`（第 5 个参数）为 `true` 时镜头会稍微“慢半拍”跟上（手感更自然），为 `false` 时贴死在目标上；截图时想拍到稳定的画面请用 `false`。
- 这些函数创建的虚拟镜头默认**不做“加载时从 (0,0) 滑过来”的动画**（`tween_on_load = false`），避免一进场景镜头从左上角飞过来。
- 想要别的跟随方式（只在离开“死区”时才跟、跟多个目标自动缩放、沿路径走）见插件自己的文档 https://phantom-camera.dev ，对应 `PhantomCamera2D.follow_mode`（`FRAMED`、`GROUP`、`PATH`）；这些**没有在本模块里实测**，用了要看截图并如实说明。

## 2. 和 KOKORA 的“实时互动 / 创作游览镜头”的关系与已知风险

KOKORA 的创作游览（实时互动里的“创作模式”）自己带一个 `KokoraViewCamera`：进入创作模式时它把**游戏当前镜头**记下来，换成自己的镜头（可以平移、缩放、点选），回到“操作角色”时再把原镜头切回来。读代码并**用产品自己的游览代码（viewer.gd）在带 Phantom Camera 的工程里实测过**：

| 情况 | 结论（实测） |
|---|---|
| 游览启动方式 | 游览用的是启动脚本，自动加载 `PhantomCameraManager` 仍然存在，Host 正常工作 |
| 进入创作模式 | 游览镜头成为当前镜头；游戏的 `Camera2D`（受 Phantom Camera 管）没被碰 |
| 创作模式里平移、缩放 | 游览镜头自己动；Phantom Camera 不会把它拖回去（它只管有 Host 的那个 `Camera2D`） |
| 回到操作角色 | 原 `Camera2D` 重新成为当前镜头，位置和缩放保持（跟随位置没丢） |
| 实时互动窗口本身 | 它只是把游戏窗口嵌进软件里、转发鼠标键盘，不碰游戏里的镜头 |

**仍然存在的风险（没法在没有界面的环境里完全验证，诚实写在这里）：**
1. 创作模式下游戏世界没有整体暂停，只是把玩家冻住；Phantom Camera 在后台继续算（看不见，因为当前镜头是游览镜头）。如果当时场景里还有别的东西在触发抖动或切换镜头，回到操作角色时可能看到镜头正在滑动或已经抖完——这是正常的。
2. 创作模式里如果用户拖动了“被跟随的玩家”，回到操作角色后镜头会从新位置继续跟随。
3. 游览镜头和游戏镜头同时存在，**请不要在创作模式下再去切虚拟镜头的优先级**（那样改的是看不见的那个镜头，用户会以为没有效果）。
4. 创作游览里“点选对象”只对有碰撞形状的节点有效；`PhantomCamera2D` 本身没有碰撞，点不到，也不应该点到。

**请用户在界面里手动确认一次（5 分钟）：** ① 打开有跟随镜头的游戏，用键盘走动，看镜头是否跟着人；② 点“创作”，用中键/右键拖动画面、滚轮缩放，确认画面能自由移动、人物不会被拉走；③ 点“回到操作角色”，确认镜头回到人物身上、缩放和之前一样；④ 重复一两次来回切换，确认没有闪屏或镜头跳到奇怪的位置。有任何一步不对，请把现象（哪一步、看到什么）告诉用户并如实记录，不要自己改插件。

## 3. 其他注意事项

- **编辑器里的更新检查（已由导入程序关掉）**：这个插件在 **Godot 编辑器**里每次打开工程都会去 GitHub（api.github.com，查它的发布列表）看有没有新版本。我们在真实环境里量过：不关掉时，无头编辑器导入那一步确实会向 GitHub 的服务器发起连接；关掉以后同样的导入没有任何对外连接（证据：`tools/testing/plugin-network-probe.mjs`）。所以导入这个模块时，导入程序会在 `project.godot` 里写一项插件自己的设置 `[phantom_camera]` 的 `updater/updater_mode=0`（“关闭更新检查”）；如果用户工程里本来就写了这一项，保持用户的值。**不要把它改回去，也不要点编辑器里的“下载更新”**（会覆盖插件文件，脱离本模块验证过的版本）。玩游戏时（不是编辑器）插件本来就不联网，也量过。
- **`[phantom_camera]` 设置**：`project.godot` 里的 `[phantom_camera]` 一节是导入程序写的（上面的关闭更新检查）和插件自己可能写的，移除模块时会一并清理。
- **性能**：我们没有测量大量虚拟镜头的开销；旧电脑上请先试跑。

## 4. 常见失败与自救

**原则：你只负责检查和说明；不要改 `addons/phantom_camera/` 里的文件，也不要手改 `project.godot` 的插件项。** `hub_godot_check` 返回里的 `pluginProblems` 是导入代码对照收据和 `project.godot` 得出的结论，读它、照它说的做，并如实写在回复里。

### 失败一：插件没启用 / 自动加载丢了
- **现象**：`pluginProblems` 写“插件 phantom_camera 没有启用”或“自动加载 PhantomCameraManager 缺失”；运行时报找不到 `PhantomCameraManager`（Host 一进场景就会报），或脚本里写 `PhantomCamera2D.new()` 报 `not declared`。
- **怎么办**：请用户重新导入 PCAM-001，导入程序会补上启用项和自动加载。不要手改。

### 失败二：镜头不动 / 不跟随
- 检查顺序：① 这个 `Camera2D` 下面有没有 `PhantomCameraHost`（没有就不归 Phantom Camera 管）；② 场景里有没有 `PhantomCamera2D`，它的 `follow_mode` 不是 `NONE`，`follow_target` 指向了真实存在的节点；③ 有几个虚拟镜头时，`priority` 最高的才生效（用 `switch_to` 设置）；④ 这个 `Camera2D` 是不是当前镜头（`enabled`，场景里没有另一个 `Camera2D` 抢着 `make_current()`）。

### 失败三：镜头抖动、闪烁
- 多半是玩家脚本也在移动同一个 `Camera2D`，或同时有第二个 Host；删掉玩家脚本里改镜头位置/缩放的代码。目标是物理角色（`CharacterBody2D`）时，插件会自动按物理帧跟随；移动目标的位置如果在 `_process` 里频繁瞬移，镜头会显得抖，可开启虚拟镜头的 `follow_damping`。

### 失败四：缩放/边界不起作用
- 因为你改的是 `Camera2D.zoom` 或 `Camera2D.limit_*`，被 Phantom Camera 覆盖了。改 `PhantomCamera2D.zoom` 和它的 `limit_*`（或用 `set_limits`）。

### 失败五：抖动（shake）没效果
- 虚拟镜头和抖动发射器的“噪声层”要有重叠；`R.shake` 已把两边都设成第 1 层。自己搭的话两边都要勾上同一层。振幅太小（几个像素）在高分辨率下看不出来。

### 失败六：截图里镜头位置不对
- 开启了 `follow_damping` 时，刚进场景几帧镜头还在滑向目标；截图场景请用 `damping=false`，或先等一会儿再截图。

### 其他
- 想去掉这个模块：由导入代码的“移除”流程恢复 `project.godot` 并删除 `addons/phantom_camera/`，不要手工删文件。移除目前只是代码里的函数，没有界面入口。

## 5. 许可与来源

插件：Phantom Camera 0.11.0.4，作者 Marcus Skov，MIT 许可（完整许可证文本在 `addons/phantom_camera/LICENSE`，同时见本模块的 `LICENSE-PhantomCamera.txt`），文档 https://phantom-camera.dev 。来源是用户资源库里的压缩包 phantom-camera-0.11.0.4.zip（只用这个已发布版本，不用 main 分支；构建时逐个文件核对哈希，原样复制）。KOKORA 只加了本说明、`pcam_recipes.gd` 和导入时的启用逻辑，没有修改插件源码。
