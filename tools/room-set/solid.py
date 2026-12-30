# The room as a solid one, light enough for a page (docs/plans/studio-room.md): the room of room.py with fewer faces, every
# one with its own place in one picture, and the light on it worked out beforehand: what each thing is made of, the day, the
# lamps of the evening, and Sophia's. A board, shelves and a ledge are places other sections stand at.
#   blender -b --factory-startup -P tools/room-set/solid.py -- <dir> [samples] [board]   (`board`: only it, over what is there)
#   blender -b --factory-startup -P tools/room-set/solid.py -- <dir> [samples] <look> [still]   (looks.py: garden, library)
#   blender -b --factory-startup -P tools/room-set/solid.py -- <dir> [samples] <look> wall   (only the wall, three times as fine)
#   blender -b --factory-startup -P tools/room-set/solid.py -- <dir> [samples] <look> sun=222,1.5 [wall]   (only the day, with the sun there:
#     from where round the room, in degrees, and how high at nine metres; in a <dir> of its own)
#   python tools/room-set/pack.py <dir> apps/studio/src/features/map/set
import sys, os, math
argv = sys.argv[sys.argv.index('--') + 1:]
OUT, SAMPLES_ = argv[0], int(argv[1]) if len(argv) > 1 else 128; BOARD_ONLY = argv[2:3] == ['board']
LOOK = argv[2] if len(argv) > 2 and not BOARD_ONLY else 'ash'; STILL = 'still' in argv[3:]; WALL_ONLY = 'wall' in argv[3:]; SUN_AT = next((a[4:] for a in argv if a.startswith('sun=')), None)  # `still`: only a picture of it, to look at
here = os.path.dirname(os.path.abspath(__file__)); os.makedirs(OUT, exist_ok=True)
src = open(os.path.join(here, 'room.py'), encoding='utf-8').read()
sys.argv = ['x', '--', 'still', OUT, str(SAMPLES_), 'wide']
exec(compile(src.split('# ── Shapes')[0], 'room.py', 'exec'))
import numpy as np
R, F, D, TOP = WALL['r'], WALL['flutes'], WALL['deep'], WALL['top']; WIN = [221, 232.5, 244]; SIZE = 2048
FRAME = mat('frame', (0.50, 0.37, 0.26), 0.45); BOARD = mat('board', (0.90, 0.90, 0.905), 0.3)
rng = np.random.default_rng(4)
SPINES = [mat(f'spine{i}', c, 0.8) for i, c in enumerate([(0.80, 0.77, 0.72), (0.60, 0.56, 0.64), (0.70, 0.60, 0.50), (0.84, 0.83, 0.84), (0.46, 0.42, 0.58)])]

# ── Shapes: every face knows where in the picture it is ──────────────────────────────────────────────────────────────
PARTS = []
def add(verts, faces, uvs, material, box, late=False):
    """`uvs`: for each face, for each of its corners, where in the box it is, 0..1. `late`: not seen from over the room."""
    me = bpy.data.meshes.new('m'); me.from_pydata(verts, [], faces); me.materials.append(material); layer = me.uv_layers.new(name='uv')
    x, y, w, h = box; pad = 3; i = 0
    for uv in uvs:
        for u, v in uv: layer.data[i].uv = ((x + pad + u * (w - 2 * pad)) / SIZE, 1 - (y + pad + v * (h - 2 * pad)) / SIZE); i += 1
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new('m', me); S.collection.objects.link(ob); PARTS.append((ob, late)); return ob

def lathe(profile, material, steps, box, radius=None, at=(0, 0), planar=0, skip=None, late=False):
    """Turned round z. In the picture: unrolled, or with `planar` as seen from over it, so wide."""
    n, verts, faces, uvs = len(profile), [], [], []; long = [0]
    for a, b in zip(profile, profile[1:]): long.append(long[-1] + math.hypot(a[0] - b[0], a[1] - b[1]))
    for i in range(steps):
        a = TAU * i / steps
        for r_, z_ in profile: q = radius(r_, z_, a) if radius else r_; verts.append((at[0] + q * math.cos(a), at[1] + q * math.sin(a), z_))
    for i in range(steps):
        j = (i + 1) % steps
        for k in range(n - 1):
            if skip and skip((i + 0.5) / steps * 360, (profile[k][1] + profile[k + 1][1]) / 2): continue
            f = (i * n + k, i * n + k + 1, j * n + k + 1, j * n + k); faces.append(f)  # out of what is turned, and into the room from its wall
            if planar: uvs.append([((verts[q][0] - at[0]) / planar + 0.5, 0.5 - (verts[q][1] - at[1]) / planar) for q in f])
            else: uvs.append([(i / steps, long[k] / long[-1]), (i / steps, long[k + 1] / long[-1]), ((i + 1) / steps, long[k + 1] / long[-1]), ((i + 1) / steps, long[k] / long[-1])])
    return add(verts, faces, uvs, material, box, late)

def boxes(all_, material, box, plane, hides=None):
    """Boxes in one part of the picture, each face as `plane` has it from in front; `hides`: the face at their back, which
    nobody sees, would be on top of it there."""
    verts, faces, uvs = [], [], []
    for (x, y, z), (a, b, c) in all_:
        o = len(verts); verts += [(x + i * a / 2, y + j * b / 2, z + k * c / 2) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
        for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            if f == hides: continue
            faces.append(tuple(o + q for q in f)); uvs.append([plane(verts[o + q]) for q in f])
    ob = add(verts, faces, uvs, material, box)
    for p in ob.data.polygons: p.use_smooth = False
    return ob

exec(compile(open(os.path.join(here, 'meeting.py'), encoding='utf-8').read(), LOOK, 'exec'))

# ── The light, each by itself, worked out on all of it at once ───────────────────────────────────────────────────────
exec(compile('# ── Light' + src.split('# ── Light')[1].split("# ── The person's eye")[0], 'room.py', 'exec'))
lights()
if SUN_AT:
    q, up_ = (float(n) for n in SUN_AT.split(',')); q = math.radians(q); aim(sun, (9 * math.cos(q), 9 * math.sin(q), up_), (0, 0, 0))
if STILL:
    # As one has it from the seat, by day and in the evening: only to look at it.
    c = bpy.data.objects.new('eye', bpy.data.cameras.new('eye')); S.collection.objects.link(c); S.camera = c
    at, down, turn_, wide_ = globals().get('EYE', ((0, -4.55, 1.80), 9.6, 0, 48.8)); c.location = at; c.rotation_euler = (math.radians(90 - down), 0, math.radians(-turn_))
    c.data.sensor_fit = 'VERTICAL'; c.data.angle_y = math.radians(wide_); S.render.resolution_x, S.render.resolution_y = 1280, 760; S.cycles.samples = SAMPLES_
    S.render.image_settings.file_format = 'JPEG'; S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'
    for names in (('day', 'her'), ('night', 'her')):
        only(*names); S.render.filepath = os.path.join(OUT, f'{LOOK}-{names[0]}.jpg'); bpy.ops.render.render(write_still=True)
    sys.exit(0)
S.cycles.samples = SAMPLES_; S.render.bake.margin = 6; S.render.bake.use_clear = False; S.cycles.bake_type = 'DIFFUSE'
ONLY = PARTS[on_board:on_board + 2] if BOARD_ONLY else None
WIDE, TALL = SIZE, SIZE
# Light alone is soft: half as fine it is the same, and Blender keeps to a quarter of the memory.
if SUN_AT: WIDE, TALL = SIZE // 2, SIZE // 2
if WALL_ONLY:
    # The wall is 36 metres round, and has the first 250 rows of the picture: here it has one of its own.
    ONLY = [(wall, False)]; WIDE, TALL = SIZE * 3, 750; at_ = wall.data.uv_layers[0].data
    for q in at_: q.uv = (q.uv[0], 1 - (1 - q.uv[1]) * SIZE / 250)
def bake(name, light):
    im = bpy.data.images.new(name, WIDE, TALL, float_buffer=True, is_data=True)
    for m in bpy.data.materials:
        n = m.node_tree.nodes.get('to') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'to'; n.image = im; m.node_tree.nodes.active = n
    B = S.render.bake; B.use_pass_direct = B.use_pass_indirect = light; B.use_pass_color = not light
    bpy.ops.object.select_all(action='DESELECT')
    those = PARTS if (name == 'made' and not WALL_ONLY) or not ONLY else ONLY
    for o, _ in those: o.select_set(True)
    bpy.context.view_layer.objects.active = those[0][0]
    bpy.ops.object.bake(type='DIFFUSE'); a = np.empty(WIDE * TALL * 4, np.float32); im.pixels.foreach_get(a)
    np.save(os.path.join(OUT, name + '.npy'), a.reshape(TALL, WIDE, 4)[::-1, :, :3].astype(np.float16)); bpy.data.images.remove(im); print('BAKED', name, flush=True)
only('day'); S.cycles.samples = 8; bake('made', False); S.cycles.samples = SAMPLES_
if WALL_ONLY or SUN_AT: only('day'); bake('day', True); print('WALL done' if WALL_ONLY else 'SUN done', flush=True); sys.exit(0)  # all else is what it was
def again(name, light):
    """Only the board, in what was baked of all before."""
    was = np.load(os.path.join(OUT, name + '.npy')); bake(name, light); is_ = np.load(os.path.join(OUT, name + '.npy'))
    was[256:508, 1792:] = is_[256:508, 1792:]; np.save(os.path.join(OUT, name + '.npy'), was)
for name in ('day', 'night', 'her'):
    if ONLY: only(name); again(name, True); continue
    if not os.path.exists(os.path.join(OUT, name + '.npy')): only(name); bake(name, True)

# ── Its shape ────────────────────────────────────────────────────────────────────────────────────────────────────────
P, U, I, late0 = [], [], [], None; count = 0
for late in (False, True):
    if late: late0 = sum(len(i) for i in I)
    for o, l in PARTS:
        if l != late: continue
        m = o.data; m.calc_loop_triangles(); uv = np.empty(len(m.loops) * 2, np.float32); m.uv_layers[0].data.foreach_get('uv', uv); lv = np.empty(len(m.loops), np.int32); m.loops.foreach_get('vertex_index', lv)
        co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', co); tl = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', tl)
        P.append(co.reshape(-1, 3)[lv]); U.append(uv.reshape(-1, 2)); I.append(tl + count); count += len(lv)
both = np.concatenate([np.concatenate(P), np.concatenate(U)], 1); both, back_ = np.unique(np.round(both, 5), axis=0, return_inverse=True)
np.savez(os.path.join(OUT, 'shape.npz'), at=both[:, :3], uv=both[:, 3:], index=back_[np.concatenate(I)].astype(np.uint32), late=late0)
print('SOLID done', len(back_[np.concatenate(I)]) // 3, 'triangles', len(both), 'points')
