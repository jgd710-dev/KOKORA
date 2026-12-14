# SPDX-License-Identifier: MIT
# Godot CharacterBody2D template adaptation. Native move_and_slide performs collisions.
# Godot Engine contributors: see LICENSE-Godot.txt. No global class or input settings.
extends CharacterBody2D
signal moved(direction: Vector2)
@export var speed: float = 240.0
@export var input_left: StringName = &"ui_left"
@export var input_right: StringName = &"ui_right"
@export var input_up: StringName = &"ui_up"
@export var input_down: StringName = &"ui_down"
@export var read_input: bool = true
@export var impulse_decay: float = 900.0
var facing: Vector2 = Vector2.DOWN
var _command: Vector2 = Vector2.ZERO
var _impulse: Vector2 = Vector2.ZERO

func set_input_vector(value: Vector2) -> void:
	_command = value.limit_length(1.0)

func apply_knockback(direction: Vector2, strength: float) -> void:
	_impulse += direction.normalized() * strength

func _physics_process(delta: float) -> void:
	var direction := Input.get_vector(input_left, input_right, input_up, input_down) if read_input else _command
	if not direction.is_zero_approx(): facing = direction
	velocity = direction * speed + _impulse
	_impulse = _impulse.move_toward(Vector2.ZERO, impulse_decay * delta)
	move_and_slide()
	moved.emit(direction)
