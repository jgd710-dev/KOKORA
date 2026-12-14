extends SceneTree
func _initialize() -> void:
 var args := OS.get_cmdline_user_args()
 if args.size() != 2:
  quit(2)
  return
 var image := Image.new()
 if image.load(args[0]) != OK or image.get_width() * image.get_height() > 16777216:
  quit(3)
  return
 var ratio: float = minf(1.0,512.0 / maxf(image.get_width(),image.get_height()))
 image.resize(maxi(1,roundi(image.get_width()*ratio)),maxi(1,roundi(image.get_height()*ratio)),Image.INTERPOLATE_LANCZOS)
 quit(0 if image.save_png(args[1]) == OK else 4)
