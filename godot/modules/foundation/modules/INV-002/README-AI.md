# INV-002 背包与装备布局

精确身份：kokora.modules.foundation@0.2.0-stage4.2 / INV-002。先 hub_assets(list,scope=installed,assetIds=["INV-002"],packageId="kokora.modules.foundation",version="0.2.0-stage4.2")，用返回的 readmeAI 调用 hub_reference。再由授权的 hub_assets(import) 导入；使用返回 files[].sourceRef/ref 映射和 assets[].ref，切勿照抄原始路径或凭编号重新生成。

入口：equipment_view.tscn。Godot 4.7.2 实测；无 Autoload、InputMap 或 project.godot 安装修改，无跨包依赖。文件导入≠宿主接线≠运行验收。

必须 new equipment_model.gd 并 add_child，register_item 必要 .tres，再实例化 equipment_view.tscn 后 bind(model)。12背包格+索引12武器+13护甲；sword/armor 测试物品各单件。move_item 与原生拖拽共用核心；装备限制拒绝不匹配物品，equipment_stats()返回attack/defense，equipment_changed发出属性变化。export_state/restore_state保存所有槽。样式在 styles/*.tres；不要改库存数据完成换色。底层 item_definition/inventory_model/view/slot 与已验收 INV-001 一致，仅扩展装备槽域。

授权：保留随模块导入的 LICENSE-*.txt/NOTICE.txt。Ev01 为 MIT；Godot 原生 API/模板为 MIT。KOKORA 薄适配层与原型仅为本地授权开发交付，未公开发布。没有新增第三方美术、字体、音效或可执行插件。导出游戏时将第三方许可证与版权声明随发行文件保留；不以本次本地验收替代最终发行授权检查。

验证：阶段4隔离工程真实导入/运行及 probe/gui_probe；新模块仍待用户手测。
