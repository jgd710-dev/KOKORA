extends StaticBody2D
# One reusable terrain component. Repeated tiles share Godot's cached Texture2D resources.
@export var width: int = 512
@export var depth: int = 256
@export var one_way: bool = false
func _ready():
	collision_layer=1;collision_mask=0
	var shape=CollisionShape2D.new()
	var rectangle=RectangleShape2D.new();rectangle.size=Vector2(width,32 if one_way else depth)
	shape.shape=rectangle;shape.position=rectangle.size/2;shape.one_way_collision=one_way;shape.one_way_collision_margin=8
	add_child(shape)
	var top=load("res://Tilesets/grass/top_center.png")
	var fill=load("res://Tilesets/grass/fill_center.png")
	for x in range(0,width,64):
		for y in range(0,64 if one_way else depth,64):
			var sprite=Sprite2D.new();sprite.centered=false;sprite.texture=top if y==0 else fill
			sprite.position=Vector2(x,y-32);sprite.scale=Vector2(min(64,width-x),64)/sprite.texture.get_size()
			add_child(sprite)
