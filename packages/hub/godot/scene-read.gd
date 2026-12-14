extends SceneTree

func value_json(value: Variant) -> Variant:
	if value is Vector2:
		return {"x": value.x, "y": value.y}
	if value is Resource:
		return {"resourcePath": value.resource_path, "type": value.get_class()}
	if value is String or value is bool or value is int or value is float:
		return value
	return str(value).left(240)

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if not args.is_empty() and args[0] == "@main":
		args[0] = str(ProjectSettings.get_setting("application/run/main_scene", ""))
	if args.is_empty() or not args[0].begins_with("res://") or ".." in args[0]:
		print("WORKBENCH_JSON:", JSON.stringify({"error": "Invalid scene reference"}))
		quit(1)
		return
	var ref := args[0]
	var scene = ResourceLoader.load(ref, "PackedScene", ResourceLoader.CACHE_MODE_IGNORE)
	if not scene is PackedScene:
		print("WORKBENCH_JSON:", JSON.stringify({"error": "Scene could not load", "resourcePath": ref}))
		quit(1)
		return
	var state: SceneState = scene.get_state()
	var nodes: Array = []
	var resources: Array = []
	for dep in ResourceLoader.get_dependencies(ref):
		resources.append(str(dep))
	for i in range(mini(state.get_node_count(), 100)):
		var properties := {}
		for j in range(mini(state.get_node_property_count(i), 30)):
			properties[state.get_node_property_name(i, j)] = value_json(state.get_node_property_value(i, j))
		var instance = state.get_node_instance(i)
		nodes.append({
			"nodePath": str(state.get_node_path(i)),
			"name": str(state.get_node_name(i)),
			"type": str(state.get_node_type(i)),
			"kind": "scene_instance" if instance != null else "node",
			"definitionRef": instance.resource_path if instance != null else null,
			"properties": properties
		})
	var uid := ResourceLoader.get_resource_uid(ref)
	print("WORKBENCH_JSON:", JSON.stringify({
		"projectRoot": ProjectSettings.globalize_path("res://"),
		"resourcePath": ref,
		"resourceUid": ResourceUID.id_to_text(uid) if uid != -1 else null,
		"observedFrom": "saved_file",
		"nodes": nodes,
		"resources": resources,
		"truncated": state.get_node_count() > 100,
		"inherited": state.get_base_scene_state() != null
	}))
	quit()
