# CTRL-002 俯视角角色控制器

精确身份：kokora.modules.foundation@0.2.0-stage4.2 / CTRL-002。先 hub_assets(list,scope=installed,assetIds=["CTRL-002"],packageId="kokora.modules.foundation",version="0.2.0-stage4.2")，用返回的 readmeAI 调用 hub_reference。再由授权的 hub_assets(import) 导入；使用返回 files[].sourceRef/ref 映射和 assets[].ref，切勿照抄原始路径或凭编号重新生成。

入口：controller.tscn。Godot 4.7.2 实测；无 Autoload、InputMap 或 project.godot 安装修改，无跨包依赖。文件导入≠宿主接线≠运行验收。

实例化 controller.tscn。默认 ui_left/right/up/down；read_input=false 后用 set_input_vector(Vector2) 驱动。apply_knockback(direction,strength) 接受 COMBAT 宿主接线；默认独立摩擦衰减。相机由宿主显式接入。

授权：保留随模块导入的 LICENSE-*.txt/NOTICE.txt。Ev01 为 MIT；Godot 原生 API/模板为 MIT。KOKORA 薄适配层与原型仅为本地授权开发交付，未公开发布。没有新增第三方美术、字体、音效或可执行插件。导出游戏时将第三方许可证与版权声明随发行文件保留；不以本次本地验收替代最终发行授权检查。

验证：阶段4隔离工程真实导入/运行及 probe/gui_probe；新模块仍待用户手测。
