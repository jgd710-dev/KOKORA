extends RefCounted
# PCAM-001 helpers for Phantom Camera 0.11.0.4 (2D). Static functions, no state. Every function works with the Camera2D the game already has.
# The plugin's node classes (PhantomCameraHost, PhantomCamera2D, ...) are global class names, so no paths are needed here.
# Phantom Camera only takes over a Camera2D that has a PhantomCameraHost child; without one nothing changes.

# Make sure the given Camera2D has a PhantomCameraHost child (adds one if missing). Returns the host. The camera must already be in the tree or be added right after.
static func ensure_host(camera: Camera2D) -> Node:
	for c in camera.get_children():
		if c is PhantomCameraHost:
			return c
	var host: Node = PhantomCameraHost.new()
	host.name = "PhantomCameraHost"
	camera.add_child(host)
	return host

# A camera that follows `target` (usually the player). Returns the PhantomCamera2D (a Node2D child of `parent`). priority: the one with the highest priority is the one in use.
static func follow_player(parent: Node, camera: Camera2D, target: Node2D, offset: Vector2 = Vector2.ZERO, damping: bool = true, zoom: Vector2 = Vector2.ONE, priority: int = 10) -> Node2D:
	ensure_host(camera)
	var p: Node2D = PhantomCamera2D.new()
	p.name = "PlayerPhantomCamera"
	p.follow_mode = 2        # SIMPLE: follow the target, keep the offset
	p.follow_target = target
	p.follow_offset = offset
	p.follow_damping = damping
	p.zoom = zoom
	p.priority = priority
	p.tween_on_load = false   # start on the target at once, no glide from (0,0) when the scene loads
	parent.add_child(p)
	return p

# A fixed camera for a room / area / cutscene shot at `at` (world position). It is only used when its priority is the highest (see switch_to). tween_seconds = how long the glide from the previous camera takes.
static func add_room_camera(parent: Node, at: Vector2, zoom: Vector2 = Vector2.ONE, priority: int = 0, tween_seconds: float = 0.6) -> Node2D:
	var p: Node2D = PhantomCamera2D.new()
	p.name = "RoomPhantomCamera"
	p.follow_mode = 0        # NONE: stays where it is placed
	p.position = at
	p.zoom = zoom
	p.priority = priority
	p.tween_resource.duration = tween_seconds
	p.tween_on_load = false
	parent.add_child(p)
	return p

# Make `pcam` the camera in use: give it a priority above every other PhantomCamera2D in `others` (pass the list you created) and glide to it.
static func switch_to(pcam: Node2D, others: Array) -> void:
	var top: int = 0
	for o in others:
		if o != pcam and is_instance_valid(o):
			top = maxi(top, int(o.priority))
	pcam.priority = top + 1

# Keep the camera inside a rectangle of the world (pixels): the level's edges. Works on the PhantomCamera2D, not on the Camera2D.
static func set_limits(pcam: Node2D, rect: Rect2i) -> void:
	pcam.limit_left = rect.position.x
	pcam.limit_top = rect.position.y
	pcam.limit_right = rect.position.x + rect.size.x
	pcam.limit_bottom = rect.position.y + rect.size.y

# Screen shake for `seconds`. The PhantomCamera2D that is in use must have the same noise layer (this function sets layer 1 on both). Returns the emitter node (it frees itself afterwards).
static func shake(parent: Node, pcam: Node2D, amplitude: float = 8.0, seconds: float = 0.4, frequency: float = 12.0) -> Node2D:
	var n := PhantomCameraNoise2D.new()
	n.amplitude = amplitude
	n.frequency = frequency
	n.positional_noise = true
	pcam.noise_emitter_layer = 1
	var e: Node2D = PhantomCameraNoiseEmitter2D.new()
	e.noise = n
	e.duration = seconds
	e.decay_time = 0.15
	e.noise_emitter_layer = 1
	parent.add_child(e)
	e.emit()
	var t := parent.get_tree().create_timer(seconds + 0.5)
	t.timeout.connect(func(): if is_instance_valid(e): e.queue_free())
	return e
