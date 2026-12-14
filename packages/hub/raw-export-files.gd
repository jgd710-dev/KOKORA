@tool
extends EditorExportPlugin
func _get_name() -> String:
 return "KOKORA raw media preservation"
func _export_file(path: String, _type: String, _features: PackedStringArray) -> void:
 if path.get_extension().to_lower() in ["png","jpg","jpeg","webp","svg","wav","ogg","mp3","flac"]:
  add_file(path,FileAccess.get_file_as_bytes(path),false)
