extends Node
# R6: staged edits of the selected scene object in view mode (move, uniform scale, flip, delete) with undo/redo. Nothing is written to any file here:
# the changes live on the running scene's nodes and are handed to the Hub as a net change list (edit-collect); the Hub validates and saves them.
# Which objects may be edited is decided by the Hub from the scene file (edit-allow); this script only refuses what the Hub has not allowed.
const SCALE_MIN=0.05
const SCALE_MAX=20.0
const HANDLE_PX=11.0
const NUDGE_MERGE_SEC=0.8
var core
var viewer
var game
var scene_fp=""
var locked=false
var sel=null
var sel_path=""
var allow={}              # {} while the Hub has not answered for the current selection
var stack=[]              # user actions, newest last
var redo_stack=[]
var baseline={}           # path -> values before the first staged change of that node (since the last save)
var deleted={}            # path -> {"node","parent","index"}
var drag={}
var last_nudge={"path":"","at":0.0}
var saved_count=0
var added={}              # P4a: path -> {"node","slot","id","state":"importing"|"ready","res","uid"} for nodes placed from the build tray and not saved yet
var tray_big={}           # slot -> larger preview texture (fetched when a slot is selected)
var user_size={}          # asset id -> world size the user last gave an object of that asset in this view (first-placement size, rule 6)
var size_cache={}         # slot -> {"key","size"}: the size shown by the preview and used by the placement
var size_version=0

# ---------- P4a: initial size of a FIRST placement (OPEN-ISSUES 85) ----------
# One function (placement_size) serves the preview ghost and the placement, so they always agree. It never edits the PNG and never touches existing objects.
# Order: block / terrain -> recommended size (Hub table or package) -> what the user last gave this asset -> conservative shrink of a plain PNG (never enlarged).
# Every tunable number is in this block.
const SIZE_K=1.5              # cap on the long edge = hero height x K. Evidence: widest official Q-version block (moving platform, 192 px: main.gd:109) / the hero's visual height as hero_height() measures it in that game (128 px, reported in the place event) = 1.5
const SIZE_MAX_W_FRAC=0.20    # never wider than this share of the visible world width ...
const SIZE_MAX_H_FRAC=0.30    # ... nor taller than this share of its height (also the whole rule when no hero is found)
func visible_world()->Vector2:
	var z=game.get_canvas_transform().get_scale()
	var vp=viewer.vp_size()
	return Vector2(vp.x/maxf(z.x,0.0001),vp.y/maxf(z.y,0.0001))
var hero_cache={"at":-1.0,"h":0.0}
func hero_height()->float:
	var now=Time.get_ticks_msec()/1000.0
	if hero_cache.at>=0.0 and now-hero_cache.at<0.25:return hero_cache.h
	var h=hero_height_now()
	hero_cache={"at":now,"h":h}
	return h
func hero_height_now()->float:
	var p=core.player
	if p==null or not is_instance_valid(p) or not p is Node2D:return 0.0
	var r:Rect2=viewer.world_rect_of(p)
	return r.size.y if r.size.y>1.0 else 0.0
# The world size the user last gave an object of this asset: set in this session, else the newest placed object of the asset in the scene (marker kokora_asset).
func remembered_size(asset_id:String)->Vector2:
	if asset_id=="":return Vector2.ZERO
	if user_size.has(asset_id):return user_size[asset_id]
	var found=Vector2.ZERO
	for n in game.get_children():
		if n is Sprite2D and n.texture!=null and n.has_meta("kokora_asset") and str(n.get_meta("kokora_asset"))==asset_id:
			found=n.scale.abs()*n.texture.get_size()
	return found
func compute_size(it,tex_size:Vector2)->Vector2:
	var real=it.size if it.size.x>0 else tex_size
	real=Vector2(maxf(real.x,1.0),maxf(real.y,1.0))
	var cat=str(it.category)
	if cat=="block" or cat=="terrain":return real     # blocks keep scale (1,1); terrain modules keep their own size / grid: not the decoration rule
	if it.rec.x>=1.0 and it.rec.y>=1.0:return real*minf(it.rec.x/real.x,it.rec.y/real.y)   # recommended box, aspect kept
	var mem=remembered_size(str(it.asset_id))
	if mem.x>0.0 and mem.y>0.0:return mem
	var vis=visible_world()
	var s=minf(1.0,minf(vis.x*SIZE_MAX_W_FRAC/real.x,vis.y*SIZE_MAX_H_FRAC/real.y))
	var hh=hero_height()
	if hh>0.0:s=minf(s,hh*SIZE_K/maxf(real.x,real.y))
	return real*s
# M4a: where an item's anchor point sits relative to its rectangle: the offset from the anchor (the root's origin / the click point) to the rectangle's top-left corner.
# bottom-center: machines stand ON the click point; top-center: platforms hang from it; anything else is centred (plain pictures).
func anchor_offset(it,size:Vector2)->Vector2:
	match str(it.anchor):
		"bottom-center":return Vector2(-size.x*0.5,-size.y)
		"top-center":return Vector2(-size.x*0.5,0.0)
	return -size*0.5
# Size of the picture shown by the preview and placed: world size (the node scale follows from the texture's own size).
func placement_size(slot)->Vector2:
	if slot<0 or slot>=tray_items.size() or tray_items[slot]==null:return Vector2.ZERO
	var it=tray_items[slot]
	var tex=tray_big.get(slot,it.tex)
	var tex_size=tex.get_size() if tex!=null else Vector2(64,64)
	var vp=viewer.vp_size()
	var z=game.get_canvas_transform().get_scale()
	var key="%d|%d|%s|%s|%s|%s"%[tray_revision,size_version,str(z),str(vp),str(tex_size),str(snappedf(hero_height(),0.5))]
	var c=size_cache.get(slot)
	if c!=null and c.key==key:return c.size
	var out=compute_size(it,tex_size)
	size_cache[slot]={"key":key,"size":out}
	return out

func setup(core_,viewer_,game_,fp):
	core=core_;viewer=viewer_;game=game_;scene_fp=fp

# ---------- P4a: objects whose mechanism is still to be wired (metadata kokora_wiring = "pending") ----------
func wiring_nodes():
	var out=[]
	for n in game.find_children("*","Node2D",true,false):
		if n.has_meta("kokora_wiring") and str(n.get_meta("kokora_wiring"))=="pending" and n.get_parent()!=null:out.append(n)
	return out
func wiring_count():
	return wiring_nodes().size()
func wiring_list():
	var items=[]
	for n in wiring_nodes():
		var tex=""
		if n is Sprite2D and n.texture!=null:tex=str(n.texture.resource_path)
		items.append({"name":str(n.name),"path":path_of(n),"position":[snappedf(n.global_position.x,0.1),snappedf(n.global_position.y,0.1)],"asset":str(n.get_meta("kokora_asset","")),"hint":str(n.get_meta("kokora_hint","")),"texture":tex,"saved":not added.has(path_of(n))})
	return {"ok":true,"items":items,"scene":core.target_scene}

# ---------- P4a placing from the build tray ----------
# The new node appears at once with the preview picture at its real size and is staged like any other change (move, scale, flip, delete, undo);
# the Hub imports the real asset in the background ("导入中") and the picture is swapped when it is ready. Nothing is written here.
func remove_added():
	for p in added.keys():
		var an=added[p].node
		if is_instance_valid(an):
			if an.get_parent()!=null:an.get_parent().remove_child(an)
			an.queue_free()
	added.clear()
func place(slot,world):
	if locked:return {"ok":false,"message":"AI 正在执行，暂时不能放置；等它结束后再放。"}
	if viewer==null or not viewer.active:return {"ok":false,"message":"只有创作模式可以放置。"}
	if slot<0 or slot>=tray_items.size() or tray_items[slot]==null:return {"ok":false,"message":"这一格是空的。","keep_selected":false}
	var it=tray_items[slot]
	if not it.placeable:return {"ok":false,"message":"这一格暂时不能放置："+str(it.reason),"keep_selected":false}
	if not game is Node2D:return {"ok":false,"message":"这个场景的根节点不支持直接放置。"}
	var tex=tray_big.get(slot,it.tex)
	if tex==null:return {"ok":false,"message":"这一格没有预览图，无法放置。"}
	var id="%08x"%(randi()&0x7fffffff)
	var node=Sprite2D.new()
	node.name="KokoraPlaced_"+id
	node.texture=tex
	var wsize=placement_size(slot)
	node.scale=Vector2(clampf(wsize.x/maxf(tex.get_size().x,1.0),SCALE_MIN,SCALE_MAX),clampf(wsize.y/maxf(tex.get_size().y,1.0),SCALE_MIN,SCALE_MAX))
	var is_block=str(it.category)=="block" and str(it.prefab)!=""
	if is_block:
		# an official block: this Sprite2D is only the placeholder until the real scene instance replaces it; it stands where the instance will, aligned to the same anchor
		node.centered=false
		node.offset=anchor_offset(it,wsize)/node.scale
	node.set_meta("kokora_placement_id",id)
	var meta={}
	if is_block:
		meta["kokora_prefab"]=it.prefab        # blocks record the prefab, never an asset marker or a wiring marker
		if str(it.label)!="":meta["kokora_name"]=str(it.label).left(64)       # the display name and the one sentence of what it does travel with the block (the page names a selected block with them)
		if str(it.description)!="":meta["kokora_about"]=str(it.description).left(60)
	elif it.asset_id!="":meta["kokora_asset"]=it.asset_id     # every placed object records its asset (same-asset size memory); decorations too
	if it.wiring=="pending" and not is_block:
		meta["kokora_wiring"]="pending";meta["kokora_hint"]=it.hint
	for k in meta.keys():node.set_meta(k,meta[k])
	game.add_child(node)
	node.global_position=world
	var path=path_of(node)
	added[path]={"node":node,"slot":slot,"id":id,"state":"importing","res":"","uid":"","preview_size":tex.get_size(),"meta":meta,"block":is_block,"start_scale":node.scale}
	push("add",node,{},values_of(node),false,path)
	print("P4A_TRAY_EVENT "+JSON.stringify({"type":"place","slot":slot,"path":path,"revision":tray_revision,"world":[snappedf(wsize.x,0.01),snappedf(wsize.y,0.01)],"block":is_block,"hero":snappedf(hero_height(),0.1),"visible":[snappedf(visible_world().x,0.1),snappedf(visible_world().y,0.1)]}))
	report()
	return {"ok":true,"path":path,"wiring":it.wiring=="pending"}
# Answer from the Hub for one placement (control action "tray-placed").
func place_result(v):
	var path=str(v.get("path",""))
	var a=added.get(path)
	if a==null:return {"ok":true,"ignored":true}
	var n=a.node
	var res=str(v.get("res",""))
	if a.get("block",false) and v.get("ok")==true:return swap_in_instance(path,a,res)
	var tex=null
	if v.get("ok")==true and res.begins_with("res://"):tex=ResourceLoader.load(res,"Texture2D")
	if tex==null:
		var why=str(v.get("reason","")) if v.get("ok")!=true else "Godot 暂时无法载入导入后的图片。"
		cancel_added(path)
		core.notice("放置失败，没有改动场景："+(why if why!="" else "导入没有完成。"))
		return {"ok":true,"removed":true}
	if is_instance_valid(n):
		var old=a.preview_size
		var k=Vector2(old.x/maxf(tex.get_size().x,1.0),old.y/maxf(tex.get_size().y,1.0))
		n.texture=tex
		n.scale=n.scale*k   # the node showed the preview at the asset's real size; the real texture already has that size
	a.state="ready";a.res=res;a.uid=str(v.get("textureUid","") if v.get("textureUid") is String else "")
	report()
	return {"ok":true}
# M4a: the imported scene replaces the placeholder: same name, position and the user's scale on top of the scene's own (1,1); the level is bound BEFORE add_child (the
# prefab's recommended order, so no frame runs unbound); the placeholder leaves the tree. Anything wrong keeps nothing: the add is cancelled with a plain reason.
func swap_in_instance(path,a,res):
	var n=a.node
	var packed=ResourceLoader.load(res,"PackedScene",ResourceLoader.CACHE_MODE_IGNORE) if res.begins_with("res://") else null
	var inst=packed.instantiate() if packed is PackedScene else null
	if inst==null or not inst is Node2D:
		if inst!=null:inst.queue_free()
		cancel_added(path)
		core.notice("放置失败，没有改动场景：积木场景无法载入。")
		return {"ok":true,"removed":true}
	if is_instance_valid(n):
		var factor=Vector2(n.scale.x/maxf(a.start_scale.x,0.0001),n.scale.y/maxf(a.start_scale.y,0.0001))
		inst.name=n.name
		inst.position=n.position
		inst.scale=factor
		for k in a.meta.keys():inst.set_meta(k,a.meta[k])
		inst.set_meta("kokora_placement_id",a.id)
		if inst.has_method("bind_level"):inst.bind_level(game)
		var parent=n.get_parent()
		var index=n.get_index()
		var was_sel=(sel==n)
		if parent!=null:
			parent.remove_child(n)
			parent.add_child(inst)
			parent.move_child(inst,mini(index,parent.get_child_count()-1))
		n.queue_free()
		a.node=inst
		if was_sel:sel=inst
	a.state="ready";a.res=res;a.uid=""
	report()
	return {"ok":true}
func cancel_added(path):
	var a=added.get(path)
	if a==null:return
	var n=a.node
	if is_instance_valid(n):
		if sel==n:sel=null;sel_path="";allow={};core.clear_target()
		if n.get_parent()!=null:n.get_parent().remove_child(n)
		n.queue_free()
	added.erase(path)
	stack=stack.filter(func(x):return x.path!=path)
	redo_stack=redo_stack.filter(func(x):return x.path!=path)
	baseline.erase(path);deleted.erase(path)
	report()
func tray_preview(v):
	var slot=int(v.get("slot",-1))
	if slot<0 or slot>=TRAY_SLOTS or tray_items.size()<=slot or tray_items[slot]==null:return {"ok":false}
	var bytes=Marshalls.base64_to_raw(str(v.get("png","")))
	var img=Image.new()
	if bytes.size()==0 or bytes.size()>TRAY_PREVIEW_MAX_BYTES or img.load_png_from_buffer(bytes)!=OK or maxi(img.get_width(),img.get_height())>TRAY_PREVIEW_MAX_EDGE:return {"ok":false}
	tray_big[slot]=ImageTexture.create_from_image(img)
	return {"ok":true}

# ---------- P4a build tray: content from the Hub (control action "tray-set"; drawing and placing come with the tray UI) ----------
# The Hub sends the whole tray as parts that each fit one UDP packet. Everything is checked again here; nothing is read from disk.
const TRAY_SLOTS=30
const TRAY_THUMB_MAX_BYTES=24*1024
const TRAY_THUMB_MAX_EDGE=128
const TRAY_TOTAL_MAX_BYTES=600*1024
const TRAY_PREVIEW_MAX_BYTES=48*1024
const TRAY_PREVIEW_MAX_EDGE=256
var tray_items=[]         # TRAY_SLOTS entries: null or {"label","placeable","reason","tex"}
var tray_revision=-1
var tray_pending={}       # part index -> items, for the revision being assembled
var tray_pending_revision=-2
var tray_pending_parts=0

func tray_set(v):
	var revision=v.get("revision",-1);var part=v.get("part",0);var parts=v.get("parts",1);var items=v.get("items")
	if not (revision is int or revision is float) or not (part is int or part is float) or not (parts is int or parts is float) or not items is Array:
		return {"ok":false,"code":"TRAY_MESSAGE_INVALID","message":"建造栏数据格式无效。"}
	revision=int(revision);part=int(part);parts=int(parts)
	if parts<1 or parts>TRAY_SLOTS or part<0 or part>=parts:return {"ok":false,"code":"TRAY_MESSAGE_INVALID","message":"建造栏数据分段无效。"}
	if revision<tray_revision:return {"ok":true,"stale":true}
	if revision!=tray_pending_revision:
		tray_pending={};tray_pending_revision=revision;tray_pending_parts=parts
	elif parts!=tray_pending_parts:return {"ok":false,"code":"TRAY_MESSAGE_INVALID","message":"建造栏数据分段不一致。"}
	tray_pending[part]=items
	if tray_pending.size()<parts:return {"ok":true,"waiting":parts-tray_pending.size()}
	var next=[];next.resize(TRAY_SLOTS)
	var rejected=[];var total=0
	for i in range(parts):
		for it in tray_pending[i]:
			if not it is Dictionary:rejected.append({"slot":-1,"code":"ITEM_INVALID"});continue
			var slot=it.get("slot",-1)
			if not (slot is int or slot is float) or int(slot)<0 or int(slot)>=TRAY_SLOTS or next[int(slot)]!=null:rejected.append({"slot":-1,"code":"SLOT_INVALID"});continue
			slot=int(slot)
			var entry={"label":str(it.get("label","")).left(64),"placeable":it.get("placeable")==true,"reason":str(it.get("reason","")).left(200),"tex":null,"size":Vector2.ZERO,"badge":str(it.get("badge","decoration")).left(16),"wiring":str(it.get("wiring","")).left(16),"hint":str(it.get("hint","")).left(32),"asset_id":str(it.get("assetId","")).left(160),"category":str(it.get("category","decoration")).left(16),"rec":Vector2.ZERO,"anchor":str(it.get("anchor","")).left(16),"prefab":str(it.get("prefab","")).left(200),"behavior":it.get("behavior")==true,"description":str(it.get("description","")).left(60)}
			var sz=it.get("size")
			if sz is Array and sz.size()==2 and (sz[0] is int or sz[0] is float) and (sz[1] is int or sz[1] is float) and sz[0]>=1 and sz[1]>=1 and sz[0]<=4096 and sz[1]<=4096:entry.size=Vector2(sz[0],sz[1])
			var rc=it.get("rec")
			if rc is Array and rc.size()==2 and (rc[0] is int or rc[0] is float) and (rc[1] is int or rc[1] is float) and rc[0]>=1 and rc[1]>=1 and rc[0]<=4096 and rc[1]<=4096:entry.rec=Vector2(rc[0],rc[1])
			var b64=it.get("thumbPng")
			if b64 is String and b64!="":
				var bytes=Marshalls.base64_to_raw(b64)
				var img=Image.new()
				if bytes.size()==0 or bytes.size()>TRAY_THUMB_MAX_BYTES or total+bytes.size()>TRAY_TOTAL_MAX_BYTES:
					rejected.append({"slot":slot,"code":"THUMB_TOO_LARGE"});entry.placeable=false;entry.reason="图片太大，无法在栏里预览。"
				elif img.load_png_from_buffer(bytes)!=OK or maxi(img.get_width(),img.get_height())>TRAY_THUMB_MAX_EDGE:
					rejected.append({"slot":slot,"code":"THUMB_INVALID"});entry.placeable=false;entry.reason="预览图无法读取。"
				else:
					total+=bytes.size();entry.tex=ImageTexture.create_from_image(img)
			elif entry.placeable:
				entry.placeable=false;entry.reason="没有预览图。"
			next[slot]=entry
	tray_items=next;tray_revision=revision;tray_pending={};tray_pending_revision=-2;tray_big={};size_cache={}
	var count=0
	for e in next:
		if e!=null:count+=1
	return {"ok":true,"revision":revision,"count":count,"rejected":rejected}

# ---------- values ----------
func is_instance_root(n):return n!=game and n.owner==game and str(n.scene_file_path)!=""
func can_flip(n):return n is Sprite2D or n is AnimatedSprite2D
# An official block placed by the tray (saved or not yet): an instance directly under the level carrying the kokora_prefab marker. Its root may change draw order (z_index) but is never flipped.
func is_placed_block(n):return n!=null and is_instance_valid(n) and n!=game and n.get_parent()==game and n.has_meta("kokora_prefab") and str(n.scene_file_path)!=""
func values_of(n):
	var v={"position":n.position,"scale":n.scale}
	if can_flip(n):v["flip_h"]=n.flip_h;v["flip_v"]=n.flip_v
	if (can_flip(n) and not is_instance_root(n)) or is_placed_block(n):v["z_index"]=n.z_index
	return v
func apply_values(n,v):
	n.position=v.position;n.scale=v.scale
	if v.has("flip_h"):n.flip_h=v.flip_h
	if v.has("flip_v"):n.flip_v=v.flip_v
	if v.has("z_index"):n.z_index=v.z_index
func same(a,b):
	if not a.position.is_equal_approx(b.position) or not a.scale.is_equal_approx(b.scale):return false
	for k in ["flip_h","flip_v","z_index"]:
		if a.has(k)!=b.has(k) or (a.has(k) and a[k]!=b[k]):return false
	return true
func path_of(n):return str(game.get_path_to(n))
func node_at(path):
	if path==".":return game
	return game.get_node_or_null(path)
func touch(n):
	var p=path_of(n)
	if not baseline.has(p):baseline[p]=values_of(n)
	return p

# ---------- state ----------
func dirty_count():
	var c=0
	for p in added.keys():
		var an=added[p].node
		if is_instance_valid(an) and an.get_parent()!=null:c+=1
	for p in baseline.keys():
		if added.has(p):continue
		if deleted.has(p):c+=1;continue
		var n=node_at(p)
		if n!=null and not same(baseline[p],values_of(n)):c+=1
	return c
func editing_ready():return viewer!=null and viewer.active and not locked and sel!=null and is_instance_valid(sel) and allow.get("ok",false)
func report():
	var a=allow.duplicate()
	print("R6_EDIT_STATE "+JSON.stringify({"dirty":dirty_count(),"wiring":wiring_count(),"canUndo":not stack.is_empty(),"canRedo":not redo_stack.is_empty(),"sel":sel_path if sel!=null and is_instance_valid(sel) else "","pending":sel!=null and is_instance_valid(sel) and allow.is_empty(),"allow":a,"locked":locked,"sceneFp":scene_fp,"scene":core.target_scene,"saved":saved_count,"handle":handle_vec(),"viewport":[viewer.vp_size().x,viewer.vp_size().y]}))

func on_select(node,_info):
	sel=node;sel_path=path_of(node);allow={}
	if added.has(sel_path):allow={"ok":true,"canDelete":true,"canFlip":can_flip(node),"reason":""}   # a node placed from the tray: the scene file does not know it yet, so the Hub cannot judge it
	drag={}
	report()
func clear_selection():
	sel=null;sel_path="";allow={};drag={}
	report()
func set_allow(v):
	if str(v.get("path",""))!=sel_path:return {"ok":false,"message":"选中对象已变化。"}
	if added.has(sel_path):return {"ok":true}
	allow={"ok":v.get("ok")==true,"canDelete":v.get("canDelete")==true,"canFlip":v.get("canFlip")==true and sel!=null and can_flip(sel),"reason":str(v.get("reason",""))}
	report();return {"ok":true}
func set_locked(on):
	locked=on;drag={};report();return {"ok":true,"locked":on}

# ---------- actions ----------
func push(kind,n,before,after,merge=false,known_path=""):
	var p=known_path if known_path!="" else path_of(n)
	if merge and not stack.is_empty() and stack.back().path==p and stack.back().kind==kind and Time.get_ticks_msec()/1000.0-last_nudge.at<NUDGE_MERGE_SEC and last_nudge.path==p:
		stack.back().after=after
	else:
		stack.append({"kind":kind,"path":p,"before":before,"after":after})
	redo_stack.clear()
	if kind=="edit" and is_instance_valid(n) and n is Sprite2D and n.texture!=null and n.has_meta("kokora_asset") and not before.is_empty() and not before.scale.is_equal_approx(after.scale):
		user_size[str(n.get_meta("kokora_asset"))]=n.scale.abs()*n.texture.get_size();size_version+=1   # the user resized it: the next placement of the same asset follows
	if merge:last_nudge={"path":p,"at":Time.get_ticks_msec()/1000.0}
	report()
func move_to(n,pos):
	var before=values_of(n);touch(n)
	n.position=pos
	push("edit",n,before,values_of(n))
func flip(axis):
	if not editing_ready():return refuse()
	if not allow.get("canFlip",false):return {"ok":false,"message":"这个对象不支持翻转。"}
	var before=values_of(sel);touch(sel)
	if axis=="h":sel.flip_h=not sel.flip_h
	else:sel.flip_v=not sel.flip_v
	push("edit",sel,before,values_of(sel))
	return {"ok":true}
# Drawing order is compared only inside this game's same canvas and viewport.
# CanvasGroup/clipping, Y-sorted ancestry and top-level/behind-parent drawing need
# separate ordering semantics: refuse instead of silently changing their rules.
func order_problem(n):
	var p=n
	while p is CanvasItem:
		if p is CanvasGroup or p.clip_children!=CanvasItem.CLIP_CHILDREN_DISABLED:return "画布包含组合或裁剪绘制，不能可靠调整最前/最后顺序。"
		if p.y_sort_enabled:return "这个物体位于 Y 排序范围内，不能用此操作替代游戏的排序规则。"
		if p.is_set_as_top_level() or p.show_behind_parent:return "这个物体使用独立或父后绘制规则，暂不支持顶层/底层操作。"
		p=p.get_parent()
	return ""
func effective_z(n):
	var z=n.z_index
	if n.z_as_relative and n.get_parent() is CanvasItem:z+=effective_z(n.get_parent())
	return clampi(z,RenderingServer.CANVAS_ITEM_Z_MIN,RenderingServer.CANVAS_ITEM_Z_MAX)
func canvas_items(n,canvas,viewport,out):
	if n is CanvasItem and n.get_canvas()==canvas and n.get_viewport()==viewport and n.is_visible_in_tree():out.append(n)
	for child in n.get_children():canvas_items(child,canvas,viewport,out)
func order_selected(front):
	if not editing_ready():return refuse()
	if not is_placed_block(sel) and (not can_flip(sel) or is_instance_root(sel) or sel.get_child_count()!=0):return {"ok":false,"message":"仅支持没有子节点的独立 Sprite2D / AnimatedSprite2D 和官方积木；不会连带改变其他预制体里子节点的绘制顺序。"}
	var problem=order_problem(sel)
	if problem!="":return {"ok":false,"message":problem}
	var items=[]
	canvas_items(game,sel.get_canvas(),sel.get_viewport(),items)
	var own_z=effective_z(sel)
	var limit=RenderingServer.CANVAS_ITEM_Z_MIN if front else RenderingServer.CANVAS_ITEM_Z_MAX
	var peers=0
	for other in items:
		if other==sel or sel.is_ancestor_of(other):continue   # a block's own children move with its root and are not peers
		# Group compositing can escape ordinary z comparisons even on a peer.
		if other is CanvasGroup or other.clip_children!=CanvasItem.CLIP_CHILDREN_DISABLED or other.is_set_as_top_level() or other.show_behind_parent:return {"ok":false,"message":"当前画布包含组合或裁剪绘制，不能保证最前/最后顺序。"}
		var z=effective_z(other)
		limit=maxi(limit,z) if front else mini(limit,z)
		peers+=1
	if peers==0:return {"ok":true,"message":"当前画布没有其他可比较对象，无需调整。"}
	if (front and own_z>limit) or (not front and own_z<limit):return {"ok":true,"message":"已在当前画布最前方。" if front else "已在当前画布最后方。"}
	var desired=limit+1 if front else limit-1
	var parent_z=effective_z(sel.get_parent()) if sel.z_as_relative and sel.get_parent() is CanvasItem else 0
	var local_z=desired-parent_z
	if desired<RenderingServer.CANVAS_ITEM_Z_MIN or desired>RenderingServer.CANVAS_ITEM_Z_MAX or local_z<RenderingServer.CANVAS_ITEM_Z_MIN or local_z>RenderingServer.CANVAS_ITEM_Z_MAX:return {"ok":false,"message":"绘制顺序已到 Godot 支持边界，未改变对象。"}
	var before=values_of(sel);touch(sel)
	sel.z_index=local_z
	if effective_z(sel)!=desired:
		apply_values(sel,before)
		return {"ok":false,"message":"父节点限制了实际绘制顺序，未完成调整。"}
	push("edit",sel,before,values_of(sel))
	return {"ok":true,"message":"已置于当前画布最前方（不跨 CanvasLayer）；尚未保存。" if front else "已置于当前画布最后方（不跨 CanvasLayer）；尚未保存。"}
func delete_selected():
	if not editing_ready():return refuse()
	if not allow.get("canDelete",false):return {"ok":false,"message":"这个对象不能直接删除："+str(allow.get("reason",""))}
	var n=sel;var before=values_of(n);var p=touch(n)
	deleted[p]={"node":n,"parent":n.get_parent(),"index":n.get_index()}
	n.get_parent().remove_child(n)
	push("delete",n,before,before,false,p)
	sel=null;sel_path="";allow={}
	core.clear_target()
	report();return {"ok":true}
func refuse():
	if locked:return {"ok":false,"message":"AI 正在执行，暂时不能修改；修改保存前也要等它结束。"}
	if sel==null or not is_instance_valid(sel):return {"ok":false,"message":"先在画面里点选一个物体。"}
	if allow.is_empty():return {"ok":false,"message":"正在检查这个对象能不能直接修改…"}
	return {"ok":false,"message":str(allow.get("reason","这个对象不能直接修改。"))}
func nudge(dir,big):
	if not editing_ready():return refuse()
	var before=values_of(sel);touch(sel)
	sel.position+=dir*(10.0 if big else 1.0)
	push("edit",sel,before,values_of(sel),true)
	return {"ok":true}
func undo():
	if locked:return refuse()
	if stack.is_empty():return {"ok":false,"message":"没有可撤销的修改。"}
	var a=stack.pop_back();redo_stack.append(a);step(a,"before");report();return {"ok":true}
func redo():
	if locked:return refuse()
	if redo_stack.is_empty():return {"ok":false,"message":"没有可重做的修改。"}
	var a=redo_stack.pop_back();stack.append(a);step(a,"after");report();return {"ok":true}
func step(a,side):
	var n
	if a.kind=="add":
		var e=added.get(a.path)
		if e==null or not is_instance_valid(e.node):return
		if side=="before":
			if e.node.get_parent()!=null:
				e.node.get_parent().remove_child(e.node)
			if sel==e.node:sel=null;sel_path="";allow={};core.clear_target()
		elif e.node.get_parent()==null:
			game.add_child(e.node)
		return
	if a.kind=="delete":
		var d=deleted.get(a.path)
		if side=="before" and d!=null:
			var parent=d.parent
			if is_instance_valid(parent) and is_instance_valid(d.node) and d.node.get_parent()==null:
				parent.add_child(d.node);parent.move_child(d.node,mini(d.index,parent.get_child_count()-1))
			deleted.erase(a.path)
			n=d.node
		elif side=="after":
			n=node_at(a.path)
			if n!=null:
				deleted[a.path]={"node":n,"parent":n.get_parent(),"index":n.get_index()}
				n.get_parent().remove_child(n)
				if sel==n:sel=null;sel_path="";allow={};core.clear_target()
		return
	n=node_at(a.path)
	if n!=null:apply_values(n,a[side])
func discard():
	if locked:return refuse()
	if baseline.is_empty() and added.is_empty():return {"ok":false,"message":"没有未保存的修改。"}
	remove_added()
	for p in baseline.keys():
		var d=deleted.get(p)
		if d!=null and is_instance_valid(d.parent) and is_instance_valid(d.node) and d.node.get_parent()==null:
			d.parent.add_child(d.node);d.parent.move_child(d.node,mini(d.index,d.parent.get_child_count()-1))
		var n=node_at(p)
		if n!=null:apply_values(n,baseline[p])
	deleted.clear();baseline.clear();stack.clear();redo_stack.clear()
	report();return {"ok":true}

# ---------- hand-over to the Hub ----------
func inspect(path):
	var n=node_at(str(path))
	if n==null:return {"ok":false,"message":"no such node"}
	return {"ok":true,"path":str(path),"values":pack(values_of(n))}
func collect():
	var ops=[]
	var pending=0
	for p in added.keys():
		var a=added[p]
		var an=a.node
		if not is_instance_valid(an) or an.get_parent()==null:continue
		if a.state!="ready":pending+=1;continue
		var after=pack(values_of(an))
		if after.get("z_index",0)==0:after.erase("z_index")
		var op={"kind":"add","path":p,"parent":".","name":str(an.name),"texture":a.res,"placementId":a.id,"before":null,"after":after}
		if a.get("block",false):op.erase("texture");op["instance"]=a.res   # a block is saved as an instance of its scene, not as a picture
		if str(a.uid)!="":op["textureUid"]=a.uid
		if not a.meta.is_empty():op["metadata"]=a.meta
		ops.append(op)
	for p in baseline.keys():
		if added.has(p):continue
		var b=baseline[p]
		if deleted.has(p):
			ops.append({"kind":"delete","path":p,"before":pack(b)});continue
		var n=node_at(p)
		if n==null:continue
		var cur=values_of(n)
		if same(b,cur):continue
		ops.append({"kind":"edit","path":p,"before":pack(b),"after":pack(cur)})
	return {"ok":true,"scene":core.target_scene,"sceneFp":scene_fp,"ops":ops,"pendingImports":pending}
func pack(v):
	var o={"position":[v.position.x,v.position.y],"scale":[v.scale.x,v.scale.y]}
	if v.has("flip_h"):o["flip_h"]=v.flip_h
	if v.has("flip_v"):o["flip_v"]=v.flip_v
	if v.has("z_index"):o["z_index"]=v.z_index
	return o
func commit(fp):
	scene_fp=str(fp)
	for p in deleted.keys():
		var d=deleted[p]
		if is_instance_valid(d.node):d.node.queue_free()
	for p in added.keys():
		var an=added[p].node
		if is_instance_valid(an) and an.get_parent()!=null:viewer.static_ids[an.get_instance_id()]="main"
	added.clear()
	deleted.clear();baseline.clear();stack.clear();redo_stack.clear();saved_count+=1
	report();return {"ok":true}

# ---------- pointer ----------
func rect_of_sel():
	return viewer.world_rect_of(sel)
func handle_vec():
	var h=handle_center()
	return [h.x,h.y] if h!=null else null
func handle_center():
	if not editing_ready():return null
	var r=rect_of_sel()
	return game.get_canvas_transform()*(r.position+r.size)
func press(screen):
	if not editing_ready():return false
	var h=handle_center()
	if h!=null and screen.distance_to(h)<=HANDLE_PX*1.6:
		var c=game.get_canvas_transform()*sel.global_position
		drag={"mode":"scale","before":values_of(sel),"start":maxf(screen.distance_to(c),4.0),"center":c}
		touch(sel);return true
	var world=viewer.world_of(screen)
	if rect_of_sel().grow(2).has_point(world):
		drag={"mode":"move","before":values_of(sel),"grab":world,"origin":sel.global_position,"moved":false}
		touch(sel);return true
	return false
func motion(event):
	if drag.is_empty():return false
	if (event.button_mask&MOUSE_BUTTON_MASK_LEFT)==0:end_drag();return true  # release outside the window: the pressed-button mask is authoritative
	if not is_instance_valid(sel):drag={};return true
	if drag.mode=="move":
		var world=viewer.world_of(event.position)
		if not drag.moved and world.distance_to(drag.grab)*viewer.cam.zoom.x<3.0:return true
		drag.moved=true
		sel.global_position=drag.origin+(world-drag.grab)
	else:
		var f=maxf(event.position.distance_to(drag.center),4.0)/drag.start
		var s=drag.before.scale*f
		var sx=signf(s.x) if s.x!=0 else 1.0
		var sy=signf(s.y) if s.y!=0 else 1.0
		s=Vector2(sx*clampf(absf(s.x),SCALE_MIN,SCALE_MAX),sy*clampf(absf(s.y),SCALE_MIN,SCALE_MAX))
		sel.scale=s
	return true
func release(_event):
	if drag.is_empty():return false
	end_drag();return true
func end_drag():
	if drag.is_empty():return
	var d=drag;drag={}
	if is_instance_valid(sel) and not same(d.before,values_of(sel)):push("edit",sel,d.before,values_of(sel))
	else:report()
func cancel_drag():
	drag={}

# ---------- keys ----------
func key(event):
	if not (event is InputEventKey) or not event.pressed:return false
	var ctrl=event.ctrl_pressed or event.meta_pressed
	if ctrl and event.keycode==KEY_Z:
		if event.shift_pressed:redo()
		else:undo()
		return true
	if ctrl and event.keycode==KEY_Y:
		redo();return true
	if locked or not editing_ready():return false
	match event.keycode:
		KEY_DELETE:delete_selected();return true
		KEY_LEFT:nudge(Vector2.LEFT,event.shift_pressed);return true
		KEY_RIGHT:nudge(Vector2.RIGHT,event.shift_pressed);return true
		KEY_UP:nudge(Vector2.UP,event.shift_pressed);return true
		KEY_DOWN:nudge(Vector2.DOWN,event.shift_pressed);return true
	return false

# ---------- overlay ----------
func draw_overlay(canvas):
	var h=handle_center()
	if h==null:return
	var r=Rect2(h-Vector2(HANDLE_PX,HANDLE_PX)*0.5,Vector2(HANDLE_PX,HANDLE_PX))
	canvas.draw_rect(r,Color(1,1,1,1),true)
	canvas.draw_rect(r,Color(0.18,1.0,0.76,1),false,2.0)
