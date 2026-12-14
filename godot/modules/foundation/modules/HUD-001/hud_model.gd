extends Resource
var health: float = 100.0
var max_health: float = 100.0
var energy: float = 60.0
var max_energy: float = 60.0
var score: int = 0

func set_health(current: float, maximum: float = 100.0) -> void:
	max_health = maxf(maximum, 1.0)
	health = clampf(current, 0.0, max_health)
	changed.emit()

func set_energy(current: float, maximum: float = 60.0) -> void:
	max_energy = maxf(maximum, 1.0)
	energy = clampf(current, 0.0, max_energy)
	changed.emit()

func set_score(value: int) -> void:
	score = maxi(value, 0)
	changed.emit()
