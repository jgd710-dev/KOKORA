extends Node
# Presentation only. Existing Toolkit room.gd owns all colliders and gameplay.
var initialized=false
func _ready():
	configure.call_deferred()
func configure():
	if initialized:return
	initialized=true
	var room=get_parent()
	var game=room.get_parent()
	var content=game.registry.content
	var semantic=content.creator.get("semantic",{})
	var bindings=semantic.get("instances",{})
	for id in bindings:
		var binding=bindings[id]
		var definition=semantic.definitions[binding.definitionId]
		if definition.capability=="DECORATION":continue
		for child in room.get_children():
			if String(child.get_meta("object_id",""))!=id:continue
			var offset=Vector2.ZERO
			var logical_size=binding.asset.get("displaySize",binding.asset.size)
			var size=Vector2(logical_size[0],logical_size[1])
			if child is StaticBody2D:
				size=child.get_child(0).shape.size
			else:
				offset=size/2-Vector2(binding.asset.pivot[0],binding.asset.pivot[1])*size/Vector2(binding.asset.size[0],binding.asset.size[1])
				if definition.capability in ["ONE_TIME_REWARD","CHECKPOINT","ABILITY_PICKUP","ENTRANCE"] and binding.asset.anchor in ["BOTTOM_CENTER","FEET_CENTER"]:offset.y+=38
			attach(child,binding.asset,size,offset,id)
	for m in semantic.get("decorations",{}).values():
		if m.room_id!=room.room_id:continue
		var node=Node2D.new()
		node.position=Vector2(m.position[0],m.position[1])
		node.set_meta("object_id",m.instance_id)
		room.add_child(node)
		var a=bindings[m.instance_id].asset
		var size=Vector2(m.properties.size[0],m.properties.size[1])*Vector2(m.properties.scale[0],m.properties.scale[1])
		var pivot=Vector2(a.pivot[0],a.pivot[1])*size/Vector2(a.size[0],a.size[1])
		var art=attach(node,a,size,size/2-pivot,m.instance_id)
		art.flip_h=m.properties.flip
		art.modulate.a=m.properties.get("opacity",1.0)
		art.z_index=m.properties.get("layer",1)
	var visual=semantic.get("rooms",{}).get(room.room_id,{})
	if visual.has("background"):
		var bounds=content.rooms[room.room_id].bounds[1]
		var size=Vector2(bounds[0],bounds[1])
		var art=attach(room,visual.background,size,size/2,room.room_id+":background")
		art.z_index=-19
func attach(parent,asset,size,offset,id):
	var image=Image.load_from_file(asset.ref)
	if not image:return null
	var art
	if not asset.get("animationStates",[]).is_empty():
		art=AnimatedSprite2D.new()
		var frames=SpriteFrames.new()
		frames.remove_animation("default")
		for clip in asset.animationStates:
			frames.add_animation(clip.name)
			frames.set_animation_speed(clip.name,clip.fps)
			frames.set_animation_loop(clip.name,clip.loop)
			for frame in clip.frames:
				var img=Image.load_from_file(frame.ref)
				if img:frames.add_frame(clip.name,ImageTexture.create_from_image(img))
		art.sprite_frames=frames
		var names={}
		for clip_name in frames.get_animation_names():names[String(clip_name).to_lower()]=clip_name
		art.set_meta("motion_clips",names)
		art.play(names.get("idle",asset.animationStates[0].name))
	else:
		art=Sprite2D.new()
		art.texture=ImageTexture.create_from_image(image)
	art.scale=size/Vector2(image.get_size())
	art.position=offset
	art.set_meta("semantic_asset_id",asset.assetId)
	art.set_meta("source_sha256",FileAccess.get_sha256(asset.ref))
	art.set_meta("instance_id",id)
	art.z_index=1
	parent.add_child(art)
	return art
func _process(_delta):
	# The existing Starter visual layer may attach its defaults after room creation.
	# Suppress only the superseded appearance, leaving all gameplay nodes untouched.
	for child in get_parent().get_children():
		if not child.has_meta("object_id"):continue
		var bound=false
		for art in child.get_children():
			if art.has_meta("semantic_asset_id"):
				bound=true
				if art is AnimatedSprite2D and child is CharacterBody2D:
					var clips=art.sprite_frames
					var names=art.get_meta("motion_clips",{})
					var moving=absf(child.velocity.x)>1
					var next=names.get("run",names.get("walk","")) if moving else names.get("idle","")
					if clips.has_animation(next) and art.animation!=next:art.play(next)
		if bound:
			for art in child.get_children():
				if art is Polygon2D or art is Sprite2D and not art.has_meta("semantic_asset_id"):art.hide()
