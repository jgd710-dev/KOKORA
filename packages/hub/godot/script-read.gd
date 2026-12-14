extends SceneTree

func _initialize() -> void:
	var ref := "res://scripts/player.gd"
	var script = ResourceLoader.load(ref, "GDScript", ResourceLoader.CACHE_MODE_IGNORE)
	print("STARTER_SCRIPT:", JSON.stringify({"projectRoot": ProjectSettings.globalize_path("res://"), "resourcePath": ref, "sourceHash": FileAccess.get_sha256(ref), "valid": script is GDScript and script.can_instantiate()}))
	quit(0 if script is GDScript and script.can_instantiate() else 1)
