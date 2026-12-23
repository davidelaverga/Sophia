# The Studio's room, modelled and lit in Blender 5.2 (docs/plans/studio-room.md): a round table, the seats around it, and a
# wall in flutes that takes the light of three tall windows nobody sees. Each light is a picture by itself: the day, the
# evening's lamps, and Sophia's, which the app adds up (features/map/scene/hall-shader.ts). The eye, the table and the
# seats are the numbers of features/map/set/place.ts: change them there too.
#   blender -b --factory-startup -P tools/room-set/room.py -- bake <dir>/wide 220 wide
#   blender -b --factory-startup -P tools/room-set/room.py -- bake <dir>/tall 220 tall
#   python tools/room-set/encode.py <dir> apps/studio/src/features/map/set
# "still" instead of "bake" is half the size, to look at. It takes a minute on a large card, and 4 GB of memory.
import bpy, bmesh, math, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
MODE, OUT = argv[0], argv[1]
SAMPLES = int(argv[2]) if len(argv) > 2 else 96
VIEW = argv[3] if len(argv) > 3 else 'wide'
ONLY = argv[4].split(',') if len(argv) > 4 else None  # only these lights, the rest being as they were
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
bpy.context.preferences.edit.use_global_undo = False
S.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.get_devices()
for d in prefs.devices: d.use = d.type == 'OPTIX'
S.cycles.device = 'GPU'
S.cycles.samples = SAMPLES
S.cycles.use_denoising = True
S.cycles.denoiser = 'OPENIMAGEDENOISE'
S.cycles.max_bounces = 10
S.cycles.diffuse_bounces = 6
S.view_settings.view_transform = 'AgX'
S.view_settings.look = 'AgX - Base Contrast'

TAU = math.tau
TABLE = dict(r=1.78, z=0.74, thick=0.085)
ORB = Vector((0, 0, 1.27)); ORB_R = 0.215
WALL = dict(r=5.7, flutes=176, deep=0.05, top=4.3)

# ── What things are made of ──────────────────────────────────────────────────────────────────────────────────────────
def mat(name, colour, rough=0.6, build=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n = m.node_tree.nodes; b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.3
    if build: build(m.node_tree, b)
    return m

def plaster(t, b):
    n, l = t.nodes, t.links
    noise = n.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 5; noise.inputs['Detail'].default_value = 9
    co = n.new('ShaderNodeTexCoord'); l.new(co.outputs['Object'], noise.inputs['Vector'])
    ramp = n.new('ShaderNodeMix'); ramp.data_type = 'RGBA'
    ramp.inputs['A'].default_value = (0.80, 0.785, 0.765, 1); ramp.inputs['B'].default_value = (0.86, 0.85, 0.835, 1)
    l.new(noise.outputs['Fac'], ramp.inputs['Factor']); l.new(ramp.outputs['Result'], b.inputs['Base Color'])

def veneer(t, b):
    # Sunburst: the grain runs from the middle out, leaf by leaf, each a little lighter or darker than the next.
    n, l = t.nodes, t.links
    co = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Object'], sep.inputs[0])
    ang = n.new('ShaderNodeMath'); ang.operation = 'ARCTAN2'; l.new(sep.outputs['Y'], ang.inputs[0]); l.new(sep.outputs['X'], ang.inputs[1])
    leaf = n.new('ShaderNodeMath'); leaf.operation = 'MULTIPLY'; leaf.inputs[1].default_value = 28 / TAU; l.new(ang.outputs[0], leaf.inputs[0])
    cell = n.new('ShaderNodeMath'); cell.operation = 'FLOOR'; l.new(leaf.outputs[0], cell.inputs[0])
    white = n.new('ShaderNodeTexWhiteNoise'); white.noise_dimensions = '1D'; l.new(cell.outputs[0], white.inputs['W'])
    length = n.new('ShaderNodeVectorMath'); length.operation = 'LENGTH'; l.new(co.outputs['Object'], length.inputs[0])
    com = n.new('ShaderNodeCombineXYZ')
    a2 = n.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; a2.inputs[1].default_value = 42; l.new(ang.outputs[0], a2.inputs[0])
    r2 = n.new('ShaderNodeMath'); r2.operation = 'MULTIPLY'; r2.inputs[1].default_value = 1.6; l.new(length.outputs['Value'], r2.inputs[0])
    l.new(a2.outputs[0], com.inputs[0]); l.new(r2.outputs[0], com.inputs[1]); l.new(cell.outputs[0], com.inputs[2])
    grain = n.new('ShaderNodeTexNoise'); grain.inputs['Scale'].default_value = 2.2; grain.inputs['Detail'].default_value = 8; grain.inputs['Roughness'].default_value = 0.62
    l.new(com.outputs[0], grain.inputs['Vector'])
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = (0.43, 0.315, 0.215, 1); mix.inputs['B'].default_value = (0.64, 0.515, 0.395, 1)
    add = n.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = 0.34
    l.new(white.outputs['Value'], add.inputs[0]); l.new(grain.outputs['Fac'], add.inputs[2])
    l.new(add.outputs[0], mix.inputs['Factor']); l.new(mix.outputs['Result'], b.inputs['Base Color'])

PLASTER = mat('plaster', (0.83, 0.82, 0.80), 0.9, plaster)
WOOD = mat('ash', (0.66, 0.58, 0.49), 0.34, veneer)
def boucle(t, b):
    n, l = t.nodes, t.links
    co = n.new('ShaderNodeTexCoord'); v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 95
    l.new(co.outputs['Object'], v.inputs['Vector'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.55; bump.inputs['Distance'].default_value = 0.006; bump.invert = True
    l.new(v.outputs['Distance'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
CLOTH = mat('cloth', (0.74, 0.70, 0.65), 0.95, boucle)
METAL = mat('leg', (0.30, 0.27, 0.25), 0.35)
FLOOR = mat('floor', (0.70, 0.675, 0.65), 0.38, plaster)
GLASS = mat('inlay', (0.90, 0.89, 0.91), 0.22)

# ── Shapes ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def thing(name, verts, faces, material, smooth=True, bevel=0):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new(name, me); S.collection.objects.link(ob); me.materials.append(material)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return ob

def lathe(name, profile, material, steps=192, radius=None):
    """Turned round z: `profile` is (r, z) from one end to the other; `radius` may move r by the angle."""
    verts, faces, n = [], [], len(profile)
    for i in range(steps):
        a = TAU * i / steps
        for r, z in profile:
            rr = radius(r, z, a) if radius else r
            verts.append((rr * math.cos(a), rr * math.sin(a), z))
    for i in range(steps):
        j = (i + 1) % steps
        for k in range(n - 1): faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    return thing(name, verts, faces, material)

def bullnose(r, z, t, steps=14):
    return [(r - t / 2 + math.cos(a) * t / 2, z - t / 2 + math.sin(a) * t / 2)
            for a in [math.pi / 2 - math.pi * i / steps for i in range(steps + 1)]]

# The table: one thick round of ash on a fluted drum, nothing on it: what she says is written there.
r, z, t = TABLE['r'], TABLE['z'], TABLE['thick']
rim = bullnose(r, z, t)
top = lathe('table-top', [(0.0005, z), (0.30, z), (0.60, z), (0.95, z), (1.3, z), (r - t * 0.9, z)] + rim + [(1.2, z - t), (0.7, z - t)], WOOD, 256)
flute = lambda k, d: (lambda rr, zz, a: rr - d * (0.5 + 0.5 * math.cos(a * k)) ** 0.7)
base = lathe('table-base', [(0.72, z - t), (0.66, z - t - 0.10), (0.64, 0.34), (0.70, 0.06), (0.74, 0.0)], WOOD, 384, flute(48, 0.022))

# Eight seats, none on this side: that one is the person's.
SEATS = [28, 55, 82, 109] if VIEW == 'tall' else [26, 45.5, 65, 85]
EMPTY = [] if VIEW == 'tall' else [111]  # nearer than anyone sits, for the room to go on past the edge of the picture
def seat_at(deg): a = math.radians(deg); return Vector((math.sin(a), math.cos(a), 0))
def chair(i, deg):
    # A tub: a thick back that goes round, lower toward its arms, and a round cushion.
    d = seat_at(deg); at = d * (r + 0.40); face = math.atan2(-d.y, -d.x)
    verts, faces = [], []; steps, ring = 56, 16; half = math.radians(118)
    for s in range(steps + 1):
        u = s / steps * 2 - 1; a = face + math.pi + u * half
        tall = 0.80 - 0.15 * abs(u) ** 2.6; thick = 0.105 * (1 - 0.25 * abs(u) ** 6)
        fade = min(1, (1 - abs(u)) * 14); rr = 0.315
        for k in range(ring):
            b = TAU * k / ring; c, q = math.cos(b), math.sin(b)
            sq = (abs(c) ** 4 + abs(q) ** 4) ** -0.25
            off = c * sq * thick / 2 * (0.25 + 0.75 * fade ** 0.5); h = (tall + 0.30) / 2 + q * sq * (tall - 0.30) / 2 * (0.55 + 0.45 * fade ** 0.5)
            verts.append((at.x + math.cos(a) * (rr + off), at.y + math.sin(a) * (rr + off), h))
    for s in range(steps):
        for k in range(ring):
            q = (k + 1) % ring; faces.append((s * ring + k, (s + 1) * ring + k, (s + 1) * ring + q, s * ring + q))
    faces.append(tuple(range(ring))); faces.append(tuple(reversed(range(steps * ring, (steps + 1) * ring))))
    back = thing(f'chair-{i}', verts, faces, CLOTH)
    pad = [(0.0005, 0.47), (0.2, 0.468)] + [(0.24 + 0.05 * math.cos(x), 0.42 + 0.048 * math.sin(x)) for x in [math.pi / 2 - math.pi * k / 8 for k in range(9)]] + [(0.05, 0.372)]
    seat = lathe(f'pad-{i}', pad, CLOTH, 40); seat.location = (at.x, at.y, 0)
    leg = lathe(f'leg-{i}', [(0.05, 0.37), (0.035, 0.05), (0.2, 0.012), (0.2, 0.0)], METAL, 32); leg.location = (at.x, at.y, 0)
    return [back, seat, leg]
chairs = [c for i, deg in enumerate([s * k for s in SEATS + EMPTY for k in (-1, 1)]) for c in chair(i, deg)]

# The wall goes all round, in wide shallow flutes, and turns into the ceiling; three tall windows are cut on the left,
# behind the person: only their light is seen.
R, F, D, TOP = WALL['r'], WALL['flutes'], WALL['deep'], WALL['top']
prof = [(R, zz) for zz in [0, 0.02] + [TOP * i / 10 for i in range(1, 11)]]
cove = [(R - 1.9 * (1 - math.cos(a)), TOP + 1.3 * math.sin(a)) for a in [math.pi / 2 * i / 12 for i in range(1, 13)]]
ceiling = [(R - 2.4, TOP + 1.3), (1.2, TOP + 1.3), (0.001, TOP + 1.3)]
def fluted(rr, zz, a):
    if zz > TOP: d = D * max(0, 1 - (zz - TOP) / 0.5)
    else: d = D
    return rr + d * abs(math.sin(a * F / 2)) ** 0.9 if d > 0 else rr
wall = lathe('wall', prof + cove + ceiling, PLASTER, F * 12, fluted)
WIN = [221, 232.5, 244]
bm = bmesh.new(); bm.from_mesh(wall.data)
kill = []
for f in bm.faces:
    c = f.calc_center_median(); a = math.degrees(math.atan2(c.y, c.x)) % 360
    if 0.35 < c.z < 4.2 and any(abs(a - w) < 4.7 for w in WIN): kill.append(f)
bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(wall.data); bm.free()
# Two bars across each: what falls through is in panes, as in the rest of the app.
for i, a in enumerate(WIN):
    for zz in (1.45, 2.75):
        q0, q1 = math.radians(a - 5), math.radians(a + 5); v = []
        for q in (q0, q1):
            for rr, dz in ((R - 0.02, -0.035), (R + 0.06, -0.035), (R + 0.06, 0.035), (R - 0.02, 0.035)): v.append((rr * math.cos(q), rr * math.sin(q), zz + dz))
        thing(f'bar{i}{zz}', v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], PLASTER, False)
floor = lathe('floor', [(0.001, 0), (1, 0), (2.4, 0), (4, 0), (R + 0.1, 0)], FLOOR, 128)

# ── Light, each its own ──────────────────────────────────────────────────────────────────────────────────────────────
def lamp(kind, name, energy, colour, **k):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = colour
    for q, v in k.items(): setattr(l, q, v)
    ob = bpy.data.objects.new(name, l); S.collection.objects.link(ob); return ob
def aim(ob, at, to): ob.location = at; ob.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()

world = bpy.data.worlds.new('sky'); S.world = world; world.use_nodes = True
BG = world.node_tree.nodes['Background']

day = []
sun = lamp('SUN', 'sun', 7.4, (1.0, 0.86, 0.69), angle=math.radians(0.9)); q = math.radians(232.5); aim(sun, (9 * math.cos(q), 9 * math.sin(q), 1.75), (0, 0, 0)); day.append(sun)
for n, a in enumerate(WIN):
    q = math.radians(a); at = (math.cos(q) * (R + 0.35), math.sin(q) * (R + 0.35), 2.0)
    sky = lamp('AREA', f'sky{n}', 175, (0.88, 0.93, 1.0), shape='RECTANGLE', size=0.85, size_y=2.9); aim(sky, at, (0, 0, 1.5)); day.append(sky)
soft = lamp('AREA', 'soft', 250, (1.0, 0.97, 0.94), shape='DISK', size=3.6); aim(soft, (0, -0.4, TOP + 1.2), (0, 0, 0)); day.append(soft)

lamps = []
for i in range(24):
    a = TAU * i / 24; p = lamp('AREA', f'cove{i}', 6.0, (1.0, 0.70, 0.45), shape='RECTANGLE', size=1.3, size_y=0.1)
    aim(p, (math.cos(a) * (R - 0.42), math.sin(a) * (R - 0.42), 0.12), (math.cos(a) * (R - 0.05), math.sin(a) * (R - 0.05), 2.6)); lamps.append(p)
over = lamp('SPOT', 'over', 120, (1.0, 0.78, 0.55), spot_size=math.radians(62), spot_blend=1.0, shadow_soft_size=0.5); aim(over, (0, 0, TOP + 1.0), (0, 0, 0)); lamps.append(over)

her = [lamp('POINT', 'her', 64, (0.60, 0.51, 1.0), shadow_soft_size=ORB_R)]; her[0].location = ORB
PASSES = {'day': day, 'night': lamps, 'her': her}
def only(*names):
    for n, ls in PASSES.items():
        for l in ls: l.hide_render = n not in names
    BG.inputs[0].default_value = (0.80, 0.87, 1.0, 1); BG.inputs[1].default_value = 0.9 if 'day' in names else 0.0

# ── The person's eye ─────────────────────────────────────────────────────────────────────────────────────────────────
cam = bpy.data.objects.new('eye', bpy.data.cameras.new('eye')); S.collection.objects.link(cam); S.camera = cam
cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(36)
EYES = {'wide': dict(at=(0, -4.55, 1.80), pitch=9.6, fov=48.8, size=(2880, 1440)),
        'tall': dict(at=(0, -5.15, 3.75), pitch=33.2, fov=82, size=(1200, 1920))}
E = EYES[VIEW]
cam.location = E['at']; cam.rotation_euler = (math.radians(90 - E['pitch']), 0, 0)


# ── What the app is given: each light by itself, as it is, and what of each seat is seen behind the table ─────────────
import numpy as np
W, H = [n // 2 if MODE == 'still' else n for n in E['size']]
cam.data.angle_y = math.radians(E['fov'])
S.render.resolution_x, S.render.resolution_y = W, H
S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_depth = '16'
S.view_settings.view_transform = 'Raw'; S.view_settings.look = 'None'
S.cycles.denoiser = 'OPTIX'

def shot(name):
    S.render.filepath = os.path.join(OUT, 'pass.exr'); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(S.render.filepath); im.colorspace_settings.name = 'Non-Color'
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a)
    np.save(os.path.join(OUT, name + '.npy'), a.reshape(im.size[1], im.size[0], 4)[::-1, :, :3].astype(np.float16)); bpy.data.images.remove(im)

for name in ONLY or ('day', 'night', 'her'):
    only(name); shot(name)
if ONLY: sys.exit(0)

def flat(name, v):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    e, o = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    if v is None:
        g = t.nodes.new('ShaderNodeNewGeometry'); t.links.new(g.outputs['Position'], e.inputs[0])
    else: e.inputs[0].default_value = (v, v, v, 1)
    t.links.new(e.outputs[0], o.inputs[0]); return m
only(); S.cycles.use_denoising = False; S.cycles.max_bounces = 0
BLACK, WHITE = flat('black', 0), flat('white', 1)
def paint(m):
    for ob in S.objects:
        if ob.type == 'MESH': ob.data.materials.clear(); ob.data.materials.append(m)
S.cycles.samples = 1; paint(flat('place', None)); shot('place')
S.cycles.samples = 24
paint(BLACK); top.data.materials[0] = WHITE; shot('table')
top.data.materials[0] = BLACK
for i, deg in enumerate([s * k for s in SEATS for k in (-1, 1)]):
    at = seat_at(deg) * (r + 0.36); to = Vector((cam.location.x - at.x, cam.location.y - at.y, 0)).normalized(); side = Vector((-to.y, to.x, 0))
    card = thing('card', [tuple(at + side * x + Vector((0, 0, zz))) for x, zz in ((-0.6, 0.36), (0.6, 0.36), (0.6, 2.3), (-0.6, 2.3))], [(0, 1, 2, 3)], WHITE)
    shot(f'seat{"l" if deg < 0 else "r"}{i // 2}'); bpy.data.objects.remove(card)
print('ROOM done')
