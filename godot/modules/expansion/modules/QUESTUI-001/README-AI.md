# QUESTUI-001 任务日志界面

精确来源 kokora.modules.expansion@0.1.0-stage5.2，moduleId=QUESTUI-001。通过hub_assets按ID查询，hub_reference读取返回的readmeAI，授权后hub_assets(import)导入实际文件，按返回files[].sourceRef/ref、assets[].ref映射接线。不可凭编号重新生成。导入、接线、运行分别验证。

root.manager是实际QuestManager；add_quest/add_subquest，QuestEntry.set_accepted/set_completed及条件/状态方法。root.current是示例任务；替换为宿主选中任务，_refresh更新视图。export_state/restore_state保存数组，需保留其数据类型。

Godot 4.7.2真实运行；入口module.tscn；无InputMap/Autoload/project.godot安装修改，无跨包依赖、第三方美术/字体/音频或执行插件。Godot自动扫描模块唯一命名的脚本类，导入后重新扫描。

来源 https://github.com/rubonnek/quest-manager，锁定8fe88bc8a415d0b57e32a11b6114518e6d62ff6d；实际MIT版权全文在LICENSE-Upstream.txt，必须随工程副本和发行保留。SOURCE.json列上游原始文件哈希。仅摘取运行时并命名空间隔离；本地薄适配、场景与测试图形不伪称上游完整产品。技术验证通过，用户试玩和真实模型调用NOT TESTED。
