extends Node
# One runtime per preview, using the existing authenticated UDP + stdout bridge.
var target_scene=""
var adapter_ref=""
var game
var adapter
var player
var socket=PacketPeerUDP.new()
var token=""
var session=""
var roster
var picking=false
# The user's own 定位对象 switch. View mode picks too, but leaving it must restore this (R6c: before, picking stayed on after 创作 -> 操作角色
# and every left click in play was swallowed by the pick, so mouse attacks / inventory / dialogue / skill-tree clicks never reached the game).
var locate_on=false
var locked=false
var selected={}
var origin=Vector2.ZERO
var ready_for_control=false
var pulse=0.0
var visible_cap=30
var draw_count=0
var actions_clock=0.0
class Marker extends Node2D:
	var core
	func _draw():
		var rect:Rect2=core.selection_rect()
		if rect.size!=Vector2.ZERO:
			draw_rect(rect,Color(0.18,1.0,0.76,0.12),true)
			draw_rect(rect,Color(0.18,1.0,0.76,1),false,2.5)
		if core.editor!=null:core.editor.draw_overlay(self)
var marker
var viewer
var editor
var tray
var diag=false
var diag_last=0
var diag_n=0
var diag_sum=0
var diag_max=0
var diag_clock=0
var shot_slot=0
func begin():
	process_mode=Node.PROCESS_MODE_ALWAYS
	token=OS.get_environment("KOKORA_R42_CONTROL_TOKEN")
	session=OS.get_environment("KOKORA_R5_PREVIEW_SESSION")
	if token.is_empty() or session.is_empty():fail("CREATOR_TOUR_OWNED_SESSION_REQUIRED");return
	if not ResourceLoader.exists(target_scene) or (adapter_ref!="@project" and not ResourceLoader.exists(adapter_ref)):fail("CREATOR_TOUR_RESOURCE_MISSING");return
	var adapter_script=load(get_script().resource_path.get_base_dir().path_join("automatic-adapter.gd") if adapter_ref=="@project" else adapter_ref)
	if not adapter_script or not adapter_script.can_instantiate():fail("CREATOR_TOUR_ADAPTER_INVALID");return
	adapter=adapter_script.new()
	if not adapter.has_method("prepare") or not adapter.has_method("enter") or not adapter.has_method("reset"):fail("CREATOR_TOUR_ADAPTER_INCOMPLETE");return
	get_tree().set_meta("kokora_creator_tour",true)
	var scene_fp0=FileAccess.get_sha256(target_scene)
	game=adapter.prepare(target_scene)
	if game==null:fail("CREATOR_TOUR_PROJECT_PROVIDER_MISSING_OR_AMBIGUOUS");return
	# View mode (free camera, click-to-select). The static snapshot must be taken before the scene enters the tree.
	viewer=load(get_script().resource_path.get_base_dir().path_join("viewer.gd")).new()
	diag=OS.get_environment("KOKORA_R5_DIAG")=="1";viewer.diag=diag
	viewer.snapshot(game)
	if not game is Node2D:fail("CREATOR_TOUR_2D_ADAPTER_REQUIRED");return
	# P0: like a normal run, current_scene must already be this scene while its _ready runs (game scripts call
	# get_tree().current_scene in _ready). tree_entered fires after the node is under root and before any _ready of the subtree.
	game.tree_entered.connect(func():get_tree().current_scene=game,CONNECT_ONE_SHOT)
	get_tree().root.add_child(game)
	if get_tree().current_scene!=game:get_tree().current_scene=game
	var result:Dictionary=adapter.enter(game,self)
	if result.get("ok")!=true:fail(str(result.get("code","CREATOR_TOUR_PLAYER_UNAVAILABLE")));return
	player=result.get("player")
	var view_only=result.get("viewOnly")==true
	if not view_only and (not is_instance_valid(player) or not player is Node2D):fail("CREATOR_TOUR_PLAYER_UNAVAILABLE");return
	origin=player.global_position if is_instance_valid(player) else Vector2.ZERO
	# Receive selection before game input; normal play never loads this runtime.
	get_tree().root.move_child(self,-1)
	var layer=CanvasLayer.new();layer.layer=110;add_child(layer)
	marker=Marker.new();marker.core=self;layer.add_child(marker)
	add_child(viewer);viewer.setup(self,game,player if is_instance_valid(player) else null);viewer.overlay_layer=layer
	editor=load(get_script().resource_path.get_base_dir().path_join("editor.gd")).new();add_child(editor);editor.setup(self,viewer,game,scene_fp0);viewer.editor=editor
	tray=load(get_script().resource_path.get_base_dir().path_join("tray.gd")).new();layer.add_child(tray);tray.setup(self,editor,viewer);viewer.tray=tray
	var actions_script=load(get_script().resource_path.get_base_dir().path_join("game-actions.gd"))
	roster=actions_script.new(session,target_scene,func(v):print("R71_GAME_ACTIONS "+JSON.stringify(v)))
	if adapter.has_method("register_actions"):adapter.register_actions(roster,game,self)
	if socket.bind(0,"127.0.0.1")!=OK:fail("CREATOR_TOUR_CONTROL_BIND_FAILED");return
	visible_cap=30
	Engine.max_fps=visible_cap
	RenderingServer.frame_post_draw.connect(_drawn)
	get_window().focus_exited.connect(release_inputs)
	get_window().size_changed.connect(fit_content_scale)
	ready_for_control=true
	if view_only:picking=true;viewer.set_mode(true);notice(str(result.get("notice","此场景没有可操作的角色，已进入创作模式")))
	print("R42_CONTROL_READY "+JSON.stringify({"port":socket.get_local_port(),"firstDrawSignal":true}))
	roster.sync(true)
	print("CREATOR_TOUR_READY "+JSON.stringify({"scene":target_scene,"player":[ppos().x,ppos().y],"physicsHz":Engine.physics_ticks_per_second,"maxFps":Engine.max_fps,"hasPlayer":is_instance_valid(player),"mode":"view" if viewer.active else "play"}))
	if DisplayServer.get_name()=="headless":return
	await RenderingServer.frame_post_draw
	print("P1_GAME_STAGE "+JSON.stringify({"stage":"first-draw","scene":target_scene,"ticksUs":Time.get_ticks_usec()}))

func fail(code):
	print("CREATOR_TOUR_FAILED "+JSON.stringify({"code":code}));push_error(code);get_tree().quit(4)
func _drawn():draw_count+=1
func release_inputs():
	for action in InputMap.get_actions():
		if Input.is_action_pressed(action):Input.action_release(action)
	if is_instance_valid(player) and player is CharacterBody2D:player.velocity=Vector2.ZERO
func _process(dt):
	if diag:
		var now=Time.get_ticks_usec()
		if diag_last>0:
			var ms=(now-diag_last)/1000.0
			diag_n+=1;diag_sum+=ms;diag_max=maxf(diag_max,ms)
		diag_last=now;diag_clock+=dt
		if diag_clock>=0.5:
			print("R5_DIAG "+JSON.stringify({"t":Time.get_unix_time_from_system(),"frames":diag_n,"avgMs":snappedf(diag_sum/maxf(diag_n,1),0.01),"maxMs":snappedf(diag_max,0.01),"view":viewer.active if viewer!=null else false,"zoom":viewer.cam.zoom.x if viewer!=null and viewer.cam!=null else 0,"focus":get_window().has_focus(),"selected":selected.get("kind","")}))
			diag_n=0;diag_sum=0;diag_max=0;diag_clock=0
	if not ready_for_control:return
	if not is_instance_valid(game) or get_tree().current_scene!=game:
		clear_target();roster.clear();ready_for_control=false;fail("CREATOR_TOUR_SCENE_CHANGED_REENTER_REQUIRED");return
	if viewer!=null and viewer.active:release_inputs()
	var handled=0
	while socket.get_available_packet_count()>0 and handled<32:
		handled+=1
		var value=JSON.parse_string(socket.get_packet().get_string_from_utf8())
		if not value is Dictionary or value.get("token")!=token or not value.get("id") is String:continue
		var action=value.get("action","")
		var result={"ok":false,"message":"当前巡览未登记此控制操作。"}
		match action:
			"view-base":
				var bs=value.get("size")
				if bs is Array and bs.size()==2 and (bs[0] is int or bs[0] is float) and (bs[1] is int or bs[1] is float) and bs[0]>=1 and bs[1]>=1:
					view_base=Vector2(bs[0],bs[1]);fit_content_scale();result={"ok":true}
				else:result={"ok":false,"message":"画面基准尺寸无效。"}
			"preview-visibility":
				Engine.max_fps=visible_cap if value.get("visible")==true else 10
				if value.get("visible")!=true:release_inputs()
				result={"ok":true}
			"reset":
				release_inputs()
				if is_instance_valid(player):result=adapter.reset(game,player,origin)
				else:result={"ok":false,"message":"此场景没有可操作的角色，没有可复位的对象。"}
			"view-mode":
				result=viewer.set_mode(value.get("enabled")==true)
				picking=locate_on or viewer.active
			"view-camera-reset":result=viewer.reset_camera()
			"edit-allow":result=editor.set_allow(value)
			"edit-op":result=edit_op(str(value.get("op","")))
			"edit-collect":result=editor.collect()
			"edit-inspect":result=editor.inspect(value.get("path",""))
			"edit-commit":result=editor.commit(str(value.get("fp","")))
			"edit-lock":result=editor.set_locked(value.get("enabled")==true)
			"tray-set":result=editor.tray_set(value)
			"tray-preview":result=editor.tray_preview(value)
			"tray-placed":result=editor.place_result(value)
			"tray-prefs":result=tray.set_prefs(value)
			"edit-wiring-list":result=editor.wiring_list()
			"edit-select-instance":result=viewer.select_instance()
			"view-shot":
				shoot(str(value.id),value.get("overlay")==true)
				continue
			"locate-mode":
				locate_on=value.get("enabled")==true;picking=locate_on or (viewer!=null and viewer.active)
				if not picking:clear_target()
				result={"ok":true,"enabled":picking,"message":"AI选取已开启，点击真实对象或空白地面。" if picking else "AI选取已关闭。"}
			"target-lock":locked=value.get("enabled")==true;result={"ok":true,"enabled":locked}
			"target-clear":clear_target();result={"ok":true}
			"mark-position":
				if locked:result={"ok":false,"message":"当前目标已锁定，请先解锁。"}
				elif not is_instance_valid(player):result={"ok":false,"message":"此场景没有角色；请在创作模式里点选画面上的位置。"}
				else:select_position(player.global_position,"玩家当前位置");result={"ok":true,"message":"已标记实际玩家世界坐标。"}
			"game-action":result=roster.execute(str(value.get("operationId","")),int(value.get("actionsRevision",-1)),str(value.get("previewSession","")))
		print("R42_CONTROL_RESULT "+JSON.stringify({"id":value.id,"result":result}))
	actions_clock+=dt
	if actions_clock>=0.25:actions_clock=0;roster.sync()
	if not selected.is_empty() and selected.get("kind")=="node" and not is_instance_valid(selected.get("node")):clear_target()
	if is_instance_valid(marker):marker.queue_redraw()
	if adapter.has_method("tick"):adapter.tick(game,dt)
	pulse+=dt
	if pulse>=1.0:
		pulse=0.0
		var state=adapter.observe(game,player) if adapter.has_method("observe") else {}
		state.merge({"scene":target_scene,"player":[ppos().x,ppos().y],"worldToCanvas":transform(game.get_canvas_transform()),"viewportToScreen":transform(game.get_viewport().get_screen_transform()),"viewport":vec(game.get_viewport_rect().size),"window":vec(Vector2(get_window().size)),"drawCount":draw_count,"physicsFrames":Engine.get_physics_frames(),"maxFps":Engine.max_fps,"physicsHz":Engine.physics_ticks_per_second,"picking":picking,"locked":locked,"selectedId":selected.get("id",""),"viewMode":viewer.active,"hasPlayer":is_instance_valid(player),"zoom":viewer.cam.zoom.x if viewer.active else 0.0},true)
		print("R42_HEARTBEAT "+JSON.stringify(state))
# Picture stability (OPEN: 画面稳定原则): when the Hub shows the game smaller than its creating-state size at the SAME aspect ratio (a communication panel is open), the whole
# picture is scaled by window width / base width (content_scale_factor, on top of whatever stretch the game has), so the user sees the same framing, smaller - not a cropped
# or enlarged view of the world. Any other window size (the user resizing the app, a different aspect) keeps factor 1.
var view_base=Vector2.ZERO
func fit_content_scale():
	var w=get_window()
	var f=tray.content_factor(Vector2(w.size),view_base) if tray!=null else 1.0
	if not is_equal_approx(w.content_scale_factor,f):w.content_scale_factor=f
func ppos():return player.global_position if is_instance_valid(player) else (viewer.cam.global_position if viewer!=null and viewer.cam!=null else Vector2.ZERO)
func vec(v):return [v.x,v.y]
func transform(t):return [t.x.x,t.x.y,t.y.x,t.y.y,t.origin.x,t.origin.y]
func clear_target():
	selected.clear();locked=false
	if editor!=null:editor.clear_selection()
	print("R5_TARGET_CLEARED "+JSON.stringify({"reason":"cleared-or-scene-ended"}))
func packet(value):
	value.merge({"schemaVersion":1,"kind":"selection","previewSession":session,"scenePath":target_scene},true)
	print("R5_TARGET "+JSON.stringify(value))
func select_position(point:Vector2,title="地面位置"):
	selected={"kind":"position","point":point,"id":"marked-position"}
	packet({"type":"position","id":"marked-position","name":title,"resourcePath":target_scene,"resourcePointer":null,"nodePath":".","worldPosition":vec(point)})
func shoot(id,overlay):
	shot_slot=(shot_slot+1)%10
	var r=await viewer.screenshot("user://kokora-view-%08d.png"%shot_slot,overlay)
	print("R42_CONTROL_RESULT "+JSON.stringify({"id":id,"result":r}))
func select_view(info,node):
	if locked:return
	var src=info.source
	var relative=info.path
	var cell=info.cell
	var extra=("@"+str(cell)) if cell!=null else ""
	var id=str(node.get_meta("kokora_target_id","node-"+(target_scene+"#"+relative+extra).sha256_text().substr(0,24)))
	var tex=str(info.texture)
	var title=str(node.get_meta("kokora_name",node.get_meta("display_name",tex.get_file().get_basename() if tex!="" else node.name)))
	var block=viewer.block_info(node) if viewer!=null else {}
	if not block.is_empty():title=str(block.name)
	var resource=str(src.resource)
	if resource=="":
		resource=target_scene
		if node.get_script() and node.get_script().resource_path.begins_with("res://"):resource=node.get_script().resource_path
	selected={"kind":"rect","rect":info.rect,"node":node,"id":id}
	packet({"type":"character" if node is CharacterBody2D else "scene_object","id":id,"name":title.substr(0,120),"resourcePath":resource,"resourcePointer":src.pointer,"nodePath":relative,"worldPosition":vec(info.world),"nodeClass":str(info["class"]),"texture":tex,"size":vec(info.size),"sourceClass":str(src.cls),"sourceNote":str(src.note).substr(0,200)})
	if editor!=null:editor.on_select(node,info)
func view_nothing(world):
	select_position(world,"画面位置")
	if editor!=null:editor.clear_selection()
func edit_op(op):
	match op:
		"flip-h":return editor.flip("h")
		"flip-v":return editor.flip("v")
		"to-front":return editor.order_selected(true)
		"to-back":return editor.order_selected(false)
		"delete":return editor.delete_selected()
		"undo":return editor.undo()
		"redo":return editor.redo()
		"discard":return editor.discard()
	return {"ok":false,"message":"未知的编辑操作。"}
func select_item(id:String,title:String,source:String,pointer:String,control):
	if not picking or locked:return
	selected={"kind":"item","control":control,"id":id}
	packet({"type":"item","id":id,"name":title,"resourcePath":source,"resourcePointer":pointer,"nodePath":null,"worldPosition":null})
func _input(event):
	if ready_for_control and viewer!=null and viewer.active:
		if viewer.handle_input(event):get_viewport().set_input_as_handled()
		return
	if not ready_for_control or not picking or not event is InputEventMouseButton or event.button_index!=MOUSE_BUTTON_LEFT or not event.pressed:return
	if locked:get_viewport().set_input_as_handled();return
	# Existing Godot UI retains ownership of its own clicks.
	if adapter.has_method("ui_open") and adapter.ui_open(game):return
	var query=PhysicsPointQueryParameters2D.new();query.position=game.get_canvas_transform().affine_inverse()*event.position;query.collide_with_areas=true;query.collide_with_bodies=true
	print("R51_PICK "+JSON.stringify({"viewportPoint":vec(event.position),"worldPoint":vec(query.position),"viewport":vec(game.get_viewport_rect().size),"window":vec(Vector2(get_window().size))}))
	# Visible registered visuals take precedence over oversized interaction areas.
	# Transparent pixels never select an unrelated object behind the clicked actor.
	var nodes=[]
	var visuals=adapter.visual_targets(game) if adapter.has_method("visual_targets") else []
	for object in visuals:
		if is_instance_valid(object) and visual_hit(object,event.position) and not nodes.has(object):nodes.append(object)
	if nodes.size()==1:select_node(nodes[0])
	elif nodes.size()>1:notice("未能精确识别：此处有多个可见对象，请点击目标的独立可见部位。")
	else:
		var hits=game.get_world_2d().direct_space_state.intersect_point(query,32)
		for hit in hits:
			var object=hit.collider
			if adapter.has_method("selection_node"):object=adapter.selection_node(game,object)
			# Unregistered, invisible terrain geometry is a location, not a named object.
			if object is StaticBody2D and not object.has_meta("kokora_target_id"):continue
			if is_instance_valid(object) and object is Node2D and not nodes.has(object):nodes.append(object)
		if nodes.size()==1:select_node(nodes[0])
		elif nodes.is_empty():select_position(query.position)
		else:notice("未能精确识别：此处有多个碰撞对象。")
	get_viewport().set_input_as_handled()
func notice(text):print("R5_TARGET_NOTICE "+JSON.stringify({"message":text}))
func select_node(node):
	var source=target_scene
	if node.get_script() and node.get_script().resource_path.begins_with("res://"):source=node.get_script().resource_path
	var relative=str(game.get_path_to(node))
	if relative.begins_with(".."):notice("未能精确识别：对象不属于当前场景。");return
	var id=str(node.get_meta("kokora_target_id","node-"+(target_scene+"#"+relative).sha256_text().substr(0,24)))
	var title=str(node.get_meta("kokora_name",node.get_meta("display_name",node.name)))
	selected={"kind":"node","node":node,"id":id}
	packet({"type":"character" if node is CharacterBody2D else "scene_object","id":id,"name":title,"resourcePath":source,"resourcePointer":null,"nodePath":relative,"worldPosition":vec(node.global_position)})
func visual_hit(node,point:Vector2)->bool:
	var stack=[node];var count=0
	while not stack.is_empty() and count<96:
		var n=stack.pop_back();count+=1
		if n is Sprite2D and n.is_visible_in_tree() and n.is_pixel_opaque(n.get_global_transform_with_canvas().affine_inverse()*point):return true
		if n is AnimatedSprite2D and n.is_visible_in_tree() and n.sprite_frames and n.sprite_frames.has_animation(n.animation):
			var tex=n.sprite_frames.get_frame_texture(n.animation,n.frame)
			if tex:
				var size=tex.get_size();var local=n.get_global_transform_with_canvas().affine_inverse()*point-n.offset+(size*.5 if n.centered else Vector2.ZERO)
				if n.flip_h:local.x=size.x-local.x-1
				if n.flip_v:local.y=size.y-local.y-1
				if Rect2(Vector2.ZERO,size).has_point(local):
					var image=tex.get_image()
					if image and not image.is_empty() and image.get_pixelv(Vector2i(local)).a>.1:return true
		for child in n.get_children():
			if not child is CanvasLayer and not child is Control:stack.append(child)
	return false
func node_rect(node)->Rect2:
	var found:Rect2=Rect2()
	var stack=[node]
	var count=0
	while not stack.is_empty() and count<96:
		var n=stack.pop_back();count+=1
		if n is Sprite2D and n.is_visible_in_tree():
			var rect:Rect2=n.get_global_transform_with_canvas()*n.get_rect();found=rect if found.size==Vector2.ZERO else found.merge(rect)
		elif n is AnimatedSprite2D and n.is_visible_in_tree() and n.sprite_frames and n.sprite_frames.has_animation(n.animation):
			var texture=n.sprite_frames.get_frame_texture(n.animation,n.frame)
			if texture:
				var size=texture.get_size();var local=Rect2(n.offset-(size*.5 if n.centered else Vector2.ZERO),size)
				var rect:Rect2=n.get_global_transform_with_canvas()*local;found=rect if found.size==Vector2.ZERO else found.merge(rect)
		elif n is CollisionShape2D and n.shape:
			var rect:Rect2=n.get_global_transform_with_canvas()*n.shape.get_rect();found=rect if found.size==Vector2.ZERO else found.merge(rect)
		for child in n.get_children():
			if not child is Camera2D:stack.append(child)
	return found.grow(4) if found.size!=Vector2.ZERO else Rect2(node.get_global_transform_with_canvas().origin-Vector2(12,12),Vector2(24,24))
func selection_rect()->Rect2:
	if selected.is_empty():return Rect2()
	match selected.kind:
		"node":return node_rect(selected.node) if is_instance_valid(selected.node) else Rect2()
		"item":return selected.control.get_global_rect().grow(4) if is_instance_valid(selected.control) and selected.control.is_visible_in_tree() else Rect2()
		"position":return Rect2(game.get_canvas_transform()*selected.point-Vector2(12,12),Vector2(24,24))
		"rect":
			var ct=game.get_canvas_transform()
			var r:Rect2=viewer.world_rect_of(selected.node) if is_instance_valid(selected.get("node")) else selected.rect
			return Rect2(ct*r.position,r.size*ct.get_scale()).grow(3)
	return Rect2()
func _exit_tree():
	socket.close()
	if roster:roster.clear()
	selected.clear()
