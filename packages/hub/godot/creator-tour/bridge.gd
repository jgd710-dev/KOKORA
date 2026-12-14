extends Node2D
# Opt-in Godot-side adapter. Functions are registered by the authorized game, never supplied over IPC.
var game: Node2D
var player: Node2D
var reset_callback: Callable
var targets: Dictionary = {}
var socket := PacketPeerUDP.new()
var token := ""
var preview_session := ""
var picking := false
var locked := false
var selected: Node2D
var marker_point := Vector2.ZERO
var has_position := false
var selected_bounds := Rect2(-24,-64,48,72)
var visible_fps := 30
var actions
var clock := 0.0
var input_actions: Array = []

func configure(owner_game: Node2D, actor: Node2D, reset: Callable, controls: Array):
	game=owner_game;player=actor;reset_callback=reset;input_actions=controls
	process_mode=Node.PROCESS_MODE_ALWAYS
	z_index=1000
	token=OS.get_environment("KOKORA_R42_CONTROL_TOKEN")
	preview_session=OS.get_environment("KOKORA_R5_PREVIEW_SESSION")
	if token.is_empty() or preview_session.is_empty():
		set_process(false);set_process_input(false);return
	visible_fps=Engine.max_fps
	if socket.bind(0,"127.0.0.1")!=OK:
		push_error("Creator tour control bind failed");set_process(false);set_process_input(false);return
	actions=preload("res://addons/kokora_creator_tour/game-actions.gd").new(preview_session,game.scene_file_path,func(value):print("R71_GAME_ACTIONS "+JSON.stringify(value)))
	get_window().focus_exited.connect(release_controls)
	print("R42_CONTROL_READY "+JSON.stringify({"port":socket.get_local_port()}))

func register_target(node: Node2D, id: String, display_name: String, kind: String, source: String, bounds: Rect2):
	if not is_instance_valid(node) or not game.is_ancestor_of(node) or id.is_empty() or kind not in ["character","scene_object"] or not source.begins_with("res://") or not FileAccess.file_exists(source):return false
	targets[node.get_instance_id()]={"node":weakref(node),"id":id,"name":display_name,"type":kind,"source":source,"bounds":bounds}
	return true

func register_action(id: String, label: String, callback: Callable, available: Callable):
	if actions!=null:actions.register_action(id,label,callback,available)

func release_controls():
	for action in input_actions:
		if InputMap.has_action(action):Input.action_release(action)

func clear_selection():
	selected=null;has_position=false;locked=false;queue_redraw();print("R5_TARGET_CLEARED {}")

func packet(node: Node2D, info: Dictionary, point: Vector2, position_only:=false):
	return {"schemaVersion":1,"kind":"selection","previewSession":preview_session,"type":"position" if position_only else info.type,"id":"world-position" if position_only else info.id,"name":"场景世界位置" if position_only else info.name,"resourcePath":game.scene_file_path if position_only else info.source,"resourcePointer":null,"nodePath":str(game.get_path_to(node)),"worldPosition":[point.x,point.y],"scenePath":game.scene_file_path}

func mark_world(point: Vector2) -> bool:
	if locked or not is_instance_valid(player):return false
	selected=null;has_position=true;marker_point=point;queue_redraw()
	print("R5_TARGET "+JSON.stringify(packet(player,{},point,true)))
	return true

func select_at(point: Vector2) -> bool:
	if locked:return false
	var candidates: Array=[]
	for entry in targets.values():
		var node=entry.node.get_ref()
		if node is Node2D and node.is_inside_tree() and node.is_visible_in_tree() and entry.bounds.has_point(node.to_local(point)):
			candidates.append(entry)
	# Registered bounds are game-owned, so sprites without colliders can also be identified.
	if candidates.is_empty():
		var query:=PhysicsPointQueryParameters2D.new();query.position=point;query.collide_with_areas=true;query.collide_with_bodies=true
		for hit in game.get_world_2d().direct_space_state.intersect_point(query,16):
			var n=hit.collider
			if not n is Node2D or not game.is_ancestor_of(n):continue
			if targets.has(n.get_instance_id()):candidates.append(targets[n.get_instance_id()])
	if candidates.is_empty():
		print("R5_TARGET_NOTICE "+JSON.stringify({"message":"未能精确识别对象；已标记点击位置，AI须核对实际场景。"}))
		return mark_world(point)
	candidates.sort_custom(func(a,b):return a.node.get_ref().global_position.distance_squared_to(point)<b.node.get_ref().global_position.distance_squared_to(point))
	var info: Dictionary=candidates[0];selected=info.node.get_ref();selected_bounds=info.bounds;has_position=false;queue_redraw()
	print("R5_TARGET "+JSON.stringify(packet(selected,info,selected.global_position)))
	return true

func _input(event):
	if picking and event is InputEventMouseButton and event.pressed and event.button_index==MOUSE_BUTTON_LEFT:
		select_at(game.get_global_mouse_position());get_viewport().set_input_as_handled()

func _draw():
	var color:=Color("45e4ca")
	if has_position:
		var p:=to_local(marker_point);draw_arc(p,20,0,TAU,32,color,3);draw_line(p-Vector2(28,0),p+Vector2(28,0),color,2);draw_line(p-Vector2(0,28),p+Vector2(0,28),color,2)
	elif is_instance_valid(selected):
		draw_set_transform_matrix(global_transform.affine_inverse()*selected.global_transform);draw_rect(selected_bounds,color,false,3)

func _process(dt):
	if is_instance_valid(selected):queue_redraw()
	elif selected!=null:clear_selection()
	if actions!=null:actions.sync()
	for i in mini(socket.get_available_packet_count(),4):
		var bytes:=socket.get_packet()
		if bytes.size()>1024:continue
		var v=JSON.parse_string(bytes.get_string_from_utf8())
		if not v is Dictionary or v.get("token")!=token or not v.get("id") is String:continue
		var result: Dictionary={"ok":false,"message":"当前操作未登记。"}
		match v.get("action"):
			"locate-mode":
				if not v.get("enabled") is bool:continue
				picking=v.enabled
				if not picking:clear_selection()
				result={"ok":true,"enabled":picking,"message":"创作巡览：点击真实登记对象，或在空白地面标记世界位置。"}
			"mark-position":
				if not is_instance_valid(player):
					result={"ok":false,"message":"当前玩家节点已失效，请重新进入场景。"}
					print("R42_CONTROL_RESULT "+JSON.stringify({"id":v.id,"result":result}));continue
				result={"ok":mark_world(player.global_position),"message":"已显示真实玩家位置标记。" if not locked else "目标已锁定，请先解锁。"}
			"target-clear":
				clear_selection();result={"ok":true,"message":"已清除目标。"}
			"target-lock":
				if not v.get("enabled") is bool:continue
				locked=v.enabled;result={"ok":true,"enabled":locked}
			"reset":
				release_controls();result=reset_callback.call() if reset_callback.is_valid() else {"ok":false,"message":"当前工程未登记安全复位。"}
			"preview-visibility":
				if not v.get("visible") is bool:continue
				Engine.max_fps=visible_fps if v.visible else 10;result={"ok":true}
			"game-action":
				if actions!=null and v.get("operationId") is String and v.get("previewSession") is String and (v.get("actionsRevision") is int or v.get("actionsRevision") is float) and is_finite(v.actionsRevision) and float(v.actionsRevision)==floor(float(v.actionsRevision)):
					result=actions.execute(v.operationId,int(v.actionsRevision),v.previewSession)
		print("R42_CONTROL_RESULT "+JSON.stringify({"id":v.id,"result":result}))
	clock+=dt
	if clock>=1 and is_instance_valid(player):
		clock=0;print("R42_HEARTBEAT "+JSON.stringify({"position":[player.global_position.x,player.global_position.y],"previewMaxFps":Engine.max_fps,"physicsTicksPerSecond":Engine.physics_ticks_per_second,"creatorTour":true}))

func _exit_tree():
	if actions!=null:actions.clear()
	socket.close()
