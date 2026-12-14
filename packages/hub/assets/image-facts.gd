extends SceneTree
# Shared media decoding; no Toolkit/runtime semantics.
func _initialize():
	var image=Image.load_from_file(OS.get_cmdline_user_args()[0])
	if image==null:quit(1);return
	var box=image.get_used_rect()
	print("KOKORA_IMAGE_FACTS:",JSON.stringify({"size":[image.get_width(),image.get_height()],"bbox":[box.position.x,box.position.y,box.end.x,box.end.y],"alpha":image.detect_alpha()!=Image.ALPHA_NONE}))
	quit(0)
