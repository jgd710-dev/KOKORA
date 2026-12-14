extends SceneTree
# Native resource writer and independent reader; no arbitrary resource/script edits.
var REF = "res://config/platformer-level.tres"
var job: Dictionary
var state

func emit(data,code=0):
	print("PLATFORMER_ADAPTER_JSON:",JSON.stringify(data))
	quit(code)

func fingerprint():
	if not FileAccess.file_exists(REF): return ""
	return FileAccess.get_sha256(REF)

func _initialize():
	var args = OS.get_cmdline_user_args()
	if args.size()!=1: emit({"error":"VALIDATION_FAILED","message":"One job required"},1);return
	job = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	REF = "res://"+str(job.get("resource_ref","config/platformer-level.tres"))
	var root_path = ProjectSettings.globalize_path("res://").trim_suffix("/").replace("\\","/").to_lower()
	if str(job.project_root).replace("\\","/").trim_suffix("/").to_lower()!=root_path:
		emit({"error":"VALIDATION_FAILED","message":"Wrong project root"},1);return
	var identity = JSON.parse_string(FileAccess.get_file_as_string("res://platformer-adapter.json"))
	var scene_matches = identity.get("scene_identity", "") == job.scene_identity
	for entry in identity.get("levels", []):
		if entry.sceneIdentity == job.scene_identity and "res://"+entry.resource == REF and entry.scene == job.scene_ref and entry.coordinateSpaceId == job.coordinate_space_id: scene_matches = true
	if identity.project_id!=job.project_id or not scene_matches:
		emit({"error":"VALIDATION_FAILED","message":"Wrong project/scene identity"},1);return
	if job.mode in ["initialize","write"]:
		if fingerprint()!=job.expected_fingerprint:
			emit({"error":"VALIDATION_FAILED","message":"Resource changed before write"},1);return
		var ids = {}
		var registry = JSON.parse_string(FileAccess.get_file_as_string("res://config/module-registry.json"))
		for m in job.modules:
			if ids.has(m.instance_id) or not registry.has(m.module_type) or registry[m.module_type].visual_ref!=m.visual_ref:
				emit({"error":"VALIDATION_FAILED","message":"Unsafe modules"},1);return
			ids[m.instance_id] = true
		if job.mode=="write":
			state = ResourceLoader.load(REF,"",ResourceLoader.CACHE_MODE_IGNORE)
		else:
			state = load("res://scripts/module-state.gd").new()
		if state==null: emit({"error":"ENGINE_WRITE_FAILED"},1);return
		state.project_id = job.project_id
		state.scene_identity = job.scene_identity
		state.coordinate_space_id = job.get("coordinate_space_id", "platformer-level-01-local")
		state.revision = int(job.revision)
		state.modules_json = JSON.stringify(job.modules)
		state.applied_changes_json = JSON.stringify(job.receipts)
		var error = ResourceSaver.save(state,REF)
		if error!=OK: emit({"error":"ENGINE_WRITE_FAILED","message":error},1);return
		emit({"saved":true,"fingerprint":fingerprint(),"revision":state.revision,"project_root":root_path})
	else:
		call_deferred("read_saved")

func read_saved():
	state = ResourceLoader.load(REF,"",ResourceLoader.CACHE_MODE_IGNORE)
	if state==null:
		emit({"error":"UNKNOWN","message":"Saved resource unavailable"},1);return
	var scene = ResourceLoader.load("res://"+str(job.get("scene_ref","scenes/level-01.tscn")),"PackedScene",ResourceLoader.CACHE_MODE_IGNORE)
	if scene==null: emit({"error":"UNKNOWN","message":"Scene unavailable"},1);return
	var level = scene.instantiate()
	root.add_child(level)
	var instances = JSON.parse_string(state.modules_json)
	var camera = level.player.get_children().filter(func(n): return n is Camera2D)[0]
	var spatial_native = {"room_bounds":{"x":0,"y":0,"width":level.layout.bounds[0],"height":level.layout.bounds[1]},
		"camera":{"viewport_size":{"x":ProjectSettings.get_setting("display/window/size/viewport_width"),"y":ProjectSettings.get_setting("display/window/size/viewport_height")},
			"zoom":{"x":camera.zoom.x,"y":camera.zoom.y},"rotation":camera.global_rotation,
			"offset":{"x":camera.position.x+camera.offset.x,"y":camera.position.y+camera.offset.y},
			"limits":{"left":camera.limit_left,"right":camera.limit_right,"top":camera.limit_top,"bottom":camera.limit_bottom}}}
	var facts = []
	var background_visual_refs = []
	for layer in level.get_children():
		if layer is CanvasLayer and layer.layer == -10:
			for sprite in layer.get_children(): background_visual_refs.append(sprite.texture.resource_path)
	for m in instances:
		var node = level.module_nodes.get(m.instance_id)
		if node==null:
			facts.append({"instance_id":m.instance_id,"exists":false});continue
		var properties = {}
		match m.module_type:
			"MOVING_PLATFORM": properties = {"endpoints":{"a":{"x":node.data.a[0],"y":node.data.a[1]},"b":{"x":node.data.b[0],"y":node.data.b[1]}},"speed":level.params.moving_platform_speed}
			"FALLING_PLATFORM": properties = {"delay":level.params.falling_platform_delay}
			"BOUNCE_PAD": properties = {"velocity":level.params.bounce_velocity}
			"ENEMY_PATROL": properties = {"range":{"left":node.left,"right":node.right}}
		var collision_bounds = []
		for collider in node.find_children("*","CollisionShape2D",true,false):
			if collider.shape is RectangleShape2D:
				var pos = node.to_local(collider.global_position)
				collision_bounds.append({"position":{"x":pos.x,"y":pos.y},"size":{"x":collider.shape.size.x,"y":collider.shape.size.y},"owner_type":collider.get_parent().get_class()})
		var visuals = []
		var sprites = [node] if node is Sprite2D else node.find_children("*","Sprite2D",true,false)
		for sprite in sprites:
			var rect = sprite.get_rect()
			var local_origin = node.to_local(sprite.global_position) + rect.position * sprite.scale
			var frame_size = rect.size * sprite.scale
			visuals.append({"resource_ref":sprite.texture.resource_path,"size":{"x":sprite.texture.get_width(),"y":sprite.texture.get_height()},
				"pivot":{"x":-sprite.offset.x,"y":-sprite.offset.y},"scale":{"x":sprite.scale.x,"y":sprite.scale.y},"flip_x":sprite.flip_h,
				"bbox":{"x":local_origin.x,"y":local_origin.y,"w":frame_size.x,"h":frame_size.y}})
		facts.append({"instance_id":m.instance_id,"exists":true,"node_path":str(level.get_path_to(node)),"native_class":node.get_class(),
			"position":{"x":node.position.x,"y":node.position.y},"module_type":node.get_meta("module_type"),
			"capability":node.get_meta("capability"),"visual_ref":node.get_meta("visual_ref"),
			"runtime_properties":properties,"collision_bounds":collision_bounds,"visuals":visuals})
	emit({"project_root":job.project_root,"project_id":state.project_id,"scene_identity":state.scene_identity,
		"coordinate_space_id":state.coordinate_space_id,"revision":state.revision,"fingerprint":fingerprint(),
		"modules":instances,"facts":facts,"spatial_native":spatial_native,"background_visual_refs":background_visual_refs,"receipts":JSON.parse_string(state.applied_changes_json),
		"observed_from":"fresh_native_resource_and_constructed_nodes","engine":Engine.get_version_info().string})
