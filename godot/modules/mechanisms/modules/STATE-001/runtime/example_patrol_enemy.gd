extends Node2D
## KOKORA example for the Godot State Charts plugin: an enemy that patrols, notices the player, chases, attacks, and goes back to patrolling.
## The state chart is built in code, so it works the same in any scene. Copy it into your game and adapt it; the plugin itself stays untouched.
## Set `target` to the player node (a Node2D). Every state change prints "SC_STATE <name>" so a headless run can show the states really changed.
## Signals: attacked(target) is emitted each time the attack state is entered, so the game can apply damage, play an animation, etc.

signal attacked(target)

@export var patrol_points: Array[Vector2] = [Vector2(-80, 0), Vector2(80, 0)]
@export var patrol_speed: float = 60.0
@export var chase_speed: float = 120.0
@export var sight_range: float = 160.0     ## the player is noticed inside this distance
@export var lose_range: float = 240.0      ## the player is lost outside this distance (bigger than sight_range, so it does not flicker)
@export var attack_range: float = 30.0
var target: Node2D = null

var chart: StateChart
var state_name: String = ""
var _patrol_index := 0
var _home := Vector2.ZERO
var _in_sight := false
var _in_attack := false

func _ready() -> void:
	_home = global_position
	# Build the whole chart BEFORE it enters the scene tree: a StateChart checks for its single child state in _ready,
	# which runs the moment it is added to the tree.
	chart = StateChart.new()
	chart.name = "StateChart"
	var root := CompoundState.new()
	root.name = "Root"
	chart.add_child(root)
	var patrol := _state(root, "Patrol")
	var chase := _state(root, "Chase")
	var attack := _state(root, "Attack")
	root.initial_state = root.get_path_to(patrol)
	_link(patrol, chase, "player_seen")
	_link(chase, attack, "player_in_range")
	_link(attack, chase, "player_out_of_range")
	_link(chase, patrol, "player_lost")
	_link(attack, patrol, "player_lost")
	patrol.state_entered.connect(func(): _entered("Patrol"))
	chase.state_entered.connect(func(): _entered("Chase"))
	attack.state_entered.connect(func():
		_entered("Attack")
		attacked.emit(target))
	patrol.state_physics_processing.connect(_patrol_step)
	chase.state_physics_processing.connect(_chase_step)
	add_child(chart)   # last: now the chart starts (its first state is entered one frame later)

func _state(parent: Node, state_node_name: String) -> AtomicState:
	var s := AtomicState.new()
	s.name = state_node_name
	parent.add_child(s)
	return s

func _link(from: StateChartState, to: StateChartState, event: String) -> void:
	var t := Transition.new()
	t.name = "On %s to %s" % [event, to.name]
	from.add_child(t)
	t.to = t.get_path_to(to)
	t.event = event

func _entered(state_node_name: String) -> void:
	state_name = state_node_name
	print("SC_STATE ", state_node_name)

func _physics_process(_delta: float) -> void:
	# the game decides what the enemy perceives; the chart decides what to do about it
	if target == null or chart == null:
		return
	var distance := global_position.distance_to(target.global_position)
	if not _in_sight and distance <= sight_range:
		_in_sight = true
		chart.send_event("player_seen")
	elif _in_sight and distance > lose_range:
		_in_sight = false
		_in_attack = false
		chart.send_event("player_lost")
	if _in_sight:
		if not _in_attack and distance <= attack_range:
			_in_attack = true
			chart.send_event("player_in_range")
		elif _in_attack and distance > attack_range * 1.5:
			_in_attack = false
			chart.send_event("player_out_of_range")

func _patrol_step(delta: float) -> void:
	if patrol_points.is_empty():
		return
	var goal := _home + patrol_points[_patrol_index]
	global_position = global_position.move_toward(goal, patrol_speed * delta)
	if global_position.distance_to(goal) < 1.0:
		_patrol_index = (_patrol_index + 1) % patrol_points.size()

func _chase_step(delta: float) -> void:
	if target != null:
		global_position = global_position.move_toward(target.global_position, chase_speed * delta)
