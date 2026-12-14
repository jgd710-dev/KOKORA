extends RefCounted
# ART-001 backup art helpers (Godot 4.7.2, 2D). Static functions, no state, no plugin. Use only when the asset library has nothing suitable.
# Every node made here is named "Generated_..." and carries the meta flag "generated" so you can list what was made and tell the user (generated_nodes).

const GENERATED_PREFIX := "Generated_"

# ---------- SVG ----------
# SVG text -> texture. oversample rasterises the drawing larger than its nominal size so it stays sharp when shown bigger (3 is a good default; 1 = nominal size).
# Godot 4.7.2 can CRASH (the whole game closes) when it is given SVG text that was cut off in the middle of a tag. So every SVG is checked first.
# Returns "" when the text looks complete (starts with <svg, every tag closed, ends with ">"), otherwise a short reason.
static func svg_problem(svg: String) -> String:
	var text := svg.strip_edges()
	if text.is_empty():
		return "empty"
	if not text.contains("<svg"):
		return "no <svg> tag"
	if not text.ends_with(">"):
		return "cut off: the text does not end with >"
	var parser := XMLParser.new()
	if parser.open_buffer(text.to_utf8_buffer()) != OK:
		return "cannot be read as XML"
	var depth := 0
	var seen_svg := false
	while true:
		var err := parser.read()
		if err == ERR_FILE_EOF:
			break
		if err != OK:
			return "XML error"
		var t := parser.get_node_type()
		if t == XMLParser.NODE_ELEMENT:
			if parser.get_node_name() == "svg":
				seen_svg = true
			if not parser.is_empty():
				depth += 1
		elif t == XMLParser.NODE_ELEMENT_END:
			depth -= 1
			if depth < 0:
				return "a closing tag without an opening tag"
	if not seen_svg:
		return "no <svg> element"
	if depth != 0:
		return "a tag is not closed"
	return ""

static func svg_texture(svg: String, oversample: float = 3.0) -> ImageTexture:
	var problem := svg_problem(svg)
	if problem != "":
		push_warning("ART_SVG_INVALID: the SVG text was not drawn (%s). Write the whole SVG, closing every tag, with width, height and viewBox." % problem)
		return null
	var image := Image.new()
	var err := image.load_svg_from_string(svg, oversample)
	if err != OK or image.is_empty():
		push_warning("ART_SVG_FAILED: the SVG text could not be drawn (error %d). Check it is valid SVG with a width, height and viewBox." % err)
		return null
	return ImageTexture.create_from_image(image)

# Same, from an .svg file in the project (any res:// path, e.g. the templates that came with this module).
static func svg_file_texture(path: String, oversample: float = 3.0) -> ImageTexture:
	if not FileAccess.file_exists(path):
		push_warning("ART_SVG_FILE_MISSING: " + path)
		return null
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		push_warning("ART_SVG_FILE_MISSING: " + path)
		return null
	return svg_texture(file.get_as_text(), oversample)

static func _tag(node: Node, node_name: String) -> void:
	node.name = node_name if node_name.begins_with(GENERATED_PREFIX) else GENERATED_PREFIX + node_name
	node.set_meta("generated", true)

# A Sprite2D showing an SVG. `at` is where the picture's anchor goes; anchor "bottom" (default, the feet / base of the object) or "center".
# display_size is the size in game pixels you want on screen; Vector2.ZERO keeps the SVG's own size. Returns null (and warns) when the SVG could not be drawn.
static func sprite_from_svg(parent: Node, svg: String, at: Vector2, display_size: Vector2 = Vector2.ZERO, node_name: String = "Art", anchor: String = "bottom", oversample: float = 3.0) -> Sprite2D:
	var tex := svg_texture(svg, oversample)
	if tex == null:
		return null
	return _sprite(parent, tex, at, display_size, node_name, anchor, oversample)

static func sprite_from_svg_file(parent: Node, path: String, at: Vector2, display_size: Vector2 = Vector2.ZERO, node_name: String = "Art", anchor: String = "bottom", oversample: float = 3.0) -> Sprite2D:
	var tex := svg_file_texture(path, oversample)
	if tex == null:
		return null
	return _sprite(parent, tex, at, display_size, node_name, anchor, oversample)

static func _sprite(parent: Node, tex: ImageTexture, at: Vector2, display_size: Vector2, node_name: String, anchor: String, oversample: float) -> Sprite2D:
	var s := Sprite2D.new()
	_tag(s, node_name)
	s.texture = tex
	s.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	var nominal := tex.get_size() / oversample
	var shown := display_size if display_size != Vector2.ZERO else nominal
	s.scale = shown / tex.get_size()
	s.centered = false
	var size := tex.get_size()
	s.offset = Vector2(-size.x / 2.0, -size.y) if anchor == "bottom" else -size / 2.0
	s.position = at
	parent.add_child(s)
	return s

# ---------- plain blocks with an outline and a gradient (instead of a flat coloured rectangle) ----------
static func block_svg(size: Vector2, top: Color, bottom: Color, outline: Color = Color("#2b1d12"), radius: float = 6.0, outline_width: float = 3.0) -> String:
	var w := size.x
	var h := size.y
	var hw := outline_width / 2.0
	return '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#%s"/><stop offset="1" stop-color="#%s"/></linearGradient></defs><rect x="%f" y="%f" width="%f" height="%f" rx="%f" fill="url(#g)" stroke="#%s" stroke-width="%f"/><path d="M%f %f L%f %f" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/></svg>' % [
		int(w), int(h), int(w), int(h), top.to_html(false), bottom.to_html(false), hw, hw, w - outline_width, h - outline_width, radius, outline.to_html(false), outline_width,
		outline_width + radius, outline_width + 2.0, w - outline_width - radius, outline_width + 2.0]

static func block_sprite(parent: Node, size: Vector2, top: Color, bottom: Color, at: Vector2, node_name: String = "Block", anchor: String = "bottom") -> Sprite2D:
	return sprite_from_svg(parent, block_svg(size, top, bottom), at, size, node_name, anchor)

# ---------- procedural ground / sky / glow (Godot's own GradientTexture2D and NoiseTexture2D, nothing to import) ----------
const PALETTES := {
	"grass": ["#355f2f", "#4f9a3f", "#7fc45a"],
	"dirt": ["#5e3d24", "#8a5c36", "#b58555"],
	"stone": ["#4d525d", "#767c88", "#a3a8b2"],
	"sand": ["#b09a62", "#d3bd84", "#ebdcaa"],
	"water": ["#1f5f88", "#3d9bc7", "#7ed3e8"],
	"snow": ["#aab8c8", "#d4dfea", "#f6fbff"],
}

static func _noise_layer(rect: Rect2, colors: Array, frequency: float, tile: int, scale_up: float, alpha: float, seed_value: int, layer_name: String) -> Sprite2D:
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = frequency
	noise.seed = seed_value
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array([0.0, 0.55, 1.0])
	ramp.colors = PackedColorArray([Color(colors[0]), Color(colors[1]), Color(colors[2])])
	var tex := NoiseTexture2D.new()
	tex.noise = noise
	tex.color_ramp = ramp
	tex.seamless = true
	tex.width = tile
	tex.height = tile
	var s := Sprite2D.new()
	_tag(s, layer_name)
	s.texture = tex
	s.centered = false
	s.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
	s.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	s.region_enabled = true
	s.region_rect = Rect2(Vector2.ZERO, rect.size / scale_up)
	s.scale = Vector2(scale_up, scale_up)
	s.position = rect.position
	s.modulate = Color(1, 1, 1, alpha)
	return s

# Ground that fills `rect` (world pixels) with a varied surface. kind: grass, dirt, stone, sand, water, snow. Two noise layers with different tile sizes
# are stacked so the repeat is not obvious. Returns a Node2D named Generated_Ground_<kind> (put it behind everything: z_index -10 is set).
static func ground(parent: Node, rect: Rect2, kind: String = "grass", seed_value: int = 1) -> Node2D:
	var colors: Array = PALETTES.get(kind, PALETTES["grass"])
	var root := Node2D.new()
	_tag(root, "Ground_" + kind)
	root.z_index = -10
	root.add_child(_noise_layer(rect, colors, 0.035, 256, 2.0, 1.0, seed_value, "Layer_Base"))
	root.add_child(_noise_layer(rect, [colors[0], colors[0], colors[1]], 0.012, 384, 4.0, 0.45, seed_value + 17, "Layer_Large"))
	parent.add_child(root)
	return root

# A vertical colour gradient filling `rect`: a sky, a wall, a fade. Returns Generated_Sky.
static func sky(parent: Node, rect: Rect2, top: Color = Color("#7cc4f2"), bottom: Color = Color("#e9f6ff"), node_name: String = "Sky") -> Sprite2D:
	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 1.0])
	g.colors = PackedColorArray([top, bottom])
	var tex := GradientTexture2D.new()
	tex.gradient = g
	tex.fill_from = Vector2(0, 0)
	tex.fill_to = Vector2(0, 1)
	tex.width = 8
	tex.height = 256
	var s := Sprite2D.new()
	_tag(s, node_name)
	s.texture = tex
	s.centered = false
	s.position = rect.position
	s.scale = Vector2(rect.size.x / 8.0, rect.size.y / 256.0)
	s.z_index = -20
	parent.add_child(s)
	return s

# A soft round glow (lamp, magic, sun). Additive, so it brightens what is behind it. Returns Generated_Glow.
static func glow(parent: Node, at: Vector2, radius: float = 60.0, color: Color = Color("#ffd27a"), node_name: String = "Glow") -> Sprite2D:
	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 1.0])
	g.colors = PackedColorArray([Color(color.r, color.g, color.b, 0.6), Color(color.r, color.g, color.b, 0.0)])
	var tex := GradientTexture2D.new()
	tex.gradient = g
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(1.0, 0.5)
	tex.width = 128
	tex.height = 128
	var s := Sprite2D.new()
	_tag(s, node_name)
	s.texture = tex
	var mat := CanvasItemMaterial.new()
	mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	s.material = mat
	s.position = at
	s.scale = Vector2.ONE * (radius * 2.0 / 128.0)
	parent.add_child(s)
	return s

# Names of everything made by this module under `root` (so the reply can tell the user exactly which nodes are temporary).
static func generated_nodes(root: Node) -> PackedStringArray:
	var out := PackedStringArray()
	for n in root.find_children("*", "", true, false):
		if n.has_meta("generated") and n.get_parent() != null and not n.get_parent().has_meta("generated"):
			out.append(str(root.get_path_to(n)))
	if root.has_meta("generated"):
		out.append(str(root.name))
	return out

# A solid body for a picture made by sprite_from_svg (a Sprite2D with its anchor at the bottom): a rectangle covering the lower part of the picture.
# width_ratio / height_ratio are fractions of the displayed size (0.8 x 0.5 suits a crate or a well; use 0.2 x 0.25 for a tree so only the trunk blocks). Returns Generated_<name>_Body.
static func add_collider(sprite: Sprite2D, width_ratio: float = 0.8, height_ratio: float = 0.5) -> StaticBody2D:
	var shown := sprite.texture.get_size() * sprite.scale
	var body := StaticBody2D.new()
	body.name = str(sprite.name) + "_Body"
	body.set_meta("generated", true)
	body.position = sprite.position
	var shape := CollisionShape2D.new()
	var rect := RectangleShape2D.new()
	rect.size = Vector2(shown.x * width_ratio, shown.y * height_ratio)
	shape.shape = rect
	shape.position = Vector2(0, -rect.size.y / 2.0)
	body.add_child(shape)
	sprite.get_parent().add_child(body)
	return body
