# INV-001 原生网格背包

精确身份：kokora.modules.foundation@0.2.0-stage4.2 / INV-001。先 hub_assets(list,scope=installed,assetIds=["INV-001"],packageId="kokora.modules.foundation",version="0.2.0-stage4.2")，用返回的 readmeAI 调用 hub_reference。再由授权的 hub_assets(import) 导入；使用返回 files[].sourceRef/ref 映射和 assets[].ref，切勿照抄原始路径或凭编号重新生成。

入口：inventory_view.tscn。Godot 4.7.2 实测；无 Autoload、InputMap 或 project.godot 安装修改，无跨包依赖。文件导入≠宿主接线≠运行验收。

# INV-001 · 0.1.0-prototype.1

Godot 4.7.2原生Control背包。无Autoload/InputMap/Hub/主题工具包/插件依赖。复制本目录全部文件。item_definition.gd+items/*.tres定义物品、图标、描述、最大堆叠及可用性；SVG图标是自带测试图标。数据由inventory_model.gd拥有，inventory_view.tscn只显示与操作模型。

```gdscript
var model = preload("res://modules/INV-001/inventory_model.gd").new()
add_child(model) # _ready创建capacity个槽位
model.register_item(preload("res://modules/INV-001/items/potion.tres"))
model.add_item("potion", 4)
var view = preload("res://modules/INV-001/inventory_view.tscn").instantiate()
view.bind(model)
view.theme = preload("res://modules/INV-001/styles/neutral.tres")
$CanvasLayer.add_child(view)
model.item_used.connect(func(id, count): apply_item_effect(id, count))
```

接口：

- add_item(item_id, count) -> int：返回未接收数量；先补堆叠，再放空格。未知物品/满包不丢失物品，调用方处理余量。
- select_slot(index) -> bool：选中有效槽位；selection_changed(index)。
- use_item(index, count=1) -> bool：仅consumable物品且数量足够时扣除，发item_used(item_id,count)；药水治疗由宿主消费事件实现。当前不是带宿主拒绝回调的事务接口；有使用条件的游戏须先由宿主判定或扩展接口。
- move_item(from,to,count=-1) -> bool：移动、合并、整堆交换；同槽/空源/越界拒绝。部分堆叠不能交换不同物品。总数量守恒。
- changed：模型事务后发出；revision递增。槽位与View不保存第二份库存。
- export_state() -> Dictionary、restore_state(data) -> bool：schema=1，capacity和slots；恢复先验证完整数据再替换。定义须先注册；物品ID/数量/槽位数非法不半写入。宿主自行保存，不把存档路径写死在模块中。

鼠标：左键选中、右键使用、原生Godot拖拽整堆；拖拽payload带model实例身份及revision，跨模型、过期拖拽拒绝，取消拖拽不改数据。初版不含拆分堆叠的专用UI、手柄导航、排序、装备或网络同步。

外观修改：只替换View.theme为styles/jade.tres，或编辑neutral/jade的StyleBoxFlat、颜色、边框。图标在ItemDefinition.icon中，可换Texture2D，不改item_id/count。布局集中于inventory_view.gd的_build，改列数/间距不改变model方法。测试工程提供同一视图的Theme切换，不是两套背包逻辑。宿主A把Space保留给跳跃，因此仅在宿主内把按钮focus_mode设为NONE；游戏可自行设计键盘UI与玩法输入分工。

依赖闭包：三个视图/模型脚本、ItemDefinition脚本、两个Theme、四个物品tres及其四个SVG，以及inventory_view.tscn；均为相对引用。没有运行时JSON文件依赖。模块描述JSON/README只供阅读，不是运行资源。

验证入口：两个ModuleLab工程main.tscn；原生输入事件覆盖点击、使用、换Theme后拖拽与取消。人工交互体验USER_REVIEW_PENDING，真实AI修改NOT_TESTED。


授权：保留随模块导入的 LICENSE-*.txt/NOTICE.txt。Ev01 为 MIT；Godot 原生 API/模板为 MIT。KOKORA 薄适配层与原型仅为本地授权开发交付，未公开发布。没有新增第三方美术、字体、音效或可执行插件。导出游戏时将第三方许可证与版权声明随发行文件保留；不以本次本地验收替代最终发行授权检查。

验证：阶段4隔离工程真实导入/运行及 probe/gui_probe；新模块仍待用户手测。
