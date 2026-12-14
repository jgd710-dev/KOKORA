extends RefCounted
## KOKORA helper for the Lit 2D lighting plugin (optional; the plugin itself is untouched). Static functions that set up a lit scene in a few lines.
##   var recipes = <this script>               # the imported script resource, loaded by your own script
##   if recipes.renderer_ok():                 # Lit only works on the Forward+ renderer
##       recipes.add_darkness(self, Color(0.12, 0.12, 0.2))
##       recipes.add_lit_sprite(self, texture, Vector2(320, 180))
##       recipes.add_light(self, Vector2(220, 160), Color(1.0, 0.8, 0.5), 1.6, 220.0, true)
## The "builtin" functions do the same with Godot's own CanvasModulate + PointLight2D (the default choice for simple scenes: no plugin, any renderer, about 15 lights per object).
## Problems are reported with push_error("LIT_...") and nothing is changed in project settings.

## true when the project renders with Forward+ (the only renderer Lit supports). Prints LIT_RENDERER otherwise.
static func renderer_ok() -> bool:
	var method := str(ProjectSettings.get_setting("rendering/renderer/rendering_method", "forward_plus"))
	if method != "forward_plus":
		push_error("LIT_RENDERER Lit needs the Forward+ renderer but this project uses %s. Use the builtin_* functions, or ask the user to change the renderer." % method)
		return false
	return true

## Darkness for the whole scene (Lit's replacement for CanvasModulate; do not use both).
static func add_darkness(parent: Node, color: Color = Color(0.12, 0.12, 0.2)) -> Node2D:
	var node := LitCanvasModulate.new()
	node.color = color
	parent.add_child(node)
	return node

## A sprite that catches Lit light.
static func add_lit_sprite(parent: Node, texture: Texture2D, pos: Vector2, sprite_scale: Vector2 = Vector2.ONE) -> Sprite2D:
	var sprite := LitSprite2D.new()
	sprite.texture = texture
	sprite.position = pos
	sprite.scale = sprite_scale
	parent.add_child(sprite)
	return sprite

## A Lit point light. `light_range` is in pixels. Shadows need something that blocks light (a LightOccluder2D on a sprite, or SDF collision on a TileSet).
static func add_light(parent: Node, pos: Vector2, color: Color = Color.WHITE, energy: float = 1.0, light_range: float = 256.0, shadows: bool = false) -> Node2D:
	var light := LitPointLight2D.new()
	light.position = pos
	light.color = color
	light.energy = energy
	light.range = light_range
	light.shadow_enabled = shadows
	parent.add_child(light)
	return light

## Godot's own darkness (CanvasModulate).
static func add_builtin_darkness(parent: Node, color: Color = Color(0.12, 0.12, 0.2)) -> CanvasModulate:
	var node := CanvasModulate.new()
	node.color = color
	parent.add_child(node)
	return node

## Godot's own point light. A PointLight2D has no light without a texture, so a soft round one is made here (radius about `radius` pixels).
static func add_builtin_light(parent: Node, pos: Vector2, color: Color = Color.WHITE, energy: float = 1.0, radius: float = 128.0, shadows: bool = false) -> PointLight2D:
	var gradient := Gradient.new()
	gradient.set_color(0, Color.WHITE)
	gradient.set_color(1, Color(1, 1, 1, 0))
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	texture.width = 256
	texture.height = 256
	var light := PointLight2D.new()
	light.texture = texture
	light.texture_scale = radius / 128.0
	light.position = pos
	light.color = color
	light.energy = energy
	light.shadow_enabled = shadows
	parent.add_child(light)
	return light
