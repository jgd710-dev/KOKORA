# SAVE-001 本地分槽存档

精确来源 kokora.modules.expansion@0.1.0-stage5.2，moduleId=SAVE-001。通过hub_assets按ID查询，hub_reference读取返回的readmeAI，授权后hub_assets(import)导入实际文件，按返回files[].sourceRef/ref、assets[].ref映射接线。不可凭编号重新生成。导入、接线、运行分别验证。

运行核心SaveManager.gd作为Node.new()并add_child即可，无需Autoload。save_slot(slot_id,state,summary)/load_slot/list_slots/has_save。module.tscn提供计数存取示例。user://kokora_modules/save001隔离本模块数据。仅保存JSON兼容类型，向量用SaveUtils转换。先写同目录tmp并flush，再由Windows原生rename替换现有文件，不预先删除旧文件。Godot4.7.2进程中断前替换故障注入验证旧存档可读；这不是断电或介质故障保证。无效包装/未来版本拒绝加载。state与meta不是跨文件事务。持久节点ID是场景路径，改名/移动后不自动迁移。

Godot 4.7.2真实运行；入口module.tscn；无InputMap/Autoload/project.godot安装修改，无跨包依赖、第三方美术/字体/音频或执行插件。Godot自动扫描模块唯一命名的脚本类，导入后重新扫描。

来源 https://github.com/CodingQuests/godot-save-system，锁定bbc37a07e73291b715e004e5ff0946f08a5ea59d；实际MIT版权全文在LICENSE-Upstream.txt，必须随工程副本和发行保留。SOURCE.json列上游原始文件哈希。仅摘取运行时并命名空间隔离；本地薄适配、场景与测试图形不伪称上游完整产品。技术验证通过，用户试玩和真实模型调用NOT TESTED。
