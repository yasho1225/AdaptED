"""Usage: python render.py <outDir> [frame,frame...]. Renders the crush backwards, from ball (0) to flat."""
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
    return image, span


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
mix.inputs[0].default_value = 0.22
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
facet_image, facet_span = facets()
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


key = lamp((-1.9, 1.9, 1.5), 0.7, 74, (1, 0.955, 0.89))
lamp((2.3, -0.4, 1.6), 2.2, 7, (0.86, 0.92, 1))
behind = lamp((1.5, 1.1, -1.3), 0.9, 150, (1, 0.78, 0.36))
front = lamp((0, 0.6, 5), 3, 0, (1, 1, 1))
world = bpy.data.worlds.new("room")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.052, 0.058, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.5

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

# The flat sheet fills 82% of the picture's height, which is where the live sheet takes over; the ball fills 70%.
far = H / 0.82 / 2 / math.tan(FIELD_OF_VIEW / 2)
near = 2 * np.linalg.norm(steps[-1], axis=1).max() / 0.70 / 2 / math.tan(FIELD_OF_VIEW / 2)


def turn(axis, angle):
    c, s = math.cos(angle), math.sin(angle)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


ease = lambda t: t * t * (3 - 2 * t)  # noqa: E731
last = len(steps) - 1
lying = np.c_[points - [W / 2, H / 2], np.zeros(len(points))]
for frame in WANT:
    t = frame / last
    tilt = 1 - ease(t)
    shape = steps[last - frame]
    shape = (shape - shape.mean(0) * (1 - t)) @ (turn("y", -0.5 * tilt) @ turn("x", 0.42 * tilt) @ turn("z", 0.35 * tilt)).T
    # The last third also presses the sheet flat and evens out the light.
    press = ease(min(1, max(0, (t - 0.62) / 0.36)))
    shape = shape * (1 - press) + lying * press
    crumple.inputs["Distance"].default_value = facet_span * (1 - 0.72 * press)
    front.energy, key.energy, behind.energy = 235 * press, 74 - 30 * press, 150 * (1 - press)
    mesh.vertices.foreach_set("co", shape.ravel())
    mesh.attributes["crease_edge"].data.foreach_set("value", np.clip((sharp - 0.35) * 0.8, 0, 0.9) * (1 - press))
    mesh.update()
    camera.location = (0, 0, near + (far - near) * t)
    scene.render.filepath = f"{OUT}/frames/{frame:03d}.png"
    bpy.ops.render.render(write_still=True)
