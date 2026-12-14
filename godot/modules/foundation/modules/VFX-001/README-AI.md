# VFX-001 一次性特效播放

精确身份：kokora.modules.foundation@0.2.0-stage4.2 / VFX-001。先 hub_assets(list,scope=installed,assetIds=["VFX-001"],packageId="kokora.modules.foundation",version="0.2.0-stage4.2")，用返回的 readmeAI 调用 hub_reference。再由授权的 hub_assets(import) 导入；使用返回 files[].sourceRef/ref 映射和 assets[].ref，切勿照抄原始路径或凭编号重新生成。

入口：emitter.tscn。Godot 4.7.2 实测；无 Autoload、InputMap 或 project.godot 安装修改，无跨包依赖。文件导入≠宿主接线≠运行验收。

实例化 emitter.tscn。play_effect(PackedScene,global_position,angle=0,timeout=2) 仅接受 CPUParticles2D/GPUParticles2D 或非循环 AnimatedSprite2D；例如 burst.tscn。connect COMBAT.vfx_requested 到此方法由宿主完成。max_active 默认24，结束、超时、外部移除或 cancel_all 清理。暂停/切场景前显式 cancel_all；不管理素材库音频或全局时间。

授权：保留随模块导入的 LICENSE-*.txt/NOTICE.txt。Ev01 为 MIT；Godot 原生 API/模板为 MIT。KOKORA 薄适配层与原型仅为本地授权开发交付，未公开发布。没有新增第三方美术、字体、音效或可执行插件。导出游戏时将第三方许可证与版权声明随发行文件保留；不以本次本地验收替代最终发行授权检查。

验证：阶段4隔离工程真实导入/运行及 probe/gui_probe；新模块仍待用户手测。
