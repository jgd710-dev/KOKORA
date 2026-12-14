extends Control
## Two native Control layouts bind the same signal-driven model; no second state store.
@export var health_path: NodePath
@export var energy_path: NodePath
@export var score_path: NodePath
var model: Resource

func bind(source: Resource) -> void:
	if is_instance_valid(model) and model.changed.is_connected(_sync):
		model.changed.disconnect(_sync)
	model = source
	if is_instance_valid(model) and not model.changed.is_connected(_sync):
		model.changed.connect(_sync)
	if is_node_ready(): _sync()

func _ready() -> void:
	_sync()

func _sync() -> void:
	if not is_instance_valid(model): return
	var health: ProgressBar = get_node(health_path)
	var energy: ProgressBar = get_node(energy_path)
	health.max_value = model.max_health
	health.value = model.health
	energy.max_value = model.max_energy
	energy.value = model.energy
	get_node(score_path).text = "SCORE  %04d" % model.score
	health.tooltip_text = "HP %d / %d" % [model.health, model.max_health]
	energy.tooltip_text = "ENERGY %d / %d" % [model.energy, model.max_energy]
