extends Node2D
# P4a build tray ("建造栏"): 30 slots drawn in the creator-tour overlay, bottom right. Visible only in view (edit) mode and only after the Hub
# has sent a tray (control action "tray-set"); without one nothing is drawn, nothing consumes input. Content lives in editor.gd (tray_items).
# Input is consumed only inside the tray's own rectangle (or by Esc while a slot is selected); everything else reaches the game / R5 editor as before.
const MARGIN=12.0
const HEADER_H=26.0
const PAD=6.0
const GAP=3.0
const CELL_MIN=28.0
const CELL_MAX=64.0
const WIDE_RATIO=1.6
const WIDE_COLS=10
const WIDE_ROWS=3
const TALL_COLS=5
const TALL_ROWS=6
const SLOTS=30
const MAX_W_FRAC_WIDE=0.42
const MAX_W_FRAC_TALL=0.30
const MAX_H_FRAC=0.45
var core
var editor
var viewer
var expanded=true
var selected=-1
var hover=-1
var mouse=Vector2.ZERO
var down_in_tray=false
# A right click while placing cancels the placement; a right drag still pans the view. Press time/position tell the two apart.
const RC_CLICK_PX=6.0
const RC_CLICK_MS=450
var rc_track=false
var rc_in_tray=false
var rc_pos=Vector2.ZERO
var rc_ms=0
var last_layout={}
var requested_preview={}   # slot -> tray revision a large preview was requested for
var first_use_seen=false   # user-level preference sent by the app ("不再提示")
var card_shown_session=false
var card_visible=false
var wiring_cache=[]
var wiring_clock=0.0

# ---------- layout (pure: same inputs, same answer; no nodes, no engine state) ----------
# vp: viewport size in pixels. dpi: screen scale factor (1.0, 1.25, 1.5 ...). reserved: Rect2s the tray must not cover.
# -> {"visible","expanded","blocked","cols","rows","cell","scale","panel","header","slots"}
static func ui_scale(vp:Vector2)->float:
	return clampf(sqrt(vp.x*vp.y)/1000.0,0.7,2.2)
static func grid_for(vp:Vector2)->Vector2i:
	if vp.x/maxf(vp.y,1.0)>=WIDE_RATIO:return Vector2i(WIDE_COLS,WIDE_ROWS)
	return Vector2i(TALL_COLS,TALL_ROWS)
static func fit_cell(vp:Vector2,grid:Vector2i,s:float,dpi:float)->float:
	var wide=grid.x>grid.y
	var max_w=vp.x*(MAX_W_FRAC_WIDE if wide else MAX_W_FRAC_TALL)-2.0*PAD*s
	var max_h=vp.y*MAX_H_FRAC-HEADER_H*s-2.0*PAD*s
	var by_w=floor((max_w-GAP*s*(grid.x-1))/grid.x)
	var by_h=floor((max_h-GAP*s*(grid.y-1))/grid.y)
	return minf(minf(by_w,by_h),roundf(CELL_MAX*s))
# Picture stability: the content scale factor for a window of size `win` when the creating-state (base) size is `base`. Only a window of the SAME aspect ratio as the base
# (a proportional fit while a communication panel is open) is scaled, by win width / base width; anything else (the user resizing the app, another aspect) is factor 1.
static func content_factor(win:Vector2,base:Vector2)->float:
	if base.x<1.0 or base.y<1.0 or win.x<1.0 or win.y<1.0:return 1.0
	var br=base.x/base.y
	if absf(win.x/win.y-br)/br>=0.02:return 1.0
	var f=clampf(win.x/base.x,0.1,1.0)
	return 1.0 if f>0.9995 else f
static func layout(vp:Vector2,dpi:float,expanded:bool,reserved:Array=[])->Dictionary:
	var s=ui_scale(vp)
	var min_cell=roundf(CELL_MIN*maxf(dpi,1.0))
	var grid=grid_for(vp)
	var cell=fit_cell(vp,grid,s,dpi)
	if cell<min_cell:
		# the preferred grid does not fit at a readable size: try the other one before giving up
		var other=Vector2i(TALL_COLS,TALL_ROWS) if grid.x>grid.y else Vector2i(WIDE_COLS,WIDE_ROWS)
		var other_cell=fit_cell(vp,other,s,dpi)
		if other_cell>=min_cell:grid=other;cell=other_cell
	var margin=roundf(MARGIN*s)
	var header_h=roundf(HEADER_H*s)
	var pad=roundf(PAD*s)
	var gap=roundf(GAP*s)
	var handle_w=roundf(112.0*s)
	var out={"visible":true,"expanded":expanded,"blocked":false,"cols":grid.x,"rows":grid.y,"cell":cell,"scale":s,"panel":Rect2(),"header":Rect2(),"slots":[]}
	if cell<min_cell or vp.x<160.0 or vp.y<120.0:
		# window too small for a readable tray: only the handle can be shown (still collapsible state), never the grid
		out["expanded"]=false;out["blocked"]=true;cell=0.0;out["cell"]=0.0
		expanded=false
	var panel_w=handle_w
	var panel_h=header_h
	if expanded:
		panel_w=maxf(handle_w,grid.x*cell+(grid.x-1)*gap+2.0*pad)
		panel_h=header_h+grid.y*cell+(grid.y-1)*gap+2.0*pad
	var origin=Vector2(vp.x-margin-panel_w,vp.y-margin-panel_h)
	var rect=Rect2(origin,Vector2(panel_w,panel_h))
	# keep clear of reserved areas: slide left, then up, until free (bounded); if it cannot be done the grid is not shown at all
	var tries=0
	while _hits(rect,reserved) and tries<64:
		tries+=1
		var moved=false
		for r in reserved:
			if rect.intersects(r):
				var left=Vector2(r.position.x-rect.size.x-4.0,rect.position.y)
				var up=Vector2(rect.position.x,r.position.y-rect.size.y-4.0)
				if left.x>=margin*0.5:rect.position=left;moved=true
				elif up.y>=margin*0.5:rect.position=up;moved=true
				break
		if not moved:break
	if _hits(rect,reserved) and expanded:
		return layout_collapsed_blocked(vp,s,margin,header_h,handle_w,reserved)
	out["panel"]=rect
	out["header"]=Rect2(rect.position,Vector2(rect.size.x,header_h))
	if expanded:
		var slots=[]
		var x0=rect.position.x+(rect.size.x-(grid.x*cell+(grid.x-1)*gap))*0.5
		var y0=rect.position.y+header_h+pad
		for i in range(SLOTS):
			var c=i%grid.x
			var r=i/grid.x
			slots.append(Rect2(Vector2(x0+c*(cell+gap),y0+r*(cell+gap)),Vector2(cell,cell)))
		out["slots"]=slots
	return out
static func layout_collapsed_blocked(vp:Vector2,s:float,margin:float,header_h:float,handle_w:float,reserved:Array)->Dictionary:
	var rect=Rect2(Vector2(vp.x-margin-handle_w,vp.y-margin-header_h),Vector2(handle_w,header_h))
	return {"visible":true,"expanded":false,"blocked":true,"cols":0,"rows":0,"cell":0.0,"scale":s,"panel":rect,"header":rect,"slots":[]}
# First-use card: non-modal, above the tray (never over it), inside the picture. -> {"card","ok","never"}
static func card_layout(vp:Vector2,panel:Rect2,s:float)->Dictionary:
	var w=minf(roundf(330.0*s),vp.x-24.0)
	var h=roundf(150.0*s)
	var margin=roundf(MARGIN*s)
	var x=clampf(vp.x-margin-w,margin*0.5,maxf(vp.x-w-margin*0.5,0.0))
	var y=panel.position.y-h-roundf(8.0*s)
	if y<margin*0.5:
		# no room above the tray: put it to the left of it, at the bottom
		x=panel.position.x-w-roundf(8.0*s)
		y=vp.y-margin-h
	x=maxf(x,0.0);y=maxf(y,0.0)
	var card=Rect2(Vector2(x,y),Vector2(w,h))
	var bh=roundf(26.0*s)
	var by=card.end.y-bh-roundf(8.0*s)
	var bw=roundf(86.0*s)
	var ok=Rect2(Vector2(card.end.x-2.0*bw-roundf(16.0*s),by),Vector2(bw,bh))
	var never=Rect2(Vector2(card.end.x-bw-roundf(8.0*s),by),Vector2(bw,bh))
	return {"card":card,"ok":ok,"never":never}
static func _hits(rect:Rect2,reserved:Array)->bool:
	for r in reserved:
		if rect.intersects(r):return true
	return false

# ---------- state ----------
func setup(core_,editor_,viewer_):
	core=core_;editor=editor_;viewer=viewer_
	process_mode=Node.PROCESS_MODE_ALWAYS
	z_index=100
func shown()->bool:
	return viewer!=null and viewer.active and editor!=null and editor.tray_revision>=0
func vp_size()->Vector2:
	return viewer.vp_size()
func current_layout()->Dictionary:
	last_layout=layout(vp_size(),dpi(),expanded)
	return last_layout
func dpi()->float:
	return maxf(DisplayServer.screen_get_scale(),1.0)
func slot_at(pos:Vector2)->int:
	var l=last_layout
	if l.is_empty() or not l.expanded:return -1
	for i in range(l.slots.size()):
		if l.slots[i].has_point(pos):return i
	return -1
# The collapse / expand control: expanded = a text button at the right end of the header; collapsed = the whole handle. Pure.
static func toggle_rect(l:Dictionary,s:float)->Rect2:
	var h:Rect2=l.header
	if not l.expanded:return h
	var w=minf(roundf(76.0*s),h.size.x*0.5)
	return Rect2(Vector2(h.end.x-w-roundf(3.0*s),h.position.y+roundf(2.0*s)),Vector2(w,h.size.y-roundf(4.0*s)))
func in_tray(pos:Vector2)->bool:
	var l=last_layout
	return not l.is_empty() and l.panel.has_point(pos)
func clear_selection():
	selected=-1
func set_prefs(v):
	first_use_seen=v.get("firstUseSeen")==true
	if first_use_seen:card_visible=false
	return {"ok":true}
func _process(_dt):
	var show=shown()
	wiring_clock+=_dt
	if show and wiring_clock>=0.4:
		wiring_clock=0.0
		wiring_cache=editor.wiring_nodes()
	if visible!=show:
		visible=show
		if not show:selected=-1;down_in_tray=false;card_visible=false
	if show:
		current_layout()
		queue_redraw()

# ---------- input: returns true when the event was used ----------
func handle(event)->bool:
	if not shown():return false
	current_layout()
	if event is InputEventKey:
		if event.pressed and not event.echo and event.keycode==KEY_ESCAPE and selected>=0:
			selected=-1;return true
		return false
	if event is InputEventMouseMotion:
		mouse=event.position
		hover=slot_at(event.position)
		if viewer.panning or not editor.drag.is_empty():return false
		return in_tray(event.position)
	if event is InputEventMouseButton:
		mouse=event.position
		if card_visible:
			var cl=card_layout(vp_size(),last_layout.panel,last_layout.scale)
			if cl.card.has_point(event.position):
				if event.pressed and event.button_index==MOUSE_BUTTON_LEFT:
					if cl.ok.has_point(event.position):card_visible=false
					elif cl.never.has_point(event.position):
						card_visible=false;first_use_seen=true
						print("P4A_TRAY_EVENT "+JSON.stringify({"type":"pref","key":"firstUseSeen","value":true}))
				return true
		var inside=in_tray(event.position)
		if event.pressed:
			if event.button_index==MOUSE_BUTTON_RIGHT and selected>=0:
				# placing: right is "cancel" everywhere (also over the tray); the decision is made on release so a right drag still pans
				rc_track=true;rc_in_tray=inside;rc_pos=event.position;rc_ms=Time.get_ticks_msec()
				if inside:
					down_in_tray=true
					return true
				return false
			if inside:
				down_in_tray=true
				_press(event)
				return true
			down_in_tray=false
			if event.button_index==MOUSE_BUTTON_LEFT and selected>=0:
				return _place(event.position)
			if event.button_index==MOUSE_BUTTON_LEFT:
				var badge=badge_at(event.position)
				if badge!="":
					down_in_tray=true   # swallow the matching release too
					print("P4A_TRAY_EVENT "+JSON.stringify({"type":"wiring-badge","name":badge}))
					return true
			return false
		if event.button_index==MOUSE_BUTTON_RIGHT and rc_track:
			rc_track=false
			if selected>=0 and event.position.distance_to(rc_pos)<=RC_CLICK_PX*maxf(1.0,last_layout.get("scale",1.0)) and Time.get_ticks_msec()-rc_ms<=RC_CLICK_MS:
				selected=-1
			if rc_in_tray:
				down_in_tray=false;return true
			return false
		# release: swallow only the release of a click that started in the tray
		if down_in_tray and (event.button_index==MOUSE_BUTTON_LEFT or event.button_index==MOUSE_BUTTON_RIGHT):
			down_in_tray=false;return true
		return inside and (event.button_index==MOUSE_BUTTON_WHEEL_UP or event.button_index==MOUSE_BUTTON_WHEEL_DOWN)
	return false
func _press(event):
	if event.button_index==MOUSE_BUTTON_WHEEL_UP or event.button_index==MOUSE_BUTTON_WHEEL_DOWN:return
	var l=last_layout
	if l.header.has_point(event.position):
		if event.button_index==MOUSE_BUTTON_LEFT:
			expanded=not expanded
			if not expanded:selected=-1
		return
	var i=slot_at(event.position)
	if i<0:return
	if event.button_index==MOUSE_BUTTON_RIGHT:
		_emit_clear(i);return
	if event.button_index!=MOUSE_BUTTON_LEFT:return
	var it=editor.tray_items[i]
	if it==null:return
	if selected==i:selected=-1;return
	if not it.placeable:
		selected=-1
		core.notice("这一格暂时不能放置："+str(it.reason))
		return
	selected=i
	_request_preview(i)
func _request_preview(i):
	if requested_preview.get(i,-2)==editor.tray_revision:return
	requested_preview[i]=editor.tray_revision
	print("P4A_TRAY_EVENT "+JSON.stringify({"type":"preview","slot":i,"revision":editor.tray_revision}))
func _emit_clear(i):
	if editor.tray_items[i]==null:return
	if selected==i:selected=-1
	print("P4A_TRAY_EVENT "+JSON.stringify({"type":"clear","slot":i,"revision":editor.tray_revision}))
	# the slot empties at once; the Hub's answer (a new tray-set) confirms it
	editor.tray_items[i]=null
func _place(pos:Vector2)->bool:
	var it=editor.tray_items[selected]
	var r=editor.place(selected,viewer.world_of(pos))
	if r.get("ok",false) and it!=null and it.wiring=="pending" and not first_use_seen and not card_shown_session:
		card_visible=true;card_shown_session=true
	if not r.get("ok",false):
		core.notice(str(r.get("message","没有放置。")))
		if r.get("keep_selected",true)==false:selected=-1
	return true   # a click that tried to place is never also a pick

# ---------- drawing ----------
func _draw():
	if not shown():return
	var l=last_layout
	if l.is_empty():return
	var s=l.scale
	var font=ThemeDB.fallback_font
	var fs=int(roundf(13.0*s))
	var panel:Rect2=l.panel
	draw_rect(panel,Color(0.07,0.09,0.13,0.9),true)
	draw_rect(panel,Color(0.78,0.66,0.38,0.9),false,maxf(1.0,roundf(s)))
	var used=0
	for it in editor.tray_items:
		if it!=null:used+=1
	var tg:Rect2=toggle_rect(l,s)
	var hot=tg.has_point(mouse)
	if l.expanded:
		draw_string(font,l.header.position+Vector2(roundf(8.0*s),l.header.size.y*0.5+fs*0.36),"建造栏 "+str(used)+"/30",HORIZONTAL_ALIGNMENT_LEFT,l.header.size.x-tg.size.x-roundf(14.0*s),fs,Color(0.95,0.9,0.75))
		draw_rect(tg,Color(0.38,0.34,0.2,1) if hot else Color(0.2,0.25,0.34,1),true)
		draw_rect(tg,Color(1.0,0.85,0.45,1) if hot else Color(0.6,0.65,0.75,1),false,maxf(1.0,roundf(s)))
		draw_string(font,tg.position+Vector2(0,tg.size.y*0.5+fs*0.36),"收起 ▾",HORIZONTAL_ALIGNMENT_CENTER,tg.size.x,fs,Color(1,1,1))
	else:
		draw_rect(panel,Color(0.38,0.34,0.2,0.98) if hot else Color(0.2,0.3,0.28,0.98),true)
		draw_rect(panel,Color(1.0,0.85,0.45,1),false,maxf(1.0,roundf(s)*1.5))
		draw_string(font,l.header.position+Vector2(0,l.header.size.y*0.5+fs*0.36),"建造栏 "+str(used)+"/30 ▴",HORIZONTAL_ALIGNMENT_CENTER,l.header.size.x,fs,Color(1,1,1))
	_draw_node_badges(s,font,fs)
	if l.blocked:
		return
	if l.expanded:
		for i in range(l.slots.size()):
			var r:Rect2=l.slots[i]
			var it=editor.tray_items[i]
			draw_rect(r,Color(0.13,0.16,0.22,0.95),true)
			if it!=null:
				if it.tex!=null:
					var ts:Vector2=it.tex.get_size()
					var k=minf((r.size.x-4.0)/maxf(ts.x,1.0),(r.size.y-4.0)/maxf(ts.y,1.0))
					var dr=Rect2(r.position+(r.size-ts*k)*0.5,ts*k)
					draw_texture_rect(it.tex,dr,false,Color(1,1,1,1) if it.placeable else Color(0.5,0.5,0.5,0.45))
				else:
					draw_string(font,r.position+Vector2(3,r.size.y*0.5),"?",HORIZONTAL_ALIGNMENT_CENTER,r.size.x-6,fs,Color(0.7,0.7,0.7))
				if it.placeable:
					_draw_cell_badge(r,it,s,font)
				if not it.placeable:
					draw_line(r.position+Vector2(3,3),r.position+r.size-Vector2(3,3),Color(0.85,0.3,0.3,0.7),maxf(1.0,roundf(s)))
			var col=Color(0.35,0.4,0.5,0.9)
			if i==selected:col=Color(0.35,1.0,0.75,1.0)
			elif i==hover and it!=null:col=Color(1.0,0.85,0.45,1.0)
			draw_rect(r,col,false,maxf(1.0,roundf(s)*(2.0 if i==selected else 1.0)))
		# name / reason of the hovered slot, just above the panel
		if hover>=0 and editor.tray_items[hover]!=null:
			var it2=editor.tray_items[hover]
			var text=hover_text(it2)
			var tw=font.get_string_size(text,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x
			var box=Rect2(Vector2(panel.end.x-tw-roundf(16.0*s),panel.position.y-roundf(26.0*s)-4.0),Vector2(tw+roundf(12.0*s),roundf(22.0*s)))
			draw_rect(box,Color(0,0,0,0.78),true)
			draw_string(font,box.position+Vector2(roundf(6.0*s),box.size.y*0.5+fs*0.36),text,HORIZONTAL_ALIGNMENT_LEFT,-1,fs,Color(1,1,1))
	_draw_ghost(s,font,fs)
	_draw_pending(s,font,fs)
	_draw_card(s,font,fs)
func _draw_ghost(s,font,fs):
	if selected<0 or not last_layout.expanded or in_tray(mouse):return
	var it=editor.tray_items[selected]
	if it==null:return
	var tex=editor.tray_big.get(selected,it.tex)
	if tex==null:return
	var zoom=core.game.get_canvas_transform().get_scale()
	var size:Vector2=editor.placement_size(selected)*zoom   # the same function the placement uses
	var top_left:Vector2=mouse+editor.anchor_offset(it,size)   # blocks: aligned to their anchor, so the preview shows exactly where the placement lands
	draw_texture_rect(tex,Rect2(top_left,size),false,Color(1,1,1,0.55))
	draw_string(font,top_left+Vector2(size.x+6,0),"点击放置，右键或 Esc 取消",HORIZONTAL_ALIGNMENT_LEFT,-1,fs,Color(0.9,1,0.9))
func _draw_pending(s,font,fs):
	for p in editor.added.keys():
		var a=editor.added[p]
		if a.state!="importing" or not is_instance_valid(a.node) or a.node.get_parent()==null:continue
		var at=core.game.get_canvas_transform()*a.node.global_position
		draw_string(font,at+Vector2(-30,-roundf(24.0*s)),"导入中…",HORIZONTAL_ALIGNMENT_LEFT,-1,fs,Color(1,0.9,0.5))

# ---------- badges, markers, first-use card ----------
# Cell badge: "装饰" (yellow) = only the look, an AI wires the behaviour; "积木" (blue) = an official ready-made block that already behaves (spring, spike, ...).
# A block is recognised by its badge (block / prefab), its prefab id or the behavior flag the Hub sends with it.
func is_block(it)->bool:
	return str(it.get("badge",""))=="block" or str(it.get("badge",""))=="prefab" or str(it.get("prefab",""))!="" or it.get("behavior",false)==true
func badge_text(it)->String:
	if is_block(it):return str(it.description) if str(it.get("description",""))!="" else "积木"
	if it.wiring=="pending":return "装饰：只有外观，机制待 AI 接线"
	return "装饰：只有外观"
# The hover line above the tray: "<name>：<what a block does>" for blocks, "<name>  ·  装饰：只有外观" for pictures, the reason when it cannot be placed.
func hover_text(it)->String:
	if not it.placeable:return str(it.label)+"（不可放：%s）"%str(it.reason)
	if is_block(it):return str(it.label)+"："+badge_text(it)
	return str(it.label)+"  ·  "+badge_text(it)
func cell_badge_color(it)->Color:
	return Color(0.4,0.8,1.0,0.95) if is_block(it) else Color(1.0,0.78,0.25,0.95)
func _draw_cell_badge(r:Rect2,it,s,font):
	var col=cell_badge_color(it)
	var d=maxf(6.0,roundf(7.0*s))
	draw_rect(Rect2(r.position+Vector2(r.size.x-d-1,1),Vector2(d,d)),col,true)
	if it.wiring=="pending":draw_rect(Rect2(r.position+Vector2(r.size.x-d-1,1),Vector2(d,d)),Color(0.1,0.1,0.1,0.9),false,1.0)
func _badge_rect(n,s)->Rect2:
	var zoom=core.game.get_canvas_transform().get_scale()
	var r:Rect2=viewer.world_rect_of(n)
	var tl:Vector2=core.game.get_canvas_transform()*r.position
	var sz:Vector2=r.size*zoom
	return Rect2(tl+Vector2(sz.x-roundf(16.0*s),-roundf(8.0*s)),Vector2(roundf(18.0*s),roundf(18.0*s)))
# The "线" badge of a not-yet-wired object under the pointer -> that node's name (else "").
func badge_at(pos:Vector2)->String:
	if last_layout.is_empty():return ""
	for n in wiring_cache:
		if not is_instance_valid(n) or n.get_parent()==null:continue
		if _badge_rect(n,last_layout.scale).grow(2.0).has_point(pos):return str(n.name)
	return ""
func _draw_node_badges(s,font,fs):
	var hover_text=""
	var hover_at=Vector2.ZERO
	var zoom=core.game.get_canvas_transform().get_scale()
	for n in wiring_cache:
		if not is_instance_valid(n) or n.get_parent()==null:continue
		var r:Rect2=viewer.world_rect_of(n)
		var tl:Vector2=core.game.get_canvas_transform()*r.position
		var sz:Vector2=r.size*zoom
		var b=_badge_rect(n,s)
		draw_circle(b.get_center(),b.size.x*0.5,Color(1.0,0.72,0.2,0.95))
		draw_string(font,b.position+Vector2(0,b.size.y*0.5+fs*0.34),"线",HORIZONTAL_ALIGNMENT_CENTER,b.size.x,int(fs*0.9),Color(0.12,0.1,0.05))
		if b.grow(2.0).has_point(mouse) or Rect2(tl,sz).has_point(mouse):
			hover_text="只有外观，还没有机制；点这个“线”让 AI 接线";hover_at=b.position
	if hover_text!="" and not in_tray(mouse):
		var tw=ThemeDB.fallback_font.get_string_size(hover_text,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x
		var box=Rect2(hover_at+Vector2(-tw-roundf(10.0*s),-roundf(4.0*s)),Vector2(tw+roundf(12.0*s),roundf(22.0*s)))
		draw_rect(box,Color(0,0,0,0.8),true)
		draw_string(ThemeDB.fallback_font,box.position+Vector2(roundf(6.0*s),box.size.y*0.5+fs*0.36),hover_text,HORIZONTAL_ALIGNMENT_LEFT,-1,fs,Color(1,0.95,0.8))
func _draw_card(s,font,fs):
	if not card_visible:return
	var cl=card_layout(vp_size(),last_layout.panel,last_layout.scale)
	draw_rect(cl.card,Color(0.07,0.09,0.13,0.94),true)
	draw_rect(cl.card,Color(1.0,0.78,0.25,0.9),false,maxf(1.0,roundf(s)))
	var pad=roundf(10.0*s)
	draw_string(font,cl.card.position+Vector2(pad,pad+fs),"这件物品现在只有外观。",HORIZONTAL_ALIGNMENT_LEFT,cl.card.size.x-2.0*pad,int(fs*1.1),Color(1,0.95,0.8))
	draw_multiline_string(font,cl.card.position+Vector2(pad,pad+fs*2.5),"你可以让 AI 赋予它任何用途，比如弹簧、陷阱、传送门，甚至一个会起飞的箱子。摆好之后点上方工具栏的“让 AI 接线”。",HORIZONTAL_ALIGNMENT_LEFT,cl.card.size.x-2.0*pad,int(fs*0.92),4,Color(0.88,0.9,0.95))
	for pair in [[cl.ok,"知道了"],[cl.never,"不再提示"]]:
		draw_rect(pair[0],Color(0.2,0.25,0.34,1),true)
		draw_rect(pair[0],Color(0.6,0.65,0.75,1),false,1.0)
		draw_string(font,pair[0].position+Vector2(0,pair[0].size.y*0.5+fs*0.36),pair[1],HORIZONTAL_ALIGNMENT_CENTER,pair[0].size.x,int(fs*0.95),Color(1,1,1))
