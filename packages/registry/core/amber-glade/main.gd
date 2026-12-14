# Core bootstrap. Player/actor/mechanism implementations remain byte-identical to the source toolkit.
extends "res://_Consumer/platformer/main.gd"

var _backdrop: Sprite2D

func _fit_background():
	if not is_instance_valid(_backdrop):return
	var size=get_viewport_rect().size
	var cover=maxf(size.x/1280.0,size.y/800.0)
	var extent=Vector2(1280,800)*cover
	_backdrop.scale=extent/_backdrop.texture.get_size()
	_backdrop.position=(size-extent)/2.0

func build_environment():
	background_layer=CanvasLayer.new()
	background_layer.layer=-10
	add_child(background_layer)
	_backdrop=visual(background_layer,"Environment/backgrounds/grass_far.png",Vector2.ZERO,Vector2(1280,800))
	get_viewport().size_changed.connect(_fit_background)
	_fit_background()
	var terrain=preload("res://Core/trail.tscn").instantiate()
	world.name="World";world.add_child(terrain)
	solid(Vector2(-64,0),Vector2(64,1200),false)
	solid(Vector2(3584,0),Vector2(64,1200),false)
	mechanism("bounce",Vector2(880,832),{})
	mechanism("moving",Vector2(1000,730),{"width":150,"a":[1000,730],"b":[1050,600],"speed":85})
	mechanism("moving",Vector2(1248,456),{"width":192,"a":[1248,456],"b":[1370,340],"speed":70})
	mechanism("falling",Vector2(540,656),{"width":112,"delay":0.6})
	mechanism("checkpoint",Vector2(1216,786),{})
	mechanism("checkpoint",Vector2(2440,786),{})
	mechanism("spike",Vector2(1728,786),{})
	mechanism("goal",Vector2(3400,786),{})
	make_block(Vector2(608,480));make_block(Vector2(672,480))
	for point in [Vector2(210,720),Vector2(350,710),Vector2(420,525),Vector2(470,510),Vector2(740,395),Vector2(810,390),Vector2(860,720),Vector2(1030,650),Vector2(1130,520),Vector2(1190,510),Vector2(1470,460),Vector2(1550,450),Vector2(1600,710),Vector2(1930,710),Vector2(2150,710),Vector2(2380,710)]:make_collectible(point)

func setup_audio():
	var cfg=JSON.parse_string(FileAccess.get_file_as_string("res://Core/audio.json"))
	for item in cfg.assets:
		audio_streams[item.event]=AudioStreamWAV.load_from_file("res://Audio/SFX/"+item.file)
		audio_gains[item.event]=float(item.recommended_gain_db)-5.0
	for i in range(4):
		var voice=AudioStreamPlayer.new()
		add_child(voice);audio_pool.append(voice)

func sound(event):
	if not audio_streams.has(event):return
	for voice in audio_pool:
		if not voice.playing:
			voice.stream=audio_streams[event];voice.volume_db=audio_gains[event];voice.play();return

func browse():
	help_card.visible=not help_card.visible

func make_hud():
	super.make_hud()
	hud.text="%02d"%score
	boss_bar.hide();boss_housing.hide()
	hint.text="SUNGRASS TRAIL  |  A/D Move  SPACE Jump  S Stomp  R Restart  H Help"
	help_card.get_child(0).text="SUNGRASS TRAIL\n\nA/D Move · SPACE Jump · S Stomp · R Restart\nF5 Save · F9 Load · H/Tab Help\n\nFollow the amber seeds, light the lantern,\nand jump onto Bellroot to open the eastern gate.\n\nExplore the high path using springs and moving platforms."

func _ready():
	super._ready()
	name="SungrassTrail";player.name="Hero";boss.name="BellrootGuardian"
	layout.identity="amber-glade:sungrass-trail:starter-3"
	show_notice("SUNGRASS TRAIL  /  Follow the amber seeds to the eastern gate",6)
