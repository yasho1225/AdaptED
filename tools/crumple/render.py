"""Usage: python render.py <outDir> [frame,frame...]. Renders the crush backwards: a crumpled worksheet being opened."""
import math
import os
import sys

import bpy
import mathutils
import numpy as np
from scipy.interpolate import LinearNDInterpolator

from frames import WANTED

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "out")
WANT = [int(f) for f in sys.argv[2].split(",")] if len(sys.argv) > 2 else WANTED
WIDTH_PX, SAMPLES = 1000, 20
FIELD_OF_VIEW = 0.42

data = np.load(f"{OUT}/crush.npz")
steps, tris, points, hinges, creases = (data[k] for k in ("X", "T", "P", "hi", "hist"))
W, H = float(data["W"]), float(data["H"])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def facets():
    """Crumpled paper is made of flat facets: random heights joined by planes, large ones and small ones."""
    rng = np.random.default_rng(3)
    k = 1400
    rows = int(k * H / W)
    grid = np.stack(np.meshgrid((np.arange(k) + 0.5) / k * W, H - (np.arange(rows) + 0.5) / k), -1)
    height = 0
    for count, amount in ((70, 0.020), (330, 0.0075), (1500, 0.0022)):
        p = np.r_[rng.uniform((-0.1, -0.1), (W + 0.1, H + 0.1), (count, 2)), [[-1, -1], [3, -1], [-1, 3], [3, 3]]]
        height = height + LinearNDInterpolator(p, rng.normal(size=len(p)) * amount)(grid)
    span = float(height.max() - height.min())
    image = bpy.data.images.new("facets", k, rows, float_buffer=True, is_data=True)
    image.pixels.foreach_set(np.repeat(((height - height.min()) / span)[::-1][:, :, None], 4, 2).astype(np.float32).ravel())
    image.update()
    return image, span, (height - height.mean())[::-1]


mesh = bpy.data.meshes.new("sheet")
mesh.from_pydata(steps[0].tolist(), [], tris.tolist())
uv = mesh.uv_layers.new()
corner = np.array([loop.vertex_index for loop in mesh.loops])
uv.data.foreach_set("uv", np.c_[points[corner, 0] / W, points[corner, 1] / H].ravel())
sheet = bpy.data.objects.new("sheet", mesh)
scene.collection.objects.link(sheet)
mesh.polygons.foreach_set("use_smooth", [True] * len(tris))
smooth = sheet.modifiers.new("smooth", "SUBSURF")
smooth.levels = smooth.render_levels = 2
# Edges that were folded hard stay sharp when the mesh is smoothed.
folded = {tuple(sorted((int(h[0]), int(h[1])))): c for h, c in zip(hinges, creases)}
sharp = np.array([folded.get(tuple(sorted(e.vertices)), 0) for e in mesh.edges])
mesh.attributes.new("crease_edge", "FLOAT", "EDGE")

paper = bpy.data.materials.new("paper")
paper.use_nodes = True
nodes, links = paper.node_tree.nodes, paper.node_tree.links
nodes.clear()
output = nodes.new("ShaderNodeOutputMaterial")
surface = nodes.new("ShaderNodeBsdfPrincipled")
surface.inputs["Roughness"].default_value = 0.62
surface.inputs["Specular IOR Level"].default_value = 0.25
through = nodes.new("ShaderNodeBsdfTranslucent")
mix = nodes.new("ShaderNodeMixShader")
mix.inputs[0].default_value = 0.12
# Print on the front, blank paper on the back.
print_ = nodes.new("ShaderNodeTexImage")
print_.image = bpy.data.images.load(f"{OUT}/worksheet.png")
print_.interpolation = "Cubic"
geometry = nodes.new("ShaderNodeNewGeometry")
side = nodes.new("ShaderNodeMix")
side.data_type = "RGBA"
side.inputs[7].default_value = (0.93, 0.92, 0.89, 1)
links.new(geometry.outputs["Backfacing"], side.inputs[0])
links.new(print_.outputs[0], side.inputs[6])
facet_image, facet_span, relief = facets()
facet = nodes.new("ShaderNodeTexImage")
facet.image = facet_image
facet.interpolation = "Cubic"
crumple = nodes.new("ShaderNodeBump")
crumple.inputs["Strength"].default_value = 1
links.new(facet.outputs[0], crumple.inputs["Height"])
grain = nodes.new("ShaderNodeTexNoise")
grain.inputs["Scale"].default_value = 260
grain.inputs["Detail"].default_value = 3
where = nodes.new("ShaderNodeUVMap")
links.new(where.outputs[0], grain.inputs["Vector"])
tooth = nodes.new("ShaderNodeBump")
tooth.inputs["Strength"].default_value = 0.12
tooth.inputs["Distance"].default_value = 0.002
links.new(grain.outputs[0], tooth.inputs["Height"])
links.new(crumple.outputs[0], tooth.inputs["Normal"])
for shader, colour in ((surface, "Base Color"), (through, "Color")):
    links.new(tooth.outputs[0], shader.inputs["Normal"])
    links.new(side.outputs[2], shader.inputs[colour])
links.new(surface.outputs[0], mix.inputs[1])
links.new(through.outputs[0], mix.inputs[2])
links.new(mix.outputs[0], output.inputs[0])
mesh.materials.append(paper)


def lamp(at, size, power, colour):
    light = bpy.data.lights.new("lamp", "AREA")
    light.energy, light.size, light.color = power, size, colour
    holder = bpy.data.objects.new("lamp", light)
    holder.location = at
    holder.rotation_euler = (-mathutils.Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(holder)
    return light


# Daylight from one large window, up and to the left, in a white room.
window = lamp((-2.2, 2.4, 2.6), 2.4, 120, (1, 0.985, 0.96))
lamp((2.6, 0.2, 2.2), 3, 16, (0.96, 0.98, 1))
front = lamp((0, 0.6, 5), 3, 0, (1, 1, 1))
world = bpy.data.worlds.new("room")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.22

lens = bpy.data.cameras.new("camera")
camera = bpy.data.objects.new("camera", lens)
scene.collection.objects.link(camera)
scene.camera = camera
lens.sensor_fit, lens.sensor_height, lens.angle_y = "VERTICAL", 24, FIELD_OF_VIEW

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.03
scene.cycles.max_bounces = 5
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = WIDTH_PX, WIDTH_PX * 5 // 4
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
scene.render.use_persistent_data = True

# The flat sheet fills 82% of the picture's height, which is where the live sheet takes over.
distance = H / 0.82 / 2 / math.tan(FIELD_OF_VIEW / 2)


def turn(axis, angle):
    c, s = math.cos(angle), math.sin(angle)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


ease = lambda t: t * t * (3 - 2 * t)  # noqa: E731
last = len(steps) - 1
lying = np.c_[points - [W / 2, H / 2], np.zeros(len(points))]
# The same facets, as real bumps in a sheet that has been opened but not yet pressed flat.
at = np.clip((points / [W, H] * [relief.shape[1], relief.shape[0]]).astype(int), 0, [relief.shape[1] - 1, relief.shape[0] - 1])
wrinkled = lying + np.c_[np.zeros((len(points), 2)), relief[at[:, 1], at[:, 0]] * 2.2]
for frame in WANT:
    t = frame / last
    tilt = 1 - ease(t)
    shape = steps[last - frame]
    shape = (shape - shape.mean(0) * (1 - t)) @ (turn("y", -0.5 * tilt) @ turn("x", 0.42 * tilt) @ turn("z", 0.35 * tilt)).T
    # Hands pull the sheet open into a wrinkled one, then smooth it.
    pull = ease(min(1, max(0, (t - 0.22) / 0.5)))
    press = ease(min(1, max(0, (t - 0.66) / 0.33)))
    shape = shape * (1 - pull) + (wrinkled * (1 - press) + lying * press) * pull
    crumple.inputs["Distance"].default_value = facet_span * (0.85 - 0.6 * press)
    front.energy, window.energy = 150 * press, 120 - 50 * press
    mesh.vertices.foreach_set("co", shape.ravel())
    mesh.attributes["crease_edge"].data.foreach_set("value", np.clip((sharp - 0.35) * 0.8, 0, 0.9) * (1 - pull))
    mesh.update()
    camera.location = (0, 0, distance)
    scene.render.filepath = f"{OUT}/frames/{frame:03d}.png"
    bpy.ops.render.render(write_still=True)
