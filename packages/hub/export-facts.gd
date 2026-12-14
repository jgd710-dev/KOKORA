extends SceneTree
func _initialize():
 var main=str(ProjectSettings.get_setting("application/run/main_scene",""))
 var presets=ConfigFile.new()
 var names=[]
 if presets.load("res://export_presets.cfg")==OK:
  for section in presets.get_sections():
   if section.begins_with("preset.") and not section.ends_with(".options") and presets.get_value(section,"platform","")=="Windows Desktop":names.append(presets.get_value(section,"name",""))
 var args=OS.get_cmdline_user_args()
 var exclusions=JSON.parse_string(args[2]) if args.size()>2 else []
 var version=Engine.get_version_info()
 print("HUB_EXPORT_FACTS=",JSON.stringify({"main_scene":main,"main_exists":ResourceLoader.exists(main),"windows_presets":names,"excluded_editor_resources":exclusions if names.is_empty() else [],"engine_version":"%s.%s.%s"%[version.major,version.minor,version.patch],"engine_hash":version.hash}))
 if args.size()>=2:
  var enabled=ProjectSettings.get_setting("editor_plugins/enabled",PackedStringArray())
  if not "res://.kokora-export/plugin.cfg" in enabled:enabled.append("res://.kokora-export/plugin.cfg")
  ProjectSettings.set_setting("editor_plugins/enabled",enabled)
  if ProjectSettings.save()!=OK:quit(2);return
  var selected=""
  for section in presets.get_sections():
   if not section.ends_with(".options") and presets.get_value(section,"platform","")=="Windows Desktop":selected=section;break
  if selected=="":
   selected="preset.0"
   presets=ConfigFile.new()
   presets.set_value(selected,"export_filter","all_resources")
   presets.set_value(selected,"script_export_mode",2)
   presets.set_value(selected,"exclude_filter",",".join(exclusions))
  presets.set_value(selected,"name","Windows 游戏")
  presets.set_value(selected,"platform","Windows Desktop")
  presets.set_value(selected,"runnable",true)
  presets.set_value(selected,"export_path",args[1])
  presets.set_value(selected,"include_filter",str(presets.get_value(selected,"include_filter",""))+",*.json,*.txt")
  presets.set_value(selected,"exclude_filter",str(presets.get_value(selected,"exclude_filter",""))+",.kokora/*,.opencode/*,.git/*,AGENTS.md,.env*,export_presets.cfg,*.md,.kokora-export/*")
  var options=selected+".options"
  presets.set_value(options,"custom_template/release",args[0])
  presets.set_value(options,"binary_format/architecture","x86_64")
  presets.set_value(options,"binary_format/embed_pck",false)
  presets.set_value(options,"codesign/enable",false)
  presets.set_value(options,"application/modify_resources",false)
  if presets.save("res://export_presets.cfg")!=OK:quit(1);return
 quit()
