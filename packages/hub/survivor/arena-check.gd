extends SceneTree

# Parse a staged scene under the actual project's resource context before the
# single explicit Apply write. Does not instantiate gameplay or save resources.
func _initialize() -> void:
	var args = OS.get_cmdline_user_args()
	if args.size() != 1:
		quit(1)
		return
	var candidate = ResourceLoader.load(args[0], "PackedScene", ResourceLoader.CACHE_MODE_IGNORE)
	if not candidate is PackedScene:
		print("P5_VALIDATE:", JSON.stringify({"valid": false}))
		quit(1)
		return
	var state = candidate.get_state()
	var root_found = false
	for i in range(state.get_node_count()):
		if str(state.get_node_path(i)).trim_prefix("./") == "Arena/KokoraVisuals":
			root_found = state.get_node_type(i) == "Node2D"
	print("P5_VALIDATE:", JSON.stringify({"valid": root_found, "nodeCount": state.get_node_count(), "projectRoot": ProjectSettings.globalize_path("res://")}))
	quit()
