extends Node2D
## Native one-shot particles / animated sprites own playback; this adapter owns cleanup.
signal effect_started(instance: Node2D)
signal effect_finished(instance_id: int)
signal rejected(reason: String)
@export_range(1, 64) var max_active: int = 24
var _active: Dictionary = {}

func play_effect(scene: PackedScene, position_world: Vector2, angle: float = 0.0, timeout: float = 2.0) -> Node2D:
	if scene == null or timeout <= 0:
		rejected.emit("INVALID_EFFECT")
		return null
	var effect = scene.instantiate()
	if not (effect is CPUParticles2D or effect is GPUParticles2D or effect is AnimatedSprite2D):
		effect.free()
		rejected.emit("ONE_SHOT_PARTICLES_OR_SPRITE_REQUIRED")
		return null
	if effect is AnimatedSprite2D and (effect.sprite_frames == null or effect.sprite_frames.get_animation_loop(effect.animation)):
		effect.free()
		rejected.emit("NON_LOOPING_ANIMATION_REQUIRED")
		return null
	if _active.size() >= max_active: _finish(int(_active.keys()[0]))
	add_child(effect)
	effect.global_position = position_world
	effect.global_rotation = angle
	var id: int = effect.get_instance_id()
	var timer := Timer.new()
	timer.one_shot = true
	timer.wait_time = timeout
	add_child(timer)
	_active[id] = {"effect": weakref(effect), "timer": timer}
	timer.timeout.connect(_finish.bind(id), CONNECT_ONE_SHOT)
	effect.tree_exiting.connect(_finish.bind(id), CONNECT_ONE_SHOT)
	if effect is AnimatedSprite2D:
		effect.animation_finished.connect(_finish.bind(id), CONNECT_ONE_SHOT)
		effect.play()
	else:
		effect.one_shot = true
		effect.finished.connect(_finish.bind(id), CONNECT_ONE_SHOT)
		effect.restart()
	timer.start()
	effect_started.emit(effect)
	return effect

func _finish(id: int) -> void:
	if not _active.has(id): return
	var item: Dictionary = _active[id]
	_active.erase(id)
	if is_instance_valid(item.timer):
		item.timer.stop()
		item.timer.queue_free()
	var effect = item.effect.get_ref()
	if is_instance_valid(effect) and not effect.is_queued_for_deletion(): effect.queue_free()
	effect_finished.emit(id)

func active_count() -> int:
	return _active.size()

func cancel_all() -> void:
	for id in _active.keys(): _finish(int(id))

func _exit_tree() -> void:
	cancel_all()
