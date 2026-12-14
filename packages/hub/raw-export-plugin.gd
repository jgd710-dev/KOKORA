@tool
extends EditorPlugin
var keeper: EditorExportPlugin
func _enter_tree():
 keeper=load(get_script().resource_path.get_base_dir().path_join("raw-files.gd")).new()
 add_export_plugin(keeper)
func _exit_tree():
 if keeper!=null:remove_export_plugin(keeper)
