extends SceneTree
# Application-owned bootstrap; actual game/adapter remain inside the authorised project.
func _initialize():
	call_deferred("boot")
func boot():
	var args=OS.get_cmdline_user_args()
	if args.size()<2:
		push_error("CREATOR_TOUR_ARGUMENTS_REQUIRED");quit(2);return
	var script=load(get_script().resource_path.get_base_dir().path_join("core.gd"))
	var core=script.new()
	core.target_scene=ProjectSettings.localize_path(args[0].replace("\\", "/"))
	if not core.target_scene.begins_with("res://"):
		push_error("CREATOR_TOUR_PATH_OUTSIDE_PROJECT");quit(2);return
	core.adapter_ref=args[1]
	root.add_child(core)
	core.begin.call_deferred()
