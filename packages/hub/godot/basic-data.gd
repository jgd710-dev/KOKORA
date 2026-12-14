extends SceneTree
# Narrow candidate data operation, not a generic file writer.
func _initialize() -> void:
 var ref := "res://config/enemies.json"
 var data: Variant = JSON.parse_string(FileAccess.get_file_as_string(ref))
 var args := OS.get_cmdline_user_args()
 var result := {"projectRoot": ProjectSettings.globalize_path("res://"), "resource": ref}
 if not data is Dictionary or not data.has("tank"):
  result.error = "Missing real tank definition"
 elif args.size() > 0:
  if args.size() != 3 or args[0] != "write" or FileAccess.get_sha256(ref) != args[1]:
   result.error = "Config fingerprint changed"
  elif not args[2].is_valid_float() or float(args[2]) < 43.2 or float(args[2]) > 48.0:
   result.error = "Only baseline Tank speed 43.2 to 48 is supported"
  else:
   data.tank.speed = float(args[2])
   var file := FileAccess.open(ref, FileAccess.WRITE)
   if file == null:
    result.error = "Cannot save config"
   else:
    file.store_string(JSON.stringify(data, "  ") + "\n")
    file.close()
 result.data = data
 result.sourceHash = FileAccess.get_sha256(ref)
 print("BASIC_DATA:" + JSON.stringify(result))
 quit(1 if result.has("error") else 0)
