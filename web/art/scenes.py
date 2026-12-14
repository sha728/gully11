"""Blender scenes for the site's artwork. Run headless, one asset per call:

    blender -b --factory-startup -P art/scenes.py -- stadium day
    blender -b --factory-startup -P art/scenes.py -- stadium night
    blender -b --factory-startup -P art/scenes.py -- ball
    blender -b --factory-startup -P art/scenes.py -- games
    blender -b --factory-startup -P art/scenes.py -- share

Renders land in art/out/ (gitignored); art/build.mjs turns them into the WebP
files under public/art/ that the site serves. Everything is modelled from
primitives here, so there are no source .blend files to keep.
"""

import math
import os
import sys

import bpy
from mathutils import Euler, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)

# The site's palette (globals.css), as linear-ish sRGB.
PAPER = (0.93, 0.90, 0.84)
INK = (0.035, 0.03, 0.028)
SIGNAL = (0.80, 0.09, 0.055)      # the red of the wordmark
NIGHT = (0.012, 0.018, 0.016)


# ---------------------------------------------------------------- helpers

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    return sc


def mat(name, color=(0.8, 0.8, 0.8), rough=0.6, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
    return m


def node(m, kind, **props):
    n = m.node_tree.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def link(m, a, b):
    m.node_tree.links.new(a, b)


def bsdf(m):
    return m.node_tree.nodes["Principled BSDF"]


def put(obj, m):
    obj.data.materials.clear()
    obj.data.materials.append(m)
    return obj


def cube(name, loc, size, m=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return put(o, m) if m else o


def cyl(name, loc, r, h, m=None, verts=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    return put(o, m) if m else o


def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True


def camera(loc, target, lens=35, ortho=None):
    cam = bpy.data.cameras.new("cam")
    cam.lens = lens
    if ortho:
        cam.type = "ORTHO"
        cam.ortho_scale = ortho
    o = bpy.data.objects.new("cam", cam)
    bpy.context.collection.objects.link(o)
    o.location = loc
    d = Vector(target) - Vector(loc)
    o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = o
    return o


def light(kind, loc, energy, color=(1, 1, 1), target=None, size=None, spot=None, angle=None):
    ld = bpy.data.lights.new(kind, kind)
    ld.energy = energy
    ld.color = color
    if size is not None:
        if kind == "AREA":
            ld.size = size
        else:
            ld.shadow_soft_size = size
    if spot is not None:
        ld.spot_size = spot
        ld.spot_blend = 1.0
    if angle is not None:
        ld.angle = angle
    o = bpy.data.objects.new(kind, ld)
    bpy.context.collection.objects.link(o)
    o.location = loc
    if target is not None:
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def world_color(color, strength=1.0):
    w = bpy.data.worlds.new("world")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*color, 1)
    bg.inputs["Strength"].default_value = strength
    return w


def world_gradient(top, horizon, strength=1.0):
    w = world_color(top, strength)
    nt = w.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*horizon, 1)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = (*top, 1)
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs["Color"], nt.nodes["Background"].inputs["Color"])
    return w


def render(path, w, h, samples=96, alpha=False, fmt="PNG"):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    if os.environ.get("ART_PREVIEW"):   # quick look: small and noisy
        sc.render.resolution_percentage = 30
        sc.cycles.samples = 16
    sc.render.film_transparent = alpha
    s = sc.render.image_settings
    s.file_format = fmt
    s.color_mode = "RGBA" if alpha else "RGB"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, animation=False)
    print("WROTE", path)


# ---------------------------------------------------------------- stadium

def grass_material(night):
    m = mat("grass", rough=0.85)
    tc = node(m, "ShaderNodeTexCoord")
    sep = node(m, "ShaderNodeSeparateXYZ")
    link(m, tc.outputs["Object"], sep.inputs[0])
    # mowing stripes across the ground, 8 m wide
    div = node(m, "ShaderNodeMath", operation="DIVIDE")
    div.inputs[1].default_value = 8.0
    link(m, sep.outputs["Y"], div.inputs[0])
    flo = node(m, "ShaderNodeMath", operation="FLOOR")
    link(m, div.outputs[0], flo.inputs[0])
    mod = node(m, "ShaderNodeMath", operation="FLOORED_MODULO")
    mod.inputs[1].default_value = 2.0
    link(m, flo.outputs[0], mod.inputs[0])
    a, b = ((0.035, 0.11, 0.03), (0.05, 0.15, 0.045)) if not night else ((0.025, 0.1, 0.035), (0.04, 0.14, 0.05))
    mix = node(m, "ShaderNodeMix", data_type="RGBA")
    mix.inputs["A"].default_value = (*a, 1)
    mix.inputs["B"].default_value = (*b, 1)
    link(m, mod.outputs[0], mix.inputs["Factor"])
    # a little wear and variation
    noise = node(m, "ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.08
    mul = node(m, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
    mul.inputs["Factor"].default_value = 0.35
    link(m, mix.outputs["Result"], mul.inputs["A"])
    link(m, noise.outputs["Color"], mul.inputs["B"])
    link(m, mul.outputs["Result"], bsdf(m).inputs["Base Color"])
    return m


def crowd_material(night):
    """Seats and people as coloured specks: voronoi cells with random colours,
    darkened by row lines."""
    m = mat("crowd", rough=0.9)
    tc0 = node(m, "ShaderNodeTexCoord")
    vor = node(m, "ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 1.6
    link(m, tc0.outputs["Object"], vor.inputs["Vector"])
    ramp = node(m, "ShaderNodeValToRGB")
    els = ramp.color_ramp.elements
    palette = [(0.55, 0.06, 0.05), (0.12, 0.2, 0.55), (0.85, 0.75, 0.2), (0.85, 0.85, 0.82),
               (0.15, 0.15, 0.17), (0.4, 0.12, 0.45), (0.9, 0.4, 0.1)]
    els[0].color = (*palette[0], 1)
    els[1].position = 1.0
    els[1].color = (*palette[-1], 1)
    for i, c in enumerate(palette[1:-1], 1):
        e = els.new(i / (len(palette) - 1))
        e.color = (*c, 1)
    ramp.color_ramp.interpolation = "CONSTANT"
    link(m, vor.outputs["Color"], ramp.inputs[0])
    # rows: dark lines every 0.9 m up the stand
    tc = node(m, "ShaderNodeTexCoord")
    sep = node(m, "ShaderNodeSeparateXYZ")
    link(m, tc.outputs["Object"], sep.inputs[0])
    wave = node(m, "ShaderNodeTexWave", wave_type="BANDS", bands_direction="Z")
    wave.inputs["Scale"].default_value = 0.6
    link(m, tc.outputs["Object"], wave.inputs["Vector"])
    shade = node(m, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
    shade.inputs["Factor"].default_value = 0.55
    link(m, ramp.outputs["Color"], shade.inputs["A"])
    link(m, wave.outputs["Color"], shade.inputs["B"])
    dim = node(m, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
    dim.inputs["Factor"].default_value = 1.0
    dim.inputs["B"].default_value = (0.35, 0.35, 0.37, 1) if not night else (0.22, 0.22, 0.24, 1)
    link(m, shade.outputs["Result"], dim.inputs["A"])
    link(m, dim.outputs["Result"], bsdf(m).inputs["Base Color"])
    return m


def bowl(name, r0, r1, z0, z1, steps, m, gap=None):
    """A stand: a stepped ring from (r0, z0) to (r1, z1), optionally with a gap
    (start, end angle in degrees) for the sight screen end."""
    import bmesh
    bm = bmesh.new()
    prof = []
    for i in range(steps + 1):
        t = i / steps
        r = r0 + (r1 - r0) * t
        z = z0 + (z1 - z0) * t
        if i:
            prof.append((r, prof[-1][1]))
        prof.append((r, z))
    prof.append((r1 + 2, z1))
    prof.append((r1 + 2, 0))
    a0, a1 = (0, 360) if gap is None else (gap[1], gap[0] + 360)
    seg = 160
    rings = []
    for s in range(seg + 1):
        a = math.radians(a0 + (a1 - a0) * s / seg)
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof])
    for s in range(seg):
        for j in range(len(prof) - 1):
            bm.faces.new((rings[s][j], rings[s + 1][j], rings[s + 1][j + 1], rings[s][j + 1]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return put(o, m)


def ring(name, r_in, r_out, z, m, rot_x=0.0):
    bpy.ops.mesh.primitive_circle_add(vertices=180, radius=r_out, fill_type="NOTHING", location=(0, 0, z))
    o = bpy.context.object
    o.name = name
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.extrude_region_shrink_fatten(TRANSFORM_OT_shrink_fatten={"value": r_out - r_in})
    bpy.ops.object.mode_set(mode="OBJECT")
    return put(o, m)


def halo(loc, radius, color, strength):
    """A camera-facing glow disc: stands in for bloom, which Cycles lacks."""
    m = bpy.data.materials.new("halo")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / radius, 1 / radius, 1 / radius)
    pw = nt.nodes.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = 3.2
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1)
    em.inputs["Strength"].default_value = strength
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Fac"], pw.inputs[0])
    nt.links.new(pw.outputs[0], mix.inputs["Fac"])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    bpy.ops.mesh.primitive_plane_add(size=radius * 2, location=loc)
    o = bpy.context.object
    put(o, m)
    o.visible_shadow = False
    cam = bpy.context.scene.camera
    c = o.constraints.new("TRACK_TO")
    c.target = cam
    c.track_axis = "TRACK_Z"
    c.up_axis = "UP_Y"
    return o


def stadium(variant):
    night = variant == "night"
    sc = reset()
    cam = camera((0, -112, 30), (0, 40, 18), lens=24)

    # ground, pitch, rope, boards
    bpy.ops.mesh.primitive_circle_add(vertices=180, radius=80, fill_type="NGON")
    put(bpy.context.object, grass_material(night))
    cube("pitch", (0, 0, 0.02), (3.05, 22, 0.04), mat("pitch", (0.55, 0.45, 0.3) if not night else (0.42, 0.34, 0.22), 0.9))
    white = mat("lines", (0.9, 0.9, 0.88), 0.6)
    for y in (-8.84, 8.84):
        cube("crease", (0, y, 0.05), (3.6, 0.08, 0.01), white)
    for y in (-10.06, 10.06):
        for x in (-0.11, 0, 0.11):
            cyl("stump", (x, y, 0.36), 0.019, 0.71, mat("stumpwood", (0.85, 0.8, 0.65), 0.5), verts=8)
    bpy.ops.mesh.primitive_torus_add(major_radius=66, minor_radius=0.12, major_segments=180, location=(0, 0, 0.1))
    put(bpy.context.object, white)
    boards = mat("boards", INK, 0.4, emit=SIGNAL, strength=0.8 if not night else 3.0)
    bowl("boards", 79.5, 80, 0, 1.2, 1, boards)

    # stands: lower and upper tiers, a sight-screen gap at the far end
    crowd = crowd_material(night)
    concrete = mat("concrete", (0.42, 0.42, 0.43) if not night else (0.12, 0.12, 0.13), 0.9)
    bowl("lower", 82, 104, 1.5, 16, 14, crowd, gap=(80, 100))
    bowl("upper", 108, 128, 20, 36, 12, crowd)
    bowl("fascia", 104, 108, 16, 20, 1, concrete)
    cube("sightscreen", (0, 90, 5), (24, 1, 10), mat("screen", (0.95, 0.95, 0.95) if not night else INK, 0.5))
    roof = mat("roof", (0.75, 0.76, 0.78) if not night else (0.06, 0.06, 0.07), 0.5, 0.3)
    bowl("roof", 112, 134, 44, 41, 1, roof)

    # floodlight towers in the four corners, heads tilted toward the middle
    steel = mat("steel", (0.55, 0.56, 0.58) if not night else (0.08, 0.08, 0.09), 0.4, 0.8)
    lamp = mat("lamp", (1, 1, 1), 0.3, emit=(1, 0.96, 0.85), strength=0.6 if not night else 60)
    for i, ang in enumerate((40, 140, 220, 320)):
        a = math.radians(ang)
        x, y = 132 * math.cos(a), 132 * math.sin(a)
        h = 78
        top = Vector((x, y, h + 4))
        inward = (Vector((0, 0, 0)) - top).normalized()
        if night:   # lights sit just in front of the head, or the head blocks them
            light("SPOT", top + inward * 4, 1.1e6, (1, 0.96, 0.88), target=(0, 0, 0), size=6, spot=math.radians(110))
        if y < 0:   # the two behind the camera only light the ground
            continue
        rot = Euler((math.radians(70), 0, a + math.pi / 2))
        cyl(f"pole{i}", (x, y, h / 2), 1.1, h, steel, verts=12)
        head = cube(f"head{i}", top, (14, 1.2, 9), steel)
        head.rotation_euler = rot
        # the lit face, on the side that looks at the ground
        face = cube(f"face{i}", top + rot.to_matrix() @ Vector((0, -0.7, 0)), (13, 0.2, 8), lamp)
        face.rotation_euler = rot
        if night:
            halo(top + inward * 2, 28, (1, 0.93, 0.78), 1.8)

    if night:
        world_gradient((0.0005, 0.0008, 0.0015), (0.006, 0.008, 0.014), 1.0)
    else:
        w = world_color((0.6, 0.75, 0.95), 1.0)
        nt = w.node_tree
        sky = nt.nodes.new("ShaderNodeTexSky")
        for t in ("MULTIPLE_SCATTERING", "NISHITA", "HOSEK_WILKIE"):
            try:
                sky.sky_type = t
                break
            except TypeError:
                continue
        try:
            sky.sun_elevation = math.radians(38)
            sky.sun_rotation = math.radians(200)
        except AttributeError:
            pass
        nt.links.new(sky.outputs[0], nt.nodes["Background"].inputs["Color"])
        nt.nodes["Background"].inputs["Strength"].default_value = 0.12
        light("SUN", (0, 0, 50), 2.4, (1, 0.97, 0.9), target=(30, -20, 0), angle=math.radians(1.5))
        sc.view_settings.exposure = -0.6

    render(os.path.join(OUT, f"stadium-{variant}.png"), 1920, 1200, samples=48)


# ---------------------------------------------------------------- ball

def make_ball(name="ball", loc=(0, 0, 0), r=1.0, color=(0.30, 0.016, 0.012)):
    """A red leather ball with a raised seam and six rows of stitches, under one
    empty so callers can turn it as a whole."""
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    root.location = loc

    leather = mat(f"{name}-leather", color, 0.42)
    b = bsdf(leather)
    for k, v in (("Coat Weight", 0.15), ("Coat Roughness", 0.3)):
        if k in b.inputs:
            b.inputs[k].default_value = v
    noise = node(leather, "ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 40
    bump = node(leather, "ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.06
    link(leather, noise.outputs["Fac"], bump.inputs["Height"])
    link(leather, bump.outputs["Normal"], b.inputs["Normal"])

    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=r)
    sphere = put(bpy.context.object, leather)
    smooth(sphere)
    sphere.parent = root

    seam = mat(f"{name}-seam", tuple(c * 0.75 for c in color), 0.45)
    bpy.ops.mesh.primitive_torus_add(major_radius=r * 0.995, minor_radius=r * 0.03, major_segments=160, minor_segments=12)
    ridge = put(bpy.context.object, seam)
    smooth(ridge)
    ridge.parent = root

    thread = mat(f"{name}-thread", (0.86, 0.8, 0.66), 0.55)
    stitches = []
    n = 90
    for row, lat in enumerate((-0.085, -0.05, 0.05, 0.085)):
        for i in range(n):
            a = 2 * math.pi * (i + (0.5 if row % 2 else 0)) / n
            rr = r * math.cos(lat) * 1.004
            p = (rr * math.cos(a), rr * math.sin(a), r * math.sin(lat))
            bpy.ops.mesh.primitive_cube_add(size=1, location=p,
                                            rotation=(0, 0, a + (0.5 if lat > 0 else -0.5)))
            s = bpy.context.object
            s.scale = (r * 0.012, r * 0.045, r * 0.012)
            stitches.append(s)
    bpy.ops.object.select_all(action="DESELECT")
    for s in stitches:
        s.select_set(True)
    bpy.context.view_layer.objects.active = stitches[0]
    bpy.ops.object.join()
    st = put(bpy.context.object, thread)
    st.parent = root
    return root


def studio(key=900, rim_color=(1.0, 0.75, 0.55)):
    light("AREA", (-3.5, -4, 4.5), key, (1, 0.97, 0.92), target=(0, 0, 0), size=4)
    light("AREA", (4, 2.5, 1.5), key * 0.8, rim_color, target=(0, 0, 0), size=2)
    light("AREA", (1, -5, -3), key * 0.12, (0.8, 0.85, 1), target=(0, 0, 0), size=3)
    world_color((0.06, 0.06, 0.07), 1.0)


BALL_FRAMES = 36


def ball():
    """36 frames of one full turn, for a sprite sheet. The ball tumbles about a
    tilted axis so the seam rolls over the top rather than sitting still."""
    reset()
    camera((0, -10, 0), (0, 0, 0), ortho=2.3)
    studio()
    b = make_ball()
    base = Euler((0, math.radians(-32), 0)).to_quaternion()   # seam across the face
    axis = Vector((1, 0, 0.3)).normalized()                     # tumbles over the top
    b.rotation_mode = "QUATERNION"
    for f in range(BALL_FRAMES):
        b.rotation_quaternion = Quaternion(axis, 2 * math.pi * f / BALL_FRAMES) @ base
        render(os.path.join(OUT, "ball", f"{f:02d}.png"), 320, 320, samples=64, alpha=True)


# ---------------------------------------------------------------- game pieces

def lathe(name, profile, m, segments=96):
    """Spin an (r, z) profile around Z."""
    import bmesh
    bm = bmesh.new()
    rings = []
    for s in range(segments):
        a = 2 * math.pi * s / segments
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in profile])
    for s in range(segments):
        t = (s + 1) % segments
        for j in range(len(profile) - 1):
            bm.faces.new((rings[s][j], rings[t][j], rings[t][j + 1], rings[s][j + 1]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    smooth(o)
    return put(o, m)


def bevel(o, w=0.03, seg=3):
    mod = o.modifiers.new("bevel", "BEVEL")
    mod.width = w
    mod.segments = seg
    return o


WOOD = (0.78, 0.62, 0.40)
GOLD = (0.95, 0.70, 0.32)


def piece_stumps():
    wood = mat("wood", WOOD, 0.45)
    for x in (-0.42, 0, 0.42):
        s = cyl("stump", (x, 0, 0), 0.1, 2.6, wood, verts=32)
        smooth(s)
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.1, depth=0.3, location=(x, 0, -1.45), rotation=(math.pi, 0, 0))
        put(bpy.context.object, wood)
    for x0 in (-0.21, 0.21):   # bails, one lifting off as if just hit
        b = bevel(cube("bail", (x0, 0, 1.36), (0.4, 0.1, 0.1), wood), 0.03)
        if x0 > 0:
            b.location = (0.36, -0.05, 1.62)
            b.rotation_euler = (0.3, 0.2, -0.6)
    make_ball("ball", (-0.75, -0.9, -1.05), 0.42).rotation_euler = (0.3, -0.6, 0.4)


def piece_gavel():
    wood = mat("darkwood", (0.24, 0.12, 0.06), 0.35)
    band = mat("band", SIGNAL, 0.3, metal=0.2)
    brass = mat("brass", GOLD, 0.3, metal=1.0)
    g = bpy.data.objects.new("gavel", None)
    bpy.context.collection.objects.link(g)
    head = lathe("head", [(0.0, -0.75), (0.36, -0.75), (0.4, -0.68), (0.4, -0.45), (0.33, -0.4),
                          (0.33, 0.4), (0.4, 0.45), (0.4, 0.68), (0.36, 0.75), (0.0, 0.75)], wood)
    head.parent = g
    for z in (-0.56, 0.56):
        r = cyl("band", (0, 0, z), 0.405, 0.08, band, verts=64)
        r.parent = g
    handle = lathe("handle", [(0.0, 0.3), (0.1, 0.3), (0.085, 1.3), (0.11, 2.0), (0.12, 2.25), (0.0, 2.3)], wood)
    handle.rotation_euler = (math.pi / 2, 0, 0)
    handle.parent = g
    g.rotation_euler = (math.radians(-25), math.radians(70), math.radians(35))
    g.location = (0.2, 0, 0.55)
    block = lathe("block", [(0.0, -1.55), (1.05, -1.55), (1.1, -1.5), (1.1, -1.25), (1.05, -1.2), (0.0, -1.2)], wood)
    ring_ = cyl("inlay", (0, 0, -1.2), 0.7, 0.02, brass, verts=64)


def piece_trophy():
    gold = mat("gold", GOLD, 0.22, metal=1.0)
    base = mat("plinth", INK, 0.35)
    lathe("cup", [(0.0, 0.0), (0.12, 0.0), (0.1, 0.25), (0.14, 0.45), (0.45, 0.62), (0.7, 0.95),
                  (0.82, 1.35), (0.86, 1.7), (0.9, 1.75), (0.82, 1.75), (0.78, 1.4), (0.66, 1.0),
                  (0.4, 0.72), (0.0, 0.66)], gold).location = (0, 0, -0.2)
    lathe("stem", [(0.0, -0.75), (0.55, -0.75), (0.5, -0.62), (0.2, -0.5), (0.12, -0.2), (0.0, -0.2)], gold)
    plinth = bevel(cube("plinth", (0, 0, -1.15), (1.5, 1.5, 0.8), base), 0.05)
    cube("plate", (0, -0.76, -1.15), (0.8, 0.02, 0.3), mat("plate", GOLD, 0.3, metal=1.0))
    for sx in (-1, 1):   # handles
        bpy.ops.mesh.primitive_torus_add(major_radius=0.32, minor_radius=0.05, location=(sx * 0.9, 0, 1.0),
                                         rotation=(math.pi / 2, 0, 0))
        h = put(bpy.context.object, gold)
        smooth(h)


def piece_calendar():
    paper = mat("paper", PAPER, 0.7)
    red = mat("redtop", SIGNAL, 0.45)
    ink = mat("ink", INK, 0.5)
    bevel(cube("pad", (0, 0, -0.15), (2.0, 0.35, 2.1), paper), 0.06)
    bevel(cube("header", (0, -0.02, 0.92), (2.04, 0.42, 0.6), red), 0.06)
    for x in (-0.55, 0.55):    # rings
        bpy.ops.mesh.primitive_torus_add(major_radius=0.14, minor_radius=0.035, location=(x, 0, 1.25),
                                         rotation=(0, math.pi / 2, 0))
        put(bpy.context.object, mat("steelring", (0.7, 0.7, 0.72), 0.3, metal=1.0))
    # "XI" on the page, from the site's display font when Blender can read it
    font = None
    fp = os.path.join(HERE, "..", "node_modules", "@fontsource-variable", "big-shoulders", "files",
                      "big-shoulders-latin-wght-normal.woff2")
    try:
        font = bpy.data.fonts.load(os.path.abspath(fp))
    except Exception as e:
        print("FONT", e)
    bpy.ops.object.text_add(location=(0, -0.19, -0.3), rotation=(math.pi / 2, 0, 0))
    t = bpy.context.object
    t.data.body = "XI"
    if font:
        t.data.font = font
    t.data.align_x = "CENTER"
    t.data.align_y = "CENTER"
    t.data.size = 1.35
    t.data.extrude = 0.02
    t.data.materials.append(ink)
    make_ball("ball", (0.85, -0.6, -1.0), 0.38).rotation_euler = (0.2, 0.5, 0.2)


PIECES = {"xi": piece_stumps, "auction": piece_gavel, "season": piece_trophy, "daily": piece_calendar}


def games(only=None):
    for key, build in PIECES.items():
        if only and key != only:
            continue
        reset()
        camera((5.5, -8.5, 3.2), (0, 0, 0), ortho=3.9)
        studio(1100)
        build()
        render(os.path.join(OUT, "games", f"{key}.png"), 480, 480, samples=96, alpha=True)


# ---------------------------------------------------------------- share image

def share():
    """The picture behind link previews (1200x630): stumps and a ball on a
    floodlit pitch, left side kept dark for the wordmark (added in build.py)."""
    sc = reset()
    cam = camera((0.0, -9.0, 2.2), (2.2, 0.8, -0.1), lens=40)
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 9.0
    cam.data.dof.aperture_fstop = 2.8
    pitch = mat("pitch", (0.30, 0.24, 0.16), 0.85)
    noise = node(pitch, "ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6
    bump = node(pitch, "ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.2
    link(pitch, noise.outputs["Fac"], bump.inputs["Height"])
    link(pitch, bump.outputs["Normal"], bsdf(pitch).inputs["Normal"])
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -1.3))
    put(bpy.context.object, pitch)
    cube("crease", (1.5, -0.6, -1.295), (6, 0.08, 0.01), mat("chalk", (0.9, 0.9, 0.88), 0.7))
    stumps = bpy.data.objects.new("stumps", None)
    bpy.context.collection.objects.link(stumps)
    piece_stumps()
    for o in list(bpy.data.objects):
        if o.parent is None and o.name not in ("stumps", "cam") and o.type in ("MESH", "EMPTY") \
                and o.name.startswith(("stump", "Cone", "bail", "ball")):
            o.parent = stumps
    stumps.location = (2.6, 1.2, 0.05)
    stumps.rotation_euler = (0, 0, math.radians(-12))
    world_color(NIGHT, 1.0)
    # floodlight from high behind, a warm key, and a red rim off the wordmark side
    light("SPOT", (-6, 12, 14), 26000, (1, 0.96, 0.88), target=(2.6, 1, -1), size=1.5, spot=math.radians(24))
    light("AREA", (-2, -5, 4), 380, (1, 0.95, 0.88), target=(2.5, 0, 0), size=3)
    light("AREA", (6, 6, 3), 700, SIGNAL, target=(2.6, 1.2, 0.3), size=1.5)
    sc.view_settings.exposure = 0.2
    render(os.path.join(OUT, "share.png"), 1200, 630, samples=128)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    what = args[0] if args else "stadium"
    if what == "stadium":
        stadium(args[1] if len(args) > 1 else "day")
    elif what == "ball":
        ball()
    elif what == "share":
        share()
    elif what == "games":
        games(args[1] if len(args) > 1 else None)
