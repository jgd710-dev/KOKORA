extends SceneTree

const RESOURCE := "res://config/mechanics.json"

func fail(message: String) -> void:
	print("MECHANIC_DATA:", JSON.stringify({"error": message}))
	quit(1)

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	var data: Variant = JSON.parse_string(FileAccess.get_file_as_string(RESOURCE))
	if not data is Dictionary or data.get("schemaVersion") != 1 or not data.get("dash") is Dictionary:
		fail("Invalid installed mechanic config")
		return
	if args.size() > 0:
		if args.size() != 3 or args[0] != "write" or FileAccess.get_sha256(RESOURCE) != args[1] or args[2] not in ["true", "false"]:
			fail("Mechanic changed before bounded engine write")
			return
		data["dash"]["enabled"] = args[2] == "true"
		var output := FileAccess.open(RESOURCE, FileAccess.WRITE)
		if output == null:
			fail("Cannot write mechanic config")
			return
		output.store_string(JSON.stringify(data, "  ", false) + "\n")
		output.close()
		data = JSON.parse_string(FileAccess.get_file_as_string(RESOURCE))
	print("MECHANIC_DATA:", JSON.stringify({"projectRoot": ProjectSettings.globalize_path("res://"), "resourcePath": RESOURCE, "sourceHash": FileAccess.get_sha256(RESOURCE), "data": data, "observedFrom": "saved_file"}))
	quit()
