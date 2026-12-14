extends SceneTree
# Offline bounded creator resource read/write. No Save/WorldState mutations.
var job: Dictionary
var game
func semantic_assets(content):
	var assets=[]
	var semantic=content.creator.get("semantic",{})
	for d in semantic.get("definitions",{}).values():
		assets.append(d.asset)
		for clip in d.asset.get("animationStates",[]):
			for frame in clip.frames:assets.append({"assetId":frame.sha256,"sha256":frame.sha256,"ref":frame.ref})
	for v in semantic.get("rooms",{}).values():
		for key in ["cover","background"]:
			if v.has(key):assets.append(v[key])
		assets.append_array(v.get("references",[]))
	return assets
func _initialize():
	run.call_deferred()
func result(value):
	print("METROIDVANIA_ADAPTER_JSON:",JSON.stringify(value))
	if game: game.queue_free()
	quit(0)
func reject(code):
	result({"error":code})
func map_text(content):
	var lines=["$ln;Minimum Runtime",""]
	for r in content.rooms.values():
		var borders=[0,0,0,0]
		var directions=[Vector2i.RIGHT,Vector2i.DOWN,Vector2i.LEFT,Vector2i.UP]
		for link in content.connections.values():
			if link.source.room_id!=r.id: continue
			var cell=content.rooms[link.target.room_id].cell
			var side=directions.find(Vector2i(cell[0]-r.cell[0],cell[1]-r.cell[1]))
			if side<0: return ""
			borders[side]=1
		var uid=ResourceLoader.get_resource_uid(r.scene)
		if uid==-1: return ""
		lines.append("[%d,%d,%d]" % [r.cell[0],r.cell[1],r.cell[2]])
		lines.append("%d,%d,%d,%d|||%s" % [borders[0],borders[1],borders[2],borders[3],ResourceUID.id_to_text(uid)])
	return "\n".join(lines)+"\n"
func run():
	job=JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0]))
	var root_path=ProjectSettings.globalize_path("res://").replace("\\","/").trim_suffix("/")
	if root_path.to_lower()!=job.project_root.replace("\\","/").trim_suffix("/").to_lower(): reject("PROJECT_IDENTITY_MISMATCH");return
	var content=JSON.parse_string(FileAccess.get_file_as_string("res://content.json"))
	if content.creator.project_id!=job.project_id or content.creator.profile_id!=job.profile_id: reject("PROJECT_IDENTITY_MISMATCH");return
	if job.mode=="initialize_blank":
		if content.creator.revision!=0 or content.rooms.size()!=1 or not content.connections.is_empty() or not content.creator.has("world_layout"): reject("PROJECT_IDENTITY_MISMATCH");return
		for r in content.rooms.values():
			if ResourceLoader.get_resource_uid(r.scene)==-1:
				var uid=ResourceUID.create_id()
				if ResourceSaver.set_uid(r.scene,uid)!=OK: reject("UNKNOWN");return
				ResourceUID.add_id(uid,r.scene)
		var text=map_text(content)
		if text=="": reject("MAP_PROJECTION_INVALID");return
		var file=FileAccess.open("res://MapData.txt",FileAccess.WRITE)
		if not file: reject("NOT_APPLIED");return
		file.store_string(text);file.flush()
		if file.get_error()!=OK: reject("UNKNOWN");return
		file.close();result({"status":"BLANK_MAP_INITIALIZED"});return
	if job.mode=="write":
		if FileAccess.get_sha256("res://content.json")!=job.content_hash or FileAccess.get_sha256("res://MapData.txt")!=job.map_hash: reject("STALE_STATE");return
		if job.has("semantic_hash") and job.semantic_hash!=null and FileAccess.get_sha256("res://kokora-semantic-layer.gd")!=job.semantic_hash: reject("STALE_STATE");return
		if job.definition.creator.project_id!=content.creator.project_id or job.definition.creator.profile_id!=content.creator.profile_id or job.definition.creator.revision!=content.creator.revision+1: reject("STALE_STATE");return
		# Check every old scene before creating any new resource; never overwrite a Room.
		for ref in job.get("room_hashes",{}):
			if FileAccess.get_sha256(ref)!=job.room_hashes[ref]: reject("STALE_STATE");return
		for rel in job.get("runtime_parameters",{}):
			if rel not in ["enemy.gd","room.gd"] or FileAccess.get_sha256("res://"+rel)!=job.runtime_parameters[rel].expected:reject("STALE_STATE");return
		if job.definition.creator.has("semantic"):
			for asset in semantic_assets(job.definition):
				if FileAccess.get_sha256(asset.ref)!=asset.sha256 or Image.load_from_file(asset.ref)==null:reject("ASSET_SOURCE_CHANGED");return
			# Prepare every existing Room before any presentation file is written.
			for r in job.definition.rooms.values():
				if FileAccess.file_exists(r.scene) and not FileAccess.get_file_as_string(r.scene).contains("[node name="):reject("ROOM_RESOURCE_INVALID");return
			var layer=FileAccess.open("res://kokora-semantic-layer.gd",FileAccess.WRITE)
			if not layer:reject("NOT_APPLIED");return
			layer.store_string(job.semantic_script);layer.flush();layer.close()
		for rel in job.get("runtime_parameters",{}):
			var upgrade=job.runtime_parameters[rel]
			if upgrade.expected==upgrade.sha256:continue
			var component=FileAccess.open("res://"+rel,FileAccess.WRITE)
			if not component:reject("UNKNOWN");return
			component.store_string(upgrade.source);component.flush();component.close()
			if FileAccess.get_sha256("res://"+rel)!=upgrade.sha256:reject("UNKNOWN");return
		var new_rooms=[]
		for r in job.definition.rooms.values():
			if content.rooms.has(r.id):
				if content.rooms[r.id].scene!=r.scene: reject("STALE_STATE");return
			else:
				if FileAccess.file_exists(r.scene): reject("STALE_STATE");return
				new_rooms.append(r)
		for r in new_rooms:
			var uid=ResourceUID.create_id()
			var scene='[gd_scene load_steps=3 format=3 uid="%s"]\n[ext_resource type="Script" path="res://room.gd" id="1"]\n[ext_resource type="Script" path="res://addons/MetroidvaniaSystem/Scripts/RoomInstance.gd" id="2"]\n[node name="Room" type="Node2D"]\nscript = ExtResource("1")\nroom_id = "%s"\n[node name="MetSysRoom" type="Node2D" parent="."]\nscript = ExtResource("2")\n' % [ResourceUID.id_to_text(uid),r.id]
			var resource_file=FileAccess.open(r.scene,FileAccess.WRITE)
			if not resource_file: reject("UNKNOWN");return
			resource_file.store_string(scene);resource_file.flush()
			if resource_file.get_error()!=OK: reject("UNKNOWN");return
			resource_file.close();ResourceUID.add_id(uid,r.scene)
		if job.definition.creator.has("semantic"):
			for r in job.definition.rooms.values():
				var scene_text=FileAccess.get_file_as_string(r.scene)
				if scene_text.contains('id="kokora_semantic"'):continue
				var count_regex=RegEx.new();count_regex.compile("load_steps=(\\d+)")
				var found=count_regex.search(scene_text)
				# load_steps is optional in a valid Godot scene.
				if found:scene_text=scene_text.replace(found.get_string(),"load_steps="+str(int(found.get_string(1))+1))
				var index=scene_text.find("[node name=")
				scene_text=scene_text.insert(index,'[ext_resource type="Script" path="res://kokora-semantic-layer.gd" id="kokora_semantic"]\n')
				scene_text+='\n[node name="KokoraSemanticVisuals" type="Node" parent="."]\nscript = ExtResource("kokora_semantic")\n'
				var resource_file=FileAccess.open(r.scene,FileAccess.WRITE)
				if not resource_file:reject("UNKNOWN");return
				resource_file.store_string(scene_text);resource_file.flush();resource_file.close()
		var text=map_text(job.definition)
		if text=="": reject("UNKNOWN" if not new_rooms.is_empty() else "MAP_PROJECTION_INVALID");return
		var file=FileAccess.open("res://content.json.adapter.tmp",FileAccess.WRITE)
		if not file: reject("UNKNOWN" if not new_rooms.is_empty() else "NOT_APPLIED");return
		file.store_string(JSON.stringify(job.definition,"\t"));file.flush()
		var status=file.get_error();file.close()
		if status!=OK: reject("UNKNOWN" if not new_rooms.is_empty() else "NOT_APPLIED");return
		if DirAccess.rename_absolute(ProjectSettings.globalize_path("res://content.json.adapter.tmp"),ProjectSettings.globalize_path("res://content.json"))!=OK: reject("UNKNOWN" if not new_rooms.is_empty() else "NOT_APPLIED");return
		file=FileAccess.open("res://MapData.txt",FileAccess.WRITE)
		if not file: reject("UNKNOWN");return
		file.store_string(text);file.flush();status=file.get_error();file.close()
		if status!=OK: reject("UNKNOWN");return
		result({"status":"WRITTEN_NOT_YET_READBACK"});return
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await process_frame
	if not game.registry.validate(): reject("NATIVE_REGISTRY_INVALID:"+game.registry.diagnostic);return
	var rooms=[]
	var room_hashes={}
	var asset_resources={}
	for asset in semantic_assets(content):asset_resources[asset.assetId]={"sha256":FileAccess.get_sha256(asset.ref),"present":FileAccess.file_exists(asset.ref)}
	for r in game.registry.content.rooms.values():
		var instance=load(r.scene).instantiate()
		if instance.get("room_id")!=r.id or not instance.has_node("MetSysRoom"): instance.free();reject("ROOM_IDENTITY_MISMATCH");return
		instance.process_mode=Node.PROCESS_MODE_DISABLED
		game.add_child(instance)
		await physics_frame
		var native=[]
		var physical_solids=[]
		for node in instance.get_children():
			if not node.has_meta("object_id"): continue
			var fact={"id":String(node.get_meta("object_id")),"position":[node.position.x,node.position.y],"node_class":node.get_class(),"node_path":String(instance.get_path_to(node)),"scene_ref":r.scene}
			if node is StaticBody2D:
				var size=node.get_child(0).shape.size
				fact.size=[size.x,size.y]
				fact.position=[node.position.x-size.x/2,node.position.y-size.y/2]
				physical_solids.append(Rect2(node.position-size/2,size))
			elif node is CharacterBody2D:
				fact.patrol=[node.patrol_min,node.patrol_max]
				fact.health=node.hp
				fact.speed=node.speed
				fact.damage=node.get("contact_damage")
			elif node is Area2D:
				fact.trigger_size=[node.get_child(0).shape.size.x,node.get_child(0).shape.size.y]
				fact.body_signal_connections=node.body_entered.get_connections().size()
				for key in ["gate_id","kind","value","connection_id"]:
					if node.has_meta(key): fact[key]=node.get_meta(key)
			elif node is Marker2D:
				fact.entrance_key=node.get_meta("entrance_key")
				fact.facing=node.get_meta("facing")
			var semantic_visuals=[]
			for art in node.get_children():
				if (art is Sprite2D or art is AnimatedSprite2D) and art.has_meta("semantic_asset_id"):
					var texture=art.texture if art is Sprite2D else art.sprite_frames.get_frame_texture(art.animation,0)
					var clips=[]
					if art is AnimatedSprite2D:
						for clip in art.sprite_frames.get_animation_names():clips.append({"name":String(clip),"frames":art.sprite_frames.get_frame_count(clip),"fps":art.sprite_frames.get_animation_speed(clip),"loop":art.sprite_frames.get_animation_loop(clip)})
					semantic_visuals.append({"clips":clips,"opacity":art.modulate.a,"layer":art.z_index,"assetId":art.get_meta("semantic_asset_id"),"sha256":art.get_meta("source_sha256"),"size":[texture.get_width()*art.scale.x,texture.get_height()*art.scale.y],"offset":[art.position.x,art.position.y],"flip":art.flip_h})
			if not semantic_visuals.is_empty():fact.semantic_visuals=semantic_visuals
			fact.collision_nodes=node.find_children("*","CollisionShape2D",true,false).size()
			native.append(fact)
		var safe=[]
		for key in r.entrances:
			var point=game.registry.vec(r.entrances[key].position)
			var standing=Rect2(point-Vector2(14,64.1),Vector2(28,64))
			var clear=true
			var supported=false
			for rect in physical_solids:
				if rect.intersects(standing): clear=false
				if absf(point.y-rect.position.y)<0.2 and point.x-14>=rect.position.x and point.x+14<=rect.end.x: supported=true
			safe.append({"entrance_id":r.entrances[key].id,"clearance":clear,"support":supported,"registry_safe":game.registry.safe({"room_id":r.id,"entrance_id":key})})
		var helper_size=instance.get_node("MetSysRoom").get_size()
		room_hashes[r.scene]=FileAccess.get_sha256(r.scene)
		rooms.append({"room_id":r.id,"root_identity":instance.room_id,"scene_ref":r.scene,"resource_uid":ResourceUID.id_to_text(ResourceLoader.get_resource_uid(r.scene)),"native":native,"safe_entries":safe,"helper_size":[helper_size.x,helper_size.y],"native_neighbors":game.registry.native_neighbors(r.id)})
		game.remove_child(instance);instance.free()
	result({"engine":Engine.get_version_info().string,"project_id":content.creator.project_id,"definition":content,"asset_resources":asset_resources,"rooms":rooms,"room_hashes":room_hashes,"camera_view":[ProjectSettings.get_setting("display/window/size/viewport_width"),ProjectSettings.get_setting("display/window/size/viewport_height")],"content_hash":FileAccess.get_sha256("res://content.json"),"map_hash":FileAccess.get_sha256("res://MapData.txt"),"player_save_read":false})
