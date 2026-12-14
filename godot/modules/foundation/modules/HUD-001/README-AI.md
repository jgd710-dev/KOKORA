# HUD-001 双布局状态 HUD

精确身份：kokora.modules.foundation@0.2.0-stage4.2 / HUD-001。先 hub_assets(list,scope=installed,assetIds=["HUD-001"],packageId="kokora.modules.foundation",version="0.2.0-stage4.2")，用返回的 readmeAI 调用 hub_reference。再由授权的 hub_assets(import) 导入；使用返回 files[].sourceRef/ref 映射和 assets[].ref，切勿照抄原始路径或凭编号重新生成。

入口：bars.tscn。Godot 4.7.2 实测；无 Autoload、InputMap 或 project.godot 安装修改，无跨包依赖。文件导入≠宿主接线≠运行验收。

实例化 bars.tscn 或 portrait.tscn；load 导入映射内 hud_model.gd 并 new()，view.bind(model)。用 model.set_health(current,max)、set_energy、set_score 修改数据。布局可同时绑定同一 model；Theme/场景布局只改显示。无需每帧轮询。

授权：保留随模块导入的 LICENSE-*.txt/NOTICE.txt。Ev01 为 MIT；Godot 原生 API/模板为 MIT。KOKORA 薄适配层与原型仅为本地授权开发交付，未公开发布。没有新增第三方美术、字体、音效或可执行插件。导出游戏时将第三方许可证与版权声明随发行文件保留；不以本次本地验收替代最终发行授权检查。

验证：阶段4隔离工程真实导入/运行及 probe/gui_probe；新模块仍待用户手测。
