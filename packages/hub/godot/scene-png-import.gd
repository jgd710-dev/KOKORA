extends SceneTree
func _initialize():
	var args = OS.get_cmdline_user_args()
	if args.size() != 2 or not args[0].begins_with("res://r7_imports/") or not args[1].begins_with("res://r7_imports/") or ".." in args[0] or ".." in args[1]:
		quit(2)
		return
	var image = Image.load_from_file(args[0])
	if image == null or image.is_empty():
		quit(3)
		return
	# Save CPU image pixels; a headless rendering server cannot retain GPU texture pixels.
	quit(0 if ResourceSaver.save(image, args[1]) == OK else 4)
