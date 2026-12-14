extends SceneTree

func fail(message: String) -> void:
	print("SURVIVOR_DATA:", JSON.stringify({"error": message}))
	quit(1)

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	var file := "res://config/game_balance.json"
	var data: Variant = JSON.parse_string(FileAccess.get_file_as_string(file))
	if not data is Dictionary:
		fail("Balance JSON is not a dictionary")
		return
	if args.size() > 0 and args[0] == "write":
		if args.size() != 4 or FileAccess.get_sha256(file) != args[1]:
			fail("Balance changed before engine write")
			return
		var keys := args[2].split(".")
		if args[2] not in ["player.move_speed", "spawn.start_interval"] or not args[3].is_valid_float():
			fail("Unsupported parameter")
			return
		data[keys[0]][keys[1]] = float(args[3])
		var output := FileAccess.open(file, FileAccess.WRITE)
		if output == null:
			fail("Cannot open balance file")
			return
		output.store_string(JSON.stringify(data, "  ", false) + "\n")
		output.close()
		data = JSON.parse_string(FileAccess.get_file_as_string(file))
	print("SURVIVOR_DATA:", JSON.stringify({"projectRoot": ProjectSettings.globalize_path("res://"), "resourcePath": file, "sourceHash": FileAccess.get_sha256(file), "balance": data, "observedFrom": "saved_file"}))
	quit()
