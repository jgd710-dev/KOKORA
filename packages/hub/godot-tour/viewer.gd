extends Node
# View mode of the creator tour: free camera, click-to-select, highlight, screenshot. Read-only: it never writes game files and never changes
# scene nodes except to freeze/restore the player and to switch the current camera. The game's own input is not forwarded to the player while
# view mode is on, and the world stays frozen (the tour already froze it).
const ZOOM_MIN=0.1
const ZOOM_MAX=8.0
const ZOOM_STEP=1.15
const ID_KEYS=["id","uid","uuid","guid","key","name","instance_id","object_id","node_id"]
const BG_WORDS=["background","backdrop","parallax","skybox","sky","far","midground"]
const IMAGE_EXT=[".png",".webp",".jpg",".svg"]
var core
var game
var actor
var active=false
var cam
var prev_cam=null
var home_pos=Vector2.ZERO
var home_zoom=Vector2.ONE
var panning=false
var static_ids={}
var data_index=null
var index_files=null
var index_pos=0
var index_done=false
var saved={}
var overlay_layer=null
var last_pick={}
var diag=false
var editor=null
var tray=null

func snapshot(root):
	# Nodes that exist in the scene file (and its nested instances) before any _ready ran. Called before the scene enters the tree.
	for n in [root]+root.find_children("*","Node",true,false):
		var where="main"
		if n!=root and n.owner!=root:
			var c=n;where="nested"
			while c!=null and c!=root:
				if c.scene_file_path!="":where=c.scene_file_path;break
				c=c.get_parent()
		static_ids[n.get_instance_id()]=where

func setup(core_,game_,actor_):
	core=core_;game=game_;actor=actor_
	process_mode=Node.PROCESS_MODE_ALWAYS
	cam=Camera2D.new();cam.name="KokoraViewCamera";cam.enabled=false;cam.ignore_rotation=true
	cam.limit_left=-10000000;cam.limit_top=-10000000;cam.limit_right=10000000;cam.limit_bottom=10000000
	add_child(cam)

func vp_size():
	return game.get_viewport().get_visible_rect().size

func world_of(screen):
	return game.get_viewport().get_canvas_transform().affine_inverse()*screen

# ---------- mode ----------
func set_mode(on):
	if on==active:return {"ok":true,"mode":"view" if active else "play","message":"模式未变化。"}
	if on:
		prev_cam=game.get_viewport().get_camera_2d()
		var center=Vector2.ZERO
		var zoom=Vector2.ONE
		if is_instance_valid(prev_cam):
			center=prev_cam.get_screen_center_position();zoom=prev_cam.zoom
		elif is_instance_valid(actor):
			center=actor.global_position
		else:
			var fit=fit_bounds()
			center=fit.center;zoom=Vector2(fit.zoom,fit.zoom)
		home_pos=center;home_zoom=zoom
		cam.global_position=center;cam.zoom=zoom;cam.enabled=true;cam.make_current()
		freeze_actor(true)
		active=true
		core.release_inputs()
		return {"ok":true,"mode":"view","message":"已进入创作模式：中键或右键拖动平移，滚轮缩放，左键点选；游戏按键不再传给角色。"}
	active=false;panning=false
	cam.enabled=false
	if is_instance_valid(prev_cam):prev_cam.make_current()
	freeze_actor(false)
	prev_cam=null
	return {"ok":true,"mode":"play","message":"已回到操作角色，原镜头和角色状态已恢复。"}

func freeze_actor(on):
	if not is_instance_valid(actor):return
	if on:
		saved={"process":actor.is_processing(),"physics":actor.is_physics_processing(),"input":actor.is_processing_input(),"unhandled":actor.is_processing_unhandled_input(),"velocity":actor.get("velocity") if "velocity" in actor else null}
		for key in ["controls_enabled","active"]:
			if has_prop(actor,key):saved[key]=actor.get(key);actor.set(key,false)
		actor.set_process(false);actor.set_physics_process(false);actor.set_process_input(false);actor.set_process_unhandled_input(false)
		if "velocity" in actor:actor.velocity=Vector2.ZERO
	else:
		actor.set_process(saved.get("process",true));actor.set_physics_process(saved.get("physics",true));actor.set_process_input(saved.get("input",true));actor.set_process_unhandled_input(saved.get("unhandled",true))
		for key in ["controls_enabled","active"]:
			if saved.has(key):actor.set(key,saved[key])
		if saved.get("velocity")!=null and "velocity" in actor:actor.velocity=saved["velocity"]
		saved={}

func has_prop(o,key):
	for p in o.get_property_list():
		if p.name==key:return true
	return false

func reset_camera():
	if not active:return {"ok":false,"message":"只有创作模式可以复位镜头。"}
	cam.global_position=home_pos;cam.zoom=home_zoom
	return {"ok":true,"message":"镜头已复位。"}

# ---------- input (returns true when the event was used) ----------
func handle_input(event):
	if not active:return false
	if tray!=null and tray.handle(event):return true
	if diag and event is InputEventMouseButton:print("R5_DIAG "+JSON.stringify({"ev":"button","button":event.button_index,"pressed":event.pressed,"t":Time.get_unix_time_from_system()}))
	if event is InputEventKey:
		if editor!=null and editor.key(event):return true
		return true # keys never reach the character
	if event is InputEventMouseButton:
		match event.button_index:
			MOUSE_BUTTON_LEFT:
				if event.pressed:
					if editor!=null and editor.press(event.position):return true
					pick_at(event.position)
				elif editor!=null:editor.release(event)
				return true
			MOUSE_BUTTON_MIDDLE,MOUSE_BUTTON_RIGHT:
				panning=event.pressed;return true
			MOUSE_BUTTON_WHEEL_UP:
				if event.pressed:zoom_at(event.position,ZOOM_STEP)
				return true
			MOUSE_BUTTON_WHEEL_DOWN:
				if event.pressed:zoom_at(event.position,1.0/ZOOM_STEP)
				return true
		return true
	if event is InputEventMouseMotion:
		if editor!=null and editor.motion(event):return true
		# A release outside the window (or one the game never saw) must not leave the drag on: the pressed-button mask is authoritative.
		if panning and (event.button_mask&(MOUSE_BUTTON_MASK_RIGHT|MOUSE_BUTTON_MASK_MIDDLE))==0:panning=false
		if panning:cam.global_position-=event.relative/cam.zoom
		return true
	return false

func _notification(what):
	if what==NOTIFICATION_WM_WINDOW_FOCUS_OUT or what==NOTIFICATION_APPLICATION_FOCUS_OUT:
		panning=false
		if editor!=null:editor.end_drag()

func zoom_at(screen,factor):
	# The world point under the mouse stays under the mouse.
	var before=world_of(screen)
	var z=clampf(cam.zoom.x*factor,ZOOM_MIN,ZOOM_MAX)
	cam.zoom=Vector2(z,z)
	cam.global_position=before-(screen-vp_size()*0.5)/z

# ---------- picking ----------
func excluded(n):
	if n is Control:return "UI"
	var p=n
	while p!=null and p!=game:
		if p is CanvasLayer or p is Control:return "UI layer"
		if p is ParallaxBackground or p is Parallax2D or p is ParallaxLayer:return "parallax background"
		p=p.get_parent()
	var tex=tex_of(n);var low=(str(n.name)+" "+(tex.resource_path if tex else "")).to_lower()
	for w in BG_WORDS:
		if low.contains(w):return "background"
	return ""

func tex_of(n):
	if n is Sprite2D and n.texture:return n.texture
	if n is AnimatedSprite2D and n.sprite_frames and n.sprite_frames.has_animation(n.animation):return n.sprite_frames.get_frame_texture(n.animation,n.frame)
	return null

func local_rect(n):
	var t=tex_of(n)
	if t==null:return Rect2()
	var size=t.get_size()
	if n is Sprite2D and n.region_enabled:size=n.region_rect.size
	return Rect2(n.offset-(size*0.5 if n.centered else Vector2.ZERO),size)

func hit_sprite(n,world):
	var t=tex_of(n)
	if t==null:return false
	var local=n.get_global_transform().affine_inverse()*world
	var r=local_rect(n)
	if not r.has_point(local):return false
	if n is Sprite2D:return n.is_pixel_opaque(local)
	var img=t.get_image()
	if img==null or img.is_empty():return true
	var q=local-r.position
	if n.flip_h:q.x=r.size.x-q.x-1
	if n.flip_v:q.y=r.size.y-q.y-1
	return img.get_pixelv(Vector2i(q)).a>0.1

func z_of(n):
	var z=0;var c=n
	while c!=null and c!=game.get_parent():
		if c is CanvasItem:
			z+=c.z_index
			if not c.z_as_relative:break
		c=c.get_parent()
	return z

func world_rect_of(n):
	if n is TileMapLayer:return Rect2(n.global_position-Vector2(16,16),Vector2(32,32))
	var r=local_rect(n)
	if r.size==Vector2.ZERO:
		# an instance root has no art of its own: use the union of the sprites below it
		var merged=Rect2();var first=true
		for c in n.find_children("*","CanvasItem",true,false):
			if (c is Sprite2D or c is AnimatedSprite2D) and c.is_visible_in_tree():
				var cr=world_rect_of(c)
				if first:merged=cr;first=false
				else:merged=merged.merge(cr)
		if not first:return merged
		return Rect2(n.global_position-Vector2(12,12),Vector2(24,24))
	return n.get_global_transform()*r

# "Select the whole prefab": from a node inside an instanced scene to the instance root that is written in the main scene file.
func select_instance():
	var n=last_pick.get("node")
	if not is_instance_valid(n):return {"ok":false,"message":"先点选一个物体。"}
	var r=n.owner
	if r==null or r==game or r.owner!=game or str(r.scene_file_path)=="":return {"ok":false,"message":"这个物体不在预制体实例里。"}
	var rect=world_rect_of(r)
	last_pick={"cell":null,"node":r}
	core.select_view({"node":r,"path":str(game.get_path_to(r)),"class":r.get_class(),"texture":"","world":r.global_position,"clicked":r.global_position,"size":rect.size,"rect":rect,"source":{"cls":"A","resource":game.scene_file_path,"pointer":null,"note":"预制体实例的根节点（写在主场景文件里，可以整体修改）"},"cell":null},r)
	return {"ok":true,"message":"已选中整个预制体实例。"}

func pick_at(screen):
	var t0=Time.get_ticks_usec()
	var world=world_of(screen)
	var best=null
	var best_key=[-2147483647,-1]
	var index=0
	for n in game.find_children("*","CanvasItem",true,false):
		index+=1
		if not n.is_visible_in_tree() or n.modulate.a<0.01 or n.self_modulate.a<0.01:continue
		var hit=false
		var cell=null
		if n is Sprite2D or n is AnimatedSprite2D:hit=hit_sprite(n,world)
		elif n is TileMapLayer:
			var c=n.local_to_map(n.to_local(world))
			if n.get_cell_source_id(c)>=0:
				hit=true;cell=c
		elif n is Polygon2D and n.polygon.size()>2:hit=Geometry2D.is_point_in_polygon(n.get_global_transform().affine_inverse()*world,n.polygon)
		if not hit:continue
		if excluded(n)!="":continue
		var key=[z_of(n),index]
		if key[0]>best_key[0] or (key[0]==best_key[0] and key[1]>best_key[1]):
			best=n;best_key=key
			last_pick={"cell":cell,"node":n}
	if best==null:
		best=physics_pick(world)
		if best==null:
			last_pick={};core.view_nothing(world);return {}
		last_pick={"cell":null,"node":best}
	# A placed official block is one object: any click on its picture, trigger or body selects the block ROOT (the node the scene file knows), so move / scale / delete work on it.
	var block=placed_block_root(best)
	if block!=null:
		best=block;last_pick={"cell":null,"node":block}
	var t1=Time.get_ticks_usec()
	var info=describe(best,world)
	var t2=Time.get_ticks_usec()
	core.select_view(info,best)
	if diag:print("R5_DIAG "+JSON.stringify({"pick":{"scanMs":(t1-t0)/1000.0,"describeMs":(t2-t1)/1000.0,"selectMs":(Time.get_ticks_usec()-t2)/1000.0,"nodes":best.get_class(),"t":Time.get_unix_time_from_system()}}))
	return info

# The instance root of a user-placed official block (written by the Hub as an instance node directly under the level, carrying the kokora_prefab marker), or null.
func placed_block_root(n):
	var p=n
	while p!=null and p!=game:
		if p.get_parent()==game:
			if p.has_meta("kokora_prefab") and str(p.scene_file_path)!="":return p
			return null
		p=p.get_parent()
	return null

# What a selected official block is called and what it does: the metadata written at placement (kokora_name / kokora_about), else the table of the five official types for blocks saved before the
# metadata existed. Empty for anything that is not a placed official block.
const BLOCK_TYPES={"spring":["弹簧","角色踩上去会被弹起"],"spike":["尖刺","碰到会受伤"],"platform":["静态平台","可以站立的实心平台"],"checkpoint":["检查点","经过后死亡会从这里复活"],"exit":["出口","击败 Boss 后通关"]}
func block_info(n)->Dictionary:
	if n==null or not is_instance_valid(n) or n==game or n.get_parent()!=game or not n.has_meta("kokora_prefab") or str(n.scene_file_path)=="":return {}
	var type=str(n.get_meta("kokora_prefab","")).split(":")[-1]
	var fallback=BLOCK_TYPES.get(type,["积木",""])
	return {"name":str(n.get_meta("kokora_name",fallback[0])),"about":str(n.get_meta("kokora_about",fallback[1])),"type":type}

func physics_pick(world):
	var q=PhysicsPointQueryParameters2D.new();q.position=world;q.collide_with_areas=true;q.collide_with_bodies=true
	var found=null
	for hit in game.get_world_2d().direct_space_state.intersect_point(q,16):
		var o=hit.collider
		if o is StaticBody2D or not o is Node2D or not o.is_visible_in_tree():continue
		if excluded(o)!="":continue
		found=o
	return found

# ---------- description and provenance ----------
func describe(n,world):
	var rect=world_rect_of(n)
	var pos=n.global_position
	if n is TileMapLayer and last_pick.get("cell")!=null and n.tile_set!=null:
		var ts=Vector2(n.tile_set.tile_size)*n.global_scale
		pos=n.to_global(n.map_to_local(last_pick.cell));rect=Rect2(pos-ts*0.5,ts)
	var tex=tex_of(n)
	var src=classify(n)
	return {"node":n,"path":str(game.get_path_to(n)),"class":n.get_class(),"texture":tex.resource_path if tex else "","world":pos,"clicked":world,"size":rect.size,"rect":rect,"source":src,"cell":last_pick.get("cell")}

# R6c: the source belongs to the OBJECT, not to the node the click happened to hit. A runtime object is the outermost prefab instance created by
# code that contains the node, or a code-built physics body together with its sprite / shape children. Clicking its sprite, its body or any child
# therefore gives the same class and the same wording. Nodes written in the scene file keep their own (exact) classification.
func object_root(n):
	if static_ids.has(n.get_instance_id()):return n
	var r=n
	var o=n if n.scene_file_path!="" else n.owner
	while o!=null and o!=game and o.scene_file_path!="" and not static_ids.has(o.get_instance_id()):
		r=o
		if o.owner==null or o.owner==game:break
		o=o.owner
	if r==n:
		var p=n.get_parent()
		if p!=null and p!=game and p is CollisionObject2D and not (n is CollisionObject2D) and not static_ids.has(p.get_instance_id()):r=p
	return r

func classify(n):
	var bi=block_info(n)
	if not bi.is_empty():
		var unsaved=editor!=null and editor.added.has(editor.path_of(n))
		return {"cls":"A","resource":game.scene_file_path,"pointer":null,"note":"官方积木「"+bi.name+"」"+(("："+bi.about) if bi.about!="" else "")+("（还没保存，保存后才写进场景文件）" if unsaved else "")}
	if editor!=null and n.has_meta("kokora_placement_id") and editor.added.has(editor.path_of(n)):return {"cls":"A","resource":game.scene_file_path,"pointer":null,"note":"你刚从建造栏放置的新物件，保存后才写进场景文件"}
	if static_ids.has(n.get_instance_id()):
		var where=static_ids[n.get_instance_id()]
		if where=="main":return {"cls":"A","resource":game.scene_file_path,"pointer":null,"note":"场景文件里的节点，可以精确定位"}
		return {"cls":"A-nested","resource":where,"pointer":null,"note":"场景文件里嵌套预制体 "+where+" 内部的节点"}
	var obj=object_root(n)
	var prefab=obj.scene_file_path
	# Layout data is matched on the object and then on its children in tree order (fixed order: the same object always gives the same answer).
	var m={}
	var cands=[obj];cands.append_array(obj.find_children("*","Node2D",true,false).slice(0,16))
	for cand in cands:
		m=trace_data(cand)
		if not m.is_empty():break
	var of=("（预制体 "+prefab+"）") if prefab!="" else ""
	if not m.is_empty():return {"cls":"B","resource":m.file,"pointer":m.pointer,"object":str(game.get_path_to(obj)),"note":"由游戏代码按布局数据 "+m.file+" 的条目 "+m.jpath+" 在运行时生成"+of+"（按位置与素材推断，数据里没有稳定编号）","jpath":m.jpath,"hasId":m.id_key!=""}
	return {"cls":"C","resource":prefab,"pointer":null,"object":str(game.get_path_to(obj)),"note":"由游戏代码在运行时生成"+of+"，不在场景文件里；AI 会收到它的位置和外观"}

# The layout-data index (used to tell B from C) is built a few milliseconds per frame once view mode is on, so the first click does not pay for it.
# A click that arrives before it is complete finishes the remaining work at once, so the classification is never based on a partial index.
func _process(_dt):
	if active and not index_done:index_step(4000)
	# A game camera (e.g. a PhantomCameraHost camera, or one that makes itself current a few frames after start) can take the viewport's current camera back
	# while creator mode is on, so that drag/zoom move our camera but not the picture. Creator mode owns the camera until it is left.
	if active and is_instance_valid(cam) and not cam.is_current():cam.make_current()

func index_step(budget_us):
	if index_files==null:
		data_index=[];index_files=[];index_pos=0;scan("res://",index_files)
	var t0=Time.get_ticks_usec()
	while index_pos<index_files.size():
		var f=index_files[index_pos]
		index_pos+=1
		var text=FileAccess.get_file_as_string(f)
		if text.length()<=3000000:
			var parsed=JSON.parse_string(text)
			if parsed!=null:walk_json(parsed,f,"")
		if Time.get_ticks_usec()-t0>=budget_us:return
	index_done=true

func ensure_index():
	if not index_done:index_step(1<<40)

func scan(dir,files):
	var d=DirAccess.open(dir)
	if d==null:return
	for sub in d.get_directories():
		if sub.begins_with(".") or sub in ["Evidence","AuditPreviews","KokoraCreatorTour"]:continue
		scan(dir.path_join(sub),files)
	for f in d.get_files():
		if f.ends_with(".json"):files.append(dir.path_join(f))

func asset_of(d):
	for k in d.keys():
		if typeof(d[k])==TYPE_STRING and str(k) in ["asset","path","texture","sprite","scene","resource","image","tex"]:
			var s=str(d[k]).to_lower()
			for ext in IMAGE_EXT+[".tscn",".res",".tres"]:
				if s.ends_with(ext):return str(d[k])
	if d.has("asset") and typeof(d["asset"])==TYPE_STRING:return str(d["asset"])
	return ""

func pos_of(d):
	for k in ["position","pos","anchor"]:
		if d.has(k) and d[k] is Array and d[k].size()>=2 and (typeof(d[k][0])==TYPE_FLOAT or typeof(d[k][0])==TYPE_INT):return Vector2(d[k][0],d[k][1])
	if d.has("x") and d.has("y") and (typeof(d["x"])==TYPE_FLOAT or typeof(d["x"])==TYPE_INT):return Vector2(d["x"],d["y"])
	return null

func walk_json(v,file,path):
	if v is Dictionary:
		var asset=asset_of(v);var p=pos_of(v)
		if asset!="" and p!=null:
			var size=Vector2.ZERO
			if v.has("world_size") and v["world_size"] is Array and v["world_size"].size()>=2:size=Vector2(v["world_size"][0],v["world_size"][1])
			var idk=""
			for k in ID_KEYS:
				if v.has(k) and str(v[k])!="" and typeof(v[k])!=TYPE_ARRAY and typeof(v[k])!=TYPE_DICTIONARY:idk=k;break
			data_index.append({"file":file,"jpath":path,"asset":asset.replace("res://","").to_lower(),"base":asset.get_file().get_basename().to_lower(),"pos":p,"size":size,"id_key":idk})
		for k in v.keys():walk_json(v[k],file,path+("." if path!="" else "")+str(k))
	elif v is Array:
		for i in v.size():walk_json(v[i],file,path+"["+str(i)+"]")

func pointer_of(jpath):
	# instances[2].position -> /instances/2
	var parts=[]
	var cur=""
	var i=0
	while i<jpath.length():
		var ch=jpath[i]
		if ch==".":
			if cur!="":parts.append(cur);cur=""
		elif ch=="[":
			if cur!="":parts.append(cur);cur=""
			var j=jpath.find("]",i)
			parts.append(jpath.substr(i+1,j-i-1));i=j
		else:cur+=ch
		i+=1
	if cur!="":parts.append(cur)
	return "/"+"/".join(parts)

func trace_data(n):
	ensure_index()
	var tex=tex_of(n)
	if tex==null:return {}
	var tpath=tex.resource_path
	var a=tpath.replace("res://","").to_lower();var base=tpath.get_file().get_basename().to_lower()
	var wr=world_rect_of(n)
	var best={}
	for e in data_index:
		var full=(e.asset==a and a!="")
		if not full and not (base!="" and e.base==base):continue
		for cand in [e.pos,e.pos+e.size*0.5]:
			for mine in [n.get_global_transform().origin,wr.position,wr.get_center(),n.position]:
				if cand.distance_to(mine)<=1.5:
					var hit={"file":e.file,"jpath":e.jpath,"pointer":pointer_of(e.jpath),"id_key":e.id_key}
					if full:return hit
					if best.is_empty():best=hit
	return best

# ---------- fit and bounds ----------
func fit_bounds():
	var bounds=Rect2()
	var first=true
	for n in game.find_children("*","CanvasItem",true,false):
		if not (n is Sprite2D or n is AnimatedSprite2D) or not n.is_visible_in_tree() or excluded(n)!="":continue
		var r=world_rect_of(n)
		if first:bounds=r;first=false
		else:bounds=bounds.merge(r)
	if first:return {"center":Vector2.ZERO,"zoom":1.0}
	var size=vp_size()
	var z=clampf(minf(size.x/maxf(bounds.size.x,1.0),size.y/maxf(bounds.size.y,1.0))*0.95,ZOOM_MIN,ZOOM_MAX)
	return {"center":bounds.get_center(),"zoom":z}

# ---------- screenshot ----------
func screenshot(path,with_overlay):
	if overlay_layer!=null:overlay_layer.visible=with_overlay
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img=game.get_viewport().get_texture().get_image()
	if overlay_layer!=null:overlay_layer.visible=true
	if img==null or img.is_empty():return {"ok":false,"message":"当前渲染方式取不到画面。"}
	if img.get_width()>1920:img.resize(1920,int(img.get_height()*1920.0/img.get_width()),Image.INTERPOLATE_LANCZOS)
	var err=img.save_png(path)
	if err!=OK:return {"ok":false,"message":"截图保存失败 "+str(err)}
	return {"ok":true,"path":ProjectSettings.globalize_path(path),"width":img.get_width(),"height":img.get_height(),"overlay":with_overlay}
