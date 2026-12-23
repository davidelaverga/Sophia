# The room as a solid one, light enough for a page (docs/plans/studio-room.md): the room of room.py with fewer faces, every
# one with its own place in one picture, and the light on it worked out beforehand: what each thing is made of, the day, the
# lamps of the evening, and Sophia's. A board, shelves and a ledge are places other sections stand at.
#   blender -b --factory-startup -P tools/room-set/solid.py -- <dir> [samples] [board]   (`board`: only it, over what is there)
#   python tools/room-set/pack.py <dir> apps/studio/src/features/map/set
import sys, os, math
argv = sys.argv[sys.argv.index('--') + 1:]
OUT, SAMPLES_ = argv[0], int(argv[1]) if len(argv) > 1 else 128; BOARD_ONLY = argv[2:] == ['board']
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

r, z, t = TABLE['r'], TABLE['z'], TABLE['thick']
turn = [(r - t / 2 + math.cos(a) * t / 2, z - t / 2 + math.sin(a) * t / 2) for a in [math.pi / 2 - math.pi * i / 7 for i in range(8)]]
lathe([(0.0005, z), (0.6, z), (1.25, z), turn[0]], WOOD, 128, (0, 256, 1024, 1024), planar=2 * r)
lathe(turn + [(1.0, z - t), (0.6, z - t)], WOOD, 128, (0, 1280, 1024, 96))
lathe([(0.72, z - t), (0.66, z - t - 0.10), (0.64, 0.34), (0.70, 0.06), (0.74, 0.0)], WOOD, 192, (0, 1376, 1024, 160), lambda rr, zz, a: rr - 0.022 * (0.5 + 0.5 * math.cos(a * 48)) ** 0.7)
lathe([(0.001, 0), (0.8, 0), (2.4, 0), (R + D + 0.04, 0)], FLOOR, 96, (1024, 256, 768, 768), planar=2 * R + 0.2)

def seat_at(deg): a = math.radians(deg); return Vector((math.sin(a), math.cos(a), 0))
def chair(i, deg):
    cx, cy = (i % 10) * 204, 1536; d = seat_at(deg); at = d * (r + 0.40); face = math.atan2(-d.y, -d.x)
    verts, faces, uvs = [], [], []; steps, ring = 26, 10; half = math.radians(118)
    for s in range(steps + 1):
        u = s / steps * 2 - 1; a = face + math.pi + u * half; tall = 0.80 - 0.15 * abs(u) ** 2.6; thick = 0.105 * (1 - 0.25 * abs(u) ** 6); fade = min(1, (1 - abs(u)) * 14)
        for k in range(ring):
            b = TAU * k / ring; c, q = math.cos(b), math.sin(b); sq = (abs(c) ** 4 + abs(q) ** 4) ** -0.25
            off = c * sq * thick / 2 * (0.25 + 0.75 * fade ** 0.5); h = (tall + 0.30) / 2 + q * sq * (tall - 0.30) / 2 * (0.55 + 0.45 * fade ** 0.5)
            verts.append((at.x + math.cos(a) * (0.315 + off), at.y + math.sin(a) * (0.315 + off), h))
    for s in range(steps):
        for k in range(ring):
            q = (k + 1) % ring; faces.append((s * ring + k, (s + 1) * ring + k, (s + 1) * ring + q, s * ring + q)); uvs.append([(s / steps, k / ring), ((s + 1) / steps, k / ring), ((s + 1) / steps, (k + 1) / ring), (s / steps, (k + 1) / ring)])
    for o in (0, steps): faces.append(tuple(o * ring + k for k in (range(ring) if o else reversed(range(ring))))); uvs.append([(o / steps, 0.02)] * ring)
    add(verts, faces, uvs, CLOTH, (cx, cy, 200, 300))
    pad = [(0.0005, 0.47), (0.2, 0.468)] + [(0.24 + 0.05 * math.cos(x), 0.42 + 0.048 * math.sin(x)) for x in [math.pi / 2 - math.pi * k / 4 for k in range(5)]]
    lathe(pad, CLOTH, 24, (cx, cy + 304, 120, 120), at=(at.x, at.y), planar=0.60)
    lathe([(0.05, 0.37), (0.035, 0.05), (0.2, 0.012), (0.2, 0.0)], METAL, 16, (cx, cy + 428, 200, 80), at=(at.x, at.y))
for i, deg in enumerate([s * k for s in [26, 45.5, 65, 85, 111] for k in (-1, 1)]): chair(i, deg)

hole = lambda a, zz: 0.35 < zz < 4.2 and any(abs(a - w) < 4.7 for w in WIN)
cuts = [0, 0.02, 0.35, 1.6, 2.9, 4.2, TOP]
wall = lathe([(R, q) for q in cuts], PLASTER, F * 4, (0, 0, 2048, 250), lambda rr, zz, a: rr + D * abs(math.sin(a * F / 2)) ** 0.9, skip=hole)
# It begins behind the wall and under its edge: between a round and a fluted one the sky would be seen.
cove = [(R + D + 0.04, TOP - 0.05)] + [(R - 1.9 * (1 - math.cos(a)), TOP + 1.3 * math.sin(a)) for a in [math.pi / 2 * i / 6 for i in range(0, 7)]] + [(1.2, TOP + 1.3), (0.001, TOP + 1.3)]
ceiling = lathe(cove, PLASTER, 72, (1664, 1024, 256, 256), planar=2 * R + 0.3, late=True)
bars = []
for w in WIN:
    for zz in (1.45, 2.75):
        q = math.radians(w); bars.append((q, zz))
verts, faces, uvs = [], [], []
def arc(a0, a1, r0, r1, z0, z1, n, row):
    for i in range(n):
        for j in (0, 1):
            a = math.radians(a0 + (a1 - a0) * (i + j) / n)
            for rr, zz in ((r0, z0), (r1, z0), (r1, z1), (r0, z1)): verts.append((rr * math.cos(a), rr * math.sin(a), zz))
        o = len(verts) - 8
        for k in range(4): m = (k + 1) % 4; faces.append((o + k, o + 4 + k, o + 4 + m, o + m)); uvs.append([(i / n, row + k * 0.05), ((i + 1) / n, row + k * 0.05), ((i + 1) / n, row + (k + 1) * 0.05), (i / n, row + (k + 1) * 0.05)])
arc(210, 255, 5.05, 5.6, 0.75, 0.82, 16, 0.0)
add(verts, faces, uvs, FRAME, (1664, 1284, 256, 160)); verts, faces, uvs = [], [], []
for n, (q, zz) in enumerate(bars): arc(math.degrees(q) - 5, math.degrees(q) + 5, R - 0.02, R + 0.06, zz - 0.035, zz + 0.035, 2, n * 0.16)
add(verts, faces, uvs, PLASTER, (1664, 1448, 256, 80))

BY, BZ, BW, BH = 5.12, 2.03, 4.7, 1.94; BACK = (2, 3, 7, 6); on_board = len(PARTS)
boxes([((0, BY, BZ), (BW, 0.05, BH))], BOARD, (1792, 256, 256, 124), lambda p: (p[0] / BW + 0.5, 0.5 - (p[2] - BZ) / BH), BACK)
e = 0.05
boxes([((0, BY, BZ + k * (BH + e) / 2), (BW + 2 * e, 0.08, e)) for k in (-1, 1)] + [((k * (BW + e) / 2, BY, BZ), (e, 0.08, BH)) for k in (-1, 1)], FRAME, (1792, 384, 256, 124), lambda p: (p[0] / (BW + 0.2) + 0.5, 0.5 - (p[2] - BZ) / (BH + 0.2)), BACK)
SX = -5.05; front = lambda p: (0.5 - (p[1] - 0.2) / 4.5, 0.5 - (p[2] - 1.86) / 2.9); shelf = (1024, 1028, 636, 400)
boxes([((SX, 0.2, 0.62 + i * 0.68), (0.34, 4.3, 0.045)) for i in range(4)], FRAME, shelf, front)
books = [[] for _ in SPINES]
for i in range(4):
    y = -1.85
    while y < 2.2:
        w = rng.uniform(0.05, 0.10)
        if not (i in (1, 2) and -1.5 < y < 1.75): h = rng.uniform(0.36, 0.52); books[rng.integers(5)].append(((SX + 0.02, y, 0.645 + i * 0.68 + h / 2), (0.24, w * 0.94, h)))
        y += w
for m, b in zip(SPINES, books): boxes(b, m, shelf, front)

# ── The light, each by itself, worked out on all of it at once ───────────────────────────────────────────────────────
exec(compile('# ── Light' + src.split('# ── Light')[1].split("# ── The person's eye")[0], 'room.py', 'exec'))
S.cycles.samples = SAMPLES_; S.render.bake.margin = 6; S.render.bake.use_clear = False; S.cycles.bake_type = 'DIFFUSE'
ONLY = PARTS[on_board:on_board + 2] if BOARD_ONLY else None
def bake(name, light):
    im = bpy.data.images.new(name, SIZE, SIZE, float_buffer=True, is_data=True)
    for m in bpy.data.materials:
        n = m.node_tree.nodes.get('to') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'to'; n.image = im; m.node_tree.nodes.active = n
    B = S.render.bake; B.use_pass_direct = B.use_pass_indirect = light; B.use_pass_color = not light
    bpy.ops.object.select_all(action='DESELECT')
    those = PARTS if name == 'made' or not ONLY else ONLY
    for o, _ in those: o.select_set(True)
    bpy.context.view_layer.objects.active = those[0][0]
    bpy.ops.object.bake(type='DIFFUSE'); a = np.empty(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a)
    np.save(os.path.join(OUT, name + '.npy'), a.reshape(SIZE, SIZE, 4)[::-1, :, :3].astype(np.float16)); bpy.data.images.remove(im); print('BAKED', name, flush=True)
only('day'); S.cycles.samples = 8; bake('made', False); S.cycles.samples = SAMPLES_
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
