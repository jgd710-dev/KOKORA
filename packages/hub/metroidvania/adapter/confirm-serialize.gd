extends SceneTree
# Serialize the old Apply intent in an isolated work directory. No project writes.
func _initialize():
	var args=OS.get_cmdline_user_args()
	var value=JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	var file=FileAccess.open(args[1],FileAccess.WRITE)
	if file==null: quit(1);return
	file.store_string(JSON.stringify(value,"\t"))
	file.flush()
	var status=file.get_error()
	file.close()
	if status!=OK: quit(1);return
	print("CONFIRMED_SERIALIZATION_SHA:",FileAccess.get_sha256(args[1]))
	quit()
