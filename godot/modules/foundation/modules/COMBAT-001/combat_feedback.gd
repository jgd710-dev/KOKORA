extends Node
## Explicit participants only. No SceneTree pause, Engine.time_scale, InputMap or autoload.
signal hit_applied(target: CanvasItem, hit: Dictionary)
signal knockback_requested(target: CanvasItem, direction: Vector2, impulse: float)
signal vfx_requested(world_position: Vector2, direction: Vector2, preset: Resource)
signal sfx_requested(event: String, preset: Resource)

const FLASH = preload("flash.gdshader")
const LIGHT = preload("light.tres")
const HEAVY = preload("heavy.tres")
var _paused: Dictionary = {}
var _flashes: Dictionary = {}
var _camera: Camera2D
var _shake_left: float = 0.0
var _shake_duration: float = 0.0
var _shake_strength: float = 0.0
var _contribution: Vector2 = Vector2.ZERO
var _phase: float = 0.0

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS

func bind_camera(camera: Camera2D) -> void:
	_remove_camera_contribution()
	_camera = camera
	_shake_left = 0.0

func apply_hit(target: CanvasItem, hit: Dictionary, participants: Array = []) -> void:
	if not is_instance_valid(target) or not target.is_inside_tree():
		return
	var preset: Resource = hit.get("preset", LIGHT)
	if preset == null:
		return
	var direction: Vector2 = hit.get("direction", Vector2.RIGHT)
	direction = direction.normalized()
	for participant in participants:
		if is_instance_valid(participant) and participant is Node and participant != self:
			_pause_participant(participant, preset.pause_seconds)
	_flash(target, preset.flash_seconds)
	_shake_duration = maxf(_shake_duration, preset.shake_seconds)
	_shake_left = maxf(_shake_left, preset.shake_seconds)
	_shake_strength = maxf(_shake_strength, preset.shake_pixels)
	knockback_requested.emit(target, direction, preset.impulse)
	vfx_requested.emit(target.get_global_transform().origin, direction, preset)
	sfx_requested.emit("hit", preset)
	hit_applied.emit(target, hit)

func _pause_participant(node: Node, seconds: float) -> void:
	if seconds <= 0.0:
		return
	var id: int = node.get_instance_id()
	if not _paused.has(id):
		_paused[id] = {"ref": weakref(node), "process": node.is_processing(), "physics": node.is_physics_processing(), "left": seconds}
	else:
		_paused[id].left = maxf(_paused[id].left, seconds)
	node.set_process(false)
	node.set_physics_process(false)

func _flash(target: CanvasItem, seconds: float) -> void:
	if seconds <= 0.0:
		return
	var id: int = target.get_instance_id()
	if _flashes.has(id) and target.material == _flashes[id].overlay:
		_flashes[id].left = maxf(_flashes[id].left, seconds)
		return
	var overlay := ShaderMaterial.new()
	overlay.shader = FLASH
	_flashes[id] = {"ref": weakref(target), "original": target.material, "overlay": overlay, "left": seconds}
	target.material = overlay

func _process(delta: float) -> void:
	for id in _paused.keys():
		_paused[id].left -= delta
		if _paused[id].left <= 0.0:
			_restore_pause(_paused[id])
			_paused.erase(id)
	for id in _flashes.keys():
		_flashes[id].left -= delta
		if _flashes[id].left <= 0.0:
			_restore_flash(_flashes[id])
			_flashes.erase(id)
	_remove_camera_contribution()
	if _shake_left > 0.0 and is_instance_valid(_camera):
		_shake_left = maxf(0.0, _shake_left - delta)
		_phase += delta * 97.0
		_contribution = Vector2(sin(_phase), cos(_phase * 1.37)) * _shake_strength * (_shake_left / maxf(0.001, _shake_duration))
		_camera.offset += _contribution
	else:
		_shake_strength = 0.0
		_shake_duration = 0.0

func _remove_camera_contribution() -> void:
	if is_instance_valid(_camera):
		_camera.offset -= _contribution
	_contribution = Vector2.ZERO

func _restore_pause(record: Dictionary) -> void:
	var node: Node = record.ref.get_ref()
	if is_instance_valid(node):
		node.set_process(record.process)
		node.set_physics_process(record.physics)

func _restore_flash(record: Dictionary) -> void:
	var target: CanvasItem = record.ref.get_ref()
	if is_instance_valid(target) and target.material == record.overlay:
		target.material = record.original

func cancel_all() -> void:
	for record in _paused.values():
		_restore_pause(record)
	for record in _flashes.values():
		_restore_flash(record)
	_paused.clear()
	_flashes.clear()
	_remove_camera_contribution()
	_shake_left = 0.0
	_shake_strength = 0.0
	_shake_duration = 0.0

func _exit_tree() -> void:
	cancel_all()
