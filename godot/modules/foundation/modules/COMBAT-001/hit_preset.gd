extends Resource

@export var label: String = "Light"
@export_range(0.0, 0.2) var pause_seconds: float = 0.045
@export_range(0.0, 0.4) var flash_seconds: float = 0.10
@export_range(0.0, 20.0) var shake_pixels: float = 3.5
@export_range(0.0, 0.8) var shake_seconds: float = 0.15
@export var impulse: float = 110.0
@export var damage: int = 8
