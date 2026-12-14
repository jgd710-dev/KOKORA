extends SceneTree
# The caller always supplies an isolated project copy and a cache output folder.
var scene_ref: String
var output: String
var plan: Dictionary = {}
var target_scene: Node
var visible_frames: int = 0
var readiness_ms: int = 0
func player_view() -> bool:
	return plan.get("mode") == "PLAYER_VIEW"
func measure(stage: String) -> void:
	print("KOKORA_CAPTURE_STAGE ", JSON.stringify({"stage":stage,"pid":OS.get_process_id(),"monoUs":Time.get_ticks_usec()}))
func _initialize() -> void:
	measure("script-initialize")
	var args := OS.get_cmdline_user_args()
	scene_ref = args[0]
	output = args[1]
	if args.size() > 2:
		plan = JSON.parse_string(FileAccess.get_file_as_string(args[2]))
	call_deferred("capture")
func vector(v: Vector2) -> Array:
	return [v.x, v.y]
func matrix(t: Transform2D) -> Array:
	return [t.x.x, t.x.y, t.y.x, t.y.y, t.origin.x, t.origin.y]
func capture() -> void:
	var context: Dictionary = plan.get("runtime", {}) if plan.get("runtime") != null else {}
	measure("scene-load-begin")
	var packed := load(context.get("rootScene", scene_ref)) as PackedScene
	measure("scene-load-end")
	if packed == null:
		quit(2)
		return
	var scene := packed.instantiate()
	if player_view():
		scene_ref = scene.scene_file_path
		if root.size.x > 4096 or root.size.y > 4096 or root.size.x * root.size.y > 8388608:
			push_error("KOKORA_VIEWPORT_TOO_LARGE")
			quit(10)
			return
	measure("scene-instantiated")
	root.add_child(scene)
	current_scene = scene
	measure("scene-added")
	for bus in AudioServer.bus_count:
		AudioServer.set_bus_mute(bus, plan.get("mode") != "PLAY")
	if not context.is_empty():
		if not scene.has_method(context.bootMethod) or not scene.has_method(context.enterMethod):
			push_error("KOKORA_CAPTURE_RUNTIME_ENTRY_MISSING")
			quit(4)
			return
		await scene.call(context.bootMethod)
		var entered = await scene.callv(context.enterMethod, context.arguments)
		if entered != true:
			push_error("KOKORA_CAPTURE_RUNTIME_ENTRY_FAILED")
			quit(5)
			return
	if not player_view():
		await create_timer(0.6).timeout
	var startup = plan.get("startup")
	if startup is Dictionary and plan.get("mode") != "PLAY" and not player_view():
		if startup.get("kind") == "BUTTON":
			var found_button := false
			for candidate in scene.find_children("*", "Button", true, false):
				if candidate.text == startup.get("text"):
					candidate.pressed.emit()
					found_button = true
					break
			if not found_button:
				push_error("KOKORA_CAPTURE_START_BUTTON_MISSING")
				quit(7)
				return
		elif startup.get("kind") == "ACTION":
			Input.action_press(startup.action)
			await physics_frame
			await physics_frame
			Input.action_release(startup.action)
		await create_timer(0.6).timeout
		if scene.get(startup.expectedProperty) != true:
			push_error("KOKORA_CAPTURE_GAME_NOT_STARTED")
			quit(8)
			return
	target_scene = scene if scene.scene_file_path == scene_ref else null
	for node in scene.find_children("*", "", true, false):
		if node.scene_file_path == scene_ref:
			target_scene = node
		if node is CanvasLayer and plan.get("mode") != "PLAY" and not player_view():
			node.visible = false
	if target_scene == null:
		push_error("KOKORA_CAPTURE_TARGET_NOT_PRESENT")
		quit(6)
		return
	if plan.get("mode") == "PLAY":
		print("KOKORA_PLAY_READY ", target_scene.scene_file_path)
		return
	if player_view():
		var began: int = Time.get_ticks_msec()
		var until: int = began + 3000
		while Time.get_ticks_msec() < until:
			await RenderingServer.frame_post_draw
			if not is_instance_valid(target_scene) or current_scene != target_scene:
				push_error("KOKORA_VIEWPORT_TARGET_CHANGED")
				quit(11)
				return
			if target_scene.is_node_ready() and has_visible_content(root.get_texture().get_image()):
				visible_frames += 1
			else:
				visible_frames = 0
			if visible_frames >= 3:
				break
		if visible_frames < 3:
			push_error("KOKORA_VIEWPORT_NOT_RENDERED")
			quit(12)
			return
		readiness_ms = Time.get_ticks_msec() - began
	paused = true
	await RenderingServer.frame_post_draw
	measure("frame-post-draw")
	var image := root.get_texture().get_image()
	if player_view() and max(image.get_width(), image.get_height()) > 1536:
		var factor: float = 1536.0 / max(image.get_width(), image.get_height())
		image.resize(max(1, int(image.get_width() * factor)), max(1, int(image.get_height() * factor)), Image.INTERPOLATE_LANCZOS)
	measure("viewport-readback")
	if not has_visible_content(image):
		image.save_png(output + "/empty-frame.png")
		push_error("KOKORA_CAPTURE_EMPTY_FRAME")
		quit(9)
		return
	if image.is_empty() or image.save_png(output + "/scene.png") != OK:
		quit(3)
		return
	measure("viewport-png-written")
	if player_view():
		# Smaller copy for the AI only (the PNG above stays the evidence image the user sees): longest edge <= 1280, JPEG quality 0.8.
		var ai_image: Image = image.duplicate()
		ai_image.convert(Image.FORMAT_RGB8)
		if max(ai_image.get_width(), ai_image.get_height()) > 1280:
			var ai_factor: float = 1280.0 / max(ai_image.get_width(), ai_image.get_height())
			ai_image.resize(max(1, int(ai_image.get_width() * ai_factor)), max(1, int(ai_image.get_height() * ai_factor)), Image.INTERPOLATE_LANCZOS)
		ai_image.save_jpg(output + "/scene-ai.jpg", 0.8)
	var logical := root.get_visible_rect().size
	var pixel_scale := Transform2D(Vector2(float(image.get_width()) / logical.x, 0), Vector2(0, float(image.get_height()) / logical.y), Vector2.ZERO)
	var world_to_image := pixel_scale * root.global_canvas_transform * root.canvas_transform
	var camera := root.get_camera_2d()
	var complex: Array = []
	for node in scene.find_children("*", "", true, false):
		if node is Parallax2D or node is ParallaxBackground or node is SubViewport or node is TileMap or node is TileMapLayer or (node is CanvasLayer and node.visible):
			complex.append(str(scene.get_path_to(node)))
	var info := {"scene": scene_ref, "actualScene": target_scene.scene_file_path, "captureContext": "RUNTIME_LEVEL" if not context.is_empty() else "STATIC_SCENE", "runtimeRoot": context.get("rootScene"), "imageSize": [image.get_width(), image.get_height()], "viewport": vector(logical), "worldToImage": matrix(world_to_image), "rootTransform": matrix(target_scene.get_global_transform()) if target_scene is Node2D else null, "complexLayers": complex, "camera": null, "engine": Engine.get_version_info().string, "rendered": true}
	info["mode"] = plan.get("mode", "MAP")
	info["pid"] = OS.get_process_id()
	if player_view():
		info["readiness"] = {"visibleFrames": visible_frames, "nodeReady": true, "elapsedMs": readiness_ms, "method": "actual post-draw frames", "asyncGameStateVerified": false}
	if camera != null:
		info.camera = {"path": str(scene.get_path_to(camera)), "position": vector(camera.global_position), "screenCenter": vector(camera.get_screen_center_position()), "zoom": vector(camera.zoom), "rotation": camera.global_rotation}
	info["full"] = {"available": false, "reason": "Player viewport only; original camera and visible UI retained"} if player_view() else await full_map(scene)
	measure("full-map-complete")
	var file := FileAccess.open(output + "/capture.json", FileAccess.WRITE)
	file.store_string(JSON.stringify(info, "\t"))
	measure("metadata-written")
	print("KOKORA_CAPTURE_COMPLETE ", scene_ref)
	quit(0)
func full_map(scene: Node) -> Dictionary:
	var bounds := Rect2()
	var found := false
	var context: Dictionary = plan.get("runtime", {}) if plan.get("runtime") != null else {}
	var declared = context.get("bounds")
	if declared is Array and declared.size() == 2 and target_scene is Node2D:
		var local_bounds := Rect2(Vector2(declared[0][0], declared[0][1]), Vector2(declared[1][0], declared[1][1]))
		var t: Transform2D = target_scene.global_transform
		for corner in [local_bounds.position, Vector2(local_bounds.end.x, local_bounds.position.y), local_bounds.end, Vector2(local_bounds.position.x, local_bounds.end.y)]:
			var point: Vector2 = t * corner
			bounds = bounds.expand(point) if found else Rect2(point, Vector2.ZERO)
			found = true
	for node in scene.find_children("*", "", true, false):
		if node is CanvasLayer:
			node.visible = false
		if node is Camera2D:
			node.enabled = false
		if declared == null and node is Sprite2D and node.texture != null and node.is_visible_in_tree():
			var rect: Rect2 = node.get_rect()
			var t: Transform2D = node.get_global_transform()
			var corners := [rect.position, Vector2(rect.end.x, rect.position.y), rect.end, Vector2(rect.position.x, rect.end.y)]
			for corner in corners:
				var point: Vector2 = t * corner
				if not found:
					bounds = Rect2(point, Vector2.ZERO)
					found = true
				else:
					bounds = bounds.expand(point)
	if not found:
		return {"available": false, "reason": "No reliable visual extent"}
	if declared == null:
		bounds = bounds.grow(24)
	var origin := bounds.position.floor()
	var dimensions := (bounds.end.ceil() - origin).ceil()
	if dimensions.x > 12000 or dimensions.y > 12000 or dimensions.x * dimensions.y > 64000000:
		return {"available": false, "reason": "Extent exceeds capture resources; viewport remains honest"}
	var stitched := Image.create(int(dimensions.x), int(dimensions.y), false, Image.FORMAT_RGBA8)
	var logical := root.get_visible_rect().size
	var tiles := 0
	root.global_canvas_transform = Transform2D.IDENTITY
	for y in range(0, int(dimensions.y), int(logical.y)):
		for x in range(0, int(dimensions.x), int(logical.x)):
			root.canvas_transform = Transform2D(0, -(origin + Vector2(x, y)))
			await process_frame
			await RenderingServer.frame_post_draw
			var image := root.get_texture().get_image()
			if image.get_size() != Vector2i(logical):
				image.resize(int(logical.x), int(logical.y), Image.INTERPOLATE_LANCZOS)
			image.convert(Image.FORMAT_RGBA8)
			stitched.blit_rect(image, Rect2i(0, 0, mini(int(logical.x), int(dimensions.x) - x), mini(int(logical.y), int(dimensions.y) - y)), Vector2i(x, y))
			tiles += 1
	if stitched.save_png(output + "/full.png") != OK:
		return {"available": false, "reason": "Image write failed"}
	var layers: Array = []
	for node in scene.find_children("*", "", true, false):
		if node is Parallax2D or node is ParallaxBackground or node is SubViewport or node is TileMap or node is TileMapLayer:
			layers.append(str(scene.get_path_to(node)))
	return {"available": true, "imageSize": [int(dimensions.x), int(dimensions.y)], "worldToImage": [1, 0, 0, 1, -origin.x, -origin.y], "bounds": [origin.x, origin.y, dimensions.x, dimensions.y], "tiles": tiles, "complexLayers": layers, "coverage": "Actual runtime level bounds from referenced project index" if declared != null else "Actual Sprite2D visual extent; UI layers excluded; no topology inferred"}

func has_visible_content(image: Image) -> bool:
	if image.is_empty():
		return false
	var sample := image.duplicate() as Image
	sample.resize(64, 36, Image.INTERPOLATE_NEAREST)
	var first := sample.get_pixel(0, 0)
	var changed := 0
	for y in range(36):
		for x in range(64):
			var pixel := sample.get_pixel(x, y)
			if pixel.a > 0.05 and (abs(pixel.r-first.r)+abs(pixel.g-first.g)+abs(pixel.b-first.b)) > 0.08:
				changed += 1
	return changed >= 12
