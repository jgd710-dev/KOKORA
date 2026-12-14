# STAT-001 角色属性面板

精确来源 kokora.modules.expansion@0.1.0-stage5.2，moduleId=STAT-001。通过hub_assets按ID查询，hub_reference读取返回的readmeAI，授权后hub_assets(import)导入实际文件，按返回files[].sourceRef/ref、assets[].ref映射接线。不可凭编号重新生成。导入、接线、运行分别验证。

root.stats是实际StatsComponent，definitions配置StatDefinition。get_stat/get_breakdown/add_modifier/remove_modifier/snapshot/restore；root.toggle_bonus仅测试示例，替换为实际装备/增益事件。

Godot 4.7.2真实运行；入口module.tscn；无InputMap/Autoload/project.godot安装修改，无跨包依赖、第三方美术/字体/音频或执行插件。Godot自动扫描模块唯一命名的脚本类，导入后重新扫描。

来源 https://github.com/seloc0des/godot-stats-skills-lite，锁定e42d5d5233b5e7c40d3b57498d195dd98968884e；实际MIT版权全文在LICENSE-Upstream.txt，必须随工程副本和发行保留。SOURCE.json列上游原始文件哈希。仅摘取运行时并命名空间隔离；本地薄适配、场景与测试图形不伪称上游完整产品。技术验证通过，用户试玩和真实模型调用NOT TESTED。
