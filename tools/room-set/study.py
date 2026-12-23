# One's own room, before the one everybody meets in (solid.py runs it): a desk before the person, the wall over it with their
# day, a window beside that, and a door that stands open to the meeting room. How high the desk is is
# every table's (features/map/set/place.ts); the eye, the board and the door are the numbers of set/desk.ts.
exec(compile(open(os.path.join(here, 'looks.py'), encoding='utf-8').read(), 'looks.py', 'exec'))
EYE = ((0, -1.75, 1.66), 8.5, 0, 48.8)
X, BACK, FRONT, HIGH = 5.4, 5.17, -4.6, 3.7
DOOR = dict(x=4.1, half=0.75, spring=1.85); WINDOW = dict(x=-4.2, half=0.85, low=0.9, top=2.95)  # on the lines of the wall's own cells
WASH = mat('wash', (0.8, 0.76, 0.7), 0.95, washed((0.755, 0.70, 0.625), (0.83, 0.785, 0.715))); OAK = mat('oak', (0.5, 0.36, 0.24), 0.4)
def grained(a, b, way=(1.2, 14, 14)):
    def build(t_, p):
        n, l = t_.nodes, t_.links; co = n.new('ShaderNodeTexCoord'); m = n.new('ShaderNodeMapping'); m.inputs['Scale'].default_value = way; q = n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = 1.6; q.inputs['Detail'].default_value = 9; q.inputs['Roughness'].default_value = 0.6
        k = n.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.inputs['A'].default_value = (*a, 1); k.inputs['B'].default_value = (*b, 1); r_ = n.new('ShaderNodeMapRange'); r_.inputs['From Min'].default_value = 0.3; r_.inputs['From Max'].default_value = 0.7
        l.new(co.outputs['Object'], m.inputs[0]); l.new(m.outputs[0], q.inputs['Vector']); l.new(q.outputs['Fac'], r_.inputs[0]); l.new(r_.outputs[0], k.inputs['Factor']); l.new(k.outputs['Result'], p.inputs['Base Color'])
    return build
DESK = mat('desk', (0.4, 0.26, 0.16), 0.4, grained((0.30, 0.185, 0.108), (0.47, 0.315, 0.20))); PLANKS = mat('planks', (0.5, 0.37, 0.26), 0.5, tiled((0.45, 0.325, 0.22), (0.56, 0.42, 0.30), (0.27, 0.18, 0.12), (1.5, 0.17, 0.004), math.pi / 2, 0.6))
WHITE = mat('white', (0.86, 0.85, 0.83), 0.5); PAPER = mat('paper', (0.88, 0.86, 0.82), 0.9); INK = mat('ink', (0.17, 0.16, 0.23), 0.6); CLAY = mat('clay2', (0.60, 0.34, 0.23), 0.8); BRASS = mat('brass2', (0.62, 0.43, 0.19), 0.35)
SKY = mat('view', (0.6, 0.7, 0.6), 1, washed((0.30, 0.44, 0.20), (0.82, 0.88, 0.80), 0.9)); STONE = mat('stone2', (0.70, 0.67, 0.63), 0.7)

class Room_for:
    """Where in the picture there is still room for so much; what the board has (pack.py makes it light) is left."""
    def __init__(self): self.free, self.used = [(0, 0, 1792, 510), (0, 510, SIZE, SIZE - 510), (1792, 0, 256, 254)], 0
    def __call__(self, w, h):
        fits = [q for q in self.free if q[2] >= w and q[3] >= h]; assert fits, ('the picture is full', w, h)
        x, y, W_, H_ = one = min(fits, key=lambda q: min(q[2] - w, q[3] - h)); self.free.remove(one); self.used += w * h
        # What is left of it, in the two parts that leave the larger one whole.
        a, b = ((x + w, y, W_ - w, H_), (x, y + h, w, H_ - h)) if W_ - w > H_ - h else ((x + w, y, W_ - w, h), (x, y + h, W_, H_ - h))
        self.free += [q for q in (a, b) if q[2] > 6 and q[3] > 6]; return (x, y, w, h)
room_for = Room_for(); LARGE = [room_for(1400, 480), room_for(1300, 440), room_for(860, 760)]  # the wall, the desk and the floor first

def sheet(at, across, up, nu, nv, material, box, skip=None, bend=None, late=False):
    """A flat thing of so many parts, from a corner of it."""
    at, across, up = Vector(at), Vector(across), Vector(up); verts = []; faces, uvs = [], []
    for j in range(nv + 1):
        for i in range(nu + 1): p = at + across * (i / nu) + up * (j / nv); verts.append(tuple(bend(p) if bend else p))
    for j in range(nv):
        for i in range(nu):
            if skip and skip(at + across * ((i + 0.5) / nu) + up * ((j + 0.5) / nv)): continue
            faces.append((j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)); uvs.append([(q[0] / nu, 1 - q[1] / nv) for q in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))])
    ob = add(verts, faces, uvs, material, box, late)
    for p in ob.data.polygons: p.use_smooth = bend is not None
    return ob

def block(at, size, material, scale=120, skip=()):
    """A box with every one of its faces by itself in the picture."""
    (x, y, z), (a, b, c) = at, [n / 2 for n in size]
    for name, o, u, v in (('top', (x - a, y - b, z + c), (2 * a, 0, 0), (0, 2 * b, 0)), ('near', (x - a, y - b, z - c), (2 * a, 0, 0), (0, 0, 2 * c)), ('left', (x - a, y + b, z - c), (0, -2 * b, 0), (0, 0, 2 * c)), ('right', (x + a, y - b, z - c), (0, 2 * b, 0), (0, 0, 2 * c)), ('far', (x + a, y + b, z - c), (-2 * a, 0, 0), (0, 0, 2 * c)), ('foot', (x - a, y + b, z - c), (2 * a, 0, 0), (0, -2 * b, 0))):
        if name in skip: continue
        sheet(o, u, v, 1, 1, material, room_for(max(10, int(Vector(u).length * scale) + 6), max(10, int(Vector(v).length * scale) + 6)))

def in_door(p):
    u = abs(p.x - DOOR['x']) / DOOR['half']; return u < 1 and p.z < DOOR['spring'] + DOOR['half'] * math.sqrt(1 - u * u)
in_window = lambda p: abs(p.x - WINDOW['x']) < WINDOW['half'] and WINDOW['low'] < p.z < WINDOW['top']
# The wall one looks at: cells small enough for the arch, which has an edge of its own over them.
sheet((-X, BACK, 0), (2 * X, 0, 0), (0, 0, HIGH), 216, 74, WASH, LARGE[0], lambda p: in_door(p) or in_window(p))
sheet((-X, FRONT, 0), (0, BACK - FRONT, 0), (0, 0, HIGH), 1, 1, WASH, room_for(330, 240)); BACK_IN = (2, 3, 7, 6)
sheet((X, BACK, 0), (0, FRONT - BACK, 0), (0, 0, HIGH), 1, 1, WASH, room_for(330, 240))
sheet((-X, FRONT, 0), (2 * X, 0, 0), (0, BACK - FRONT, 0), 1, 1, PLANKS, LARGE[2]); sheet((-X, BACK, HIGH), (2 * X, 0, 0), (0, FRONT - BACK, 0), 1, 1, WASH, room_for(300, 260), late=True)
sheet((X, FRONT, 0), (-2 * X, 0, 0), (0, 0, HIGH), 1, 1, WASH, room_for(300, 160))

# The edge of the door, as thick as the wall is.
line = [(-1, 0.0), (-1, 1.0), (-1, DOOR['spring'])] + [(-math.cos(q), DOOR['spring'] + DOOR['half'] * math.sin(q)) for q in [math.pi * i / 24 for i in range(1, 24)]] + [(1, DOOR['spring']), (1, 1.0), (1, 0.0)]
verts, faces, uvs = [], [], []
for u, zz in line:
    o = Vector((u, (zz - DOOR['spring']) / DOOR['half'] if zz > DOOR['spring'] else 0)).normalized() * 0.085; x = DOOR['x'] + u * (DOOR['half'] - 0.035); zz = zz - 0.035 * max(0, (zz - DOOR['spring']) / DOOR['half'])
    verts += [(x, BACK + 0.28, zz), (x, BACK - 0.03, zz), (x + o.x, BACK - 0.03, zz + o.y), (x + o.x, BACK + 0.01, zz + o.y)]
for i in range(len(line) - 1):
    for j in range(3): faces.append((i * 4 + j, i * 4 + 4 + j, i * 4 + 5 + j, i * 4 + 1 + j)); w = len(line); uvs.append([(i / w, j / 3), ((i + 1) / w, j / 3), ((i + 1) / w, (j + 1) / 3), (i / w, (j + 1) / 3)])
add(verts, faces, uvs, OAK, room_for(400, 60))
# Behind it, a corner of the room everybody meets in: its table, two of its seats and its own light.
sheet((2.2, 6.95, 0), (3.6, 0, 0), (0, 0, 3.4), 90, 1, PLASTER, room_for(420, 300), bend=lambda p: Vector((p.x, p.y - 0.03 * abs(math.sin(p.x * 24)), p.z)))
sheet((2.2, BACK + 0.02, 0), (3.6, 0, 0), (0, 1.8, 0), 1, 1, FLOOR, room_for(280, 150)); sheet((2.2, BACK + 0.02, 0), (0, 1.8, 0), (0, 0, 3.4), 1, 1, PLASTER, room_for(120, 200)); sheet((5.8, 6.95, 0), (0, -1.8, 0), (0, 0, 3.4), 1, 1, PLASTER, room_for(120, 200))
T = (4.15, 6.12); lathe([(0.0005, 0.74), (0.62, 0.74)], WOOD, 48, room_for(200, 200), at=T, planar=1.3); lathe([(0.62, 0.74), (0.65, 0.70), (0.62, 0.655), (0.3, 0.655), (0.24, 0.3), (0.28, 0.0)], WOOD, 48, room_for(300, 60), at=T)
def tub(x, y, face):
    verts, faces, uvs = [], [], []; steps, ring = 22, 8; half = math.radians(118)
    for s_ in range(steps + 1):
        u = s_ / steps * 2 - 1; a = face + math.pi + u * half; tall = 0.80 - 0.15 * abs(u) ** 2.6
        for k in range(ring): b = TAU * k / ring; c, q = math.cos(b), math.sin(b); e = (abs(c) ** 4 + abs(q) ** 4) ** -0.25; verts.append((x + math.cos(a) * (0.315 + c * e * 0.05), y + math.sin(a) * (0.315 + c * e * 0.05), (tall + 0.3) / 2 + q * e * (tall - 0.3) / 2))
    for s_ in range(steps):
        for k in range(ring): q = (k + 1) % ring; faces.append((s_ * ring + k, (s_ + 1) * ring + k, (s_ + 1) * ring + q, s_ * ring + q)); uvs.append([(s_ / steps, k / ring), ((s_ + 1) / steps, k / ring), ((s_ + 1) / steps, (k + 1) / ring), (s_ / steps, (k + 1) / ring)])
    add(verts, faces, uvs, CLOTH, room_for(160, 160)); lathe([(0.0005, 0.47), (0.22, 0.465), (0.28, 0.42)], CLOTH, 20, room_for(90, 90), at=(x, y), planar=0.6); lathe([(0.05, 0.37), (0.035, 0.05), (0.2, 0.012), (0.2, 0.0)], METAL, 14, room_for(100, 40), at=(x, y))
tub(3.42, 6.3, 0.1); tub(4.95, 6.42, math.pi)

# The window: what is outside, its frame, and a sill with a plant on it.
wx, wh, lo, hi = WINDOW['x'], WINDOW['half'], WINDOW['low'], WINDOW['top']
sheet((-5.6, 6.5, 0.0), (3.5, 0, 0), (0, 0, 3.8), 1, 1, SKY, room_for(260, 300)).visible_shadow = False  # the sun comes by there
for i, deg in enumerate((0, 1, 2, 3)): leaves((wx - 0.9 + i * 0.62, 6.1, 0.9 + 0.25 * (i % 2)), (0.5, 0.55), 110, 0.2, LEAF, room_for(110, 110), 60 + i)
for x in (wx - wh, wx, wx + wh): block((x, BACK + 0.05, (lo + hi) / 2), (0.05, 0.10, hi - lo), OAK, 60, ('far', 'top', 'foot'))
for q in (lo, lo + (hi - lo) * 0.62, hi): block((wx, BACK + 0.05, q), (2 * wh + 0.05, 0.10, 0.05), OAK, 60, ('far', 'left', 'right'))
block((wx, BACK - 0.09, lo - 0.045), (2 * wh + 0.36, 0.30, 0.05), OAK, 90, ('far',)); 
def plant(x, y, z_, r_, high, crown, many, size, seed):
    lathe([(0.0005, z_ + high * 0.9), (r_ * 0.9, z_ + high * 0.9), (r_, z_ + high), (r_ * 1.06, z_ + high * 0.98), (r_ * 0.74, z_)], CLAY, 24, room_for(140, 60), at=(x, y)); leaves((x, y, z_ + high + crown[1] * 0.7), crown, many, size, LEAF, room_for(150, 150), seed)
plant(wx - 0.52, BACK - 0.10, lo - 0.02, 0.10, 0.17, (0.20, 0.26), 150, 0.10, 81); plant(-4.75, 4.2, 0, 0.23, 0.42, (0.55, 0.85), 420, 0.19, 83)

# The day's own board, in a thin edge.
BY, BZ, BW, BH = 5.12, 2.08, 5.9, 2.2; e = 0.035; on_board = len(PARTS)
boxes([((0, BY, BZ), (BW, 0.05, BH))], BOARD, (1792, 256, 256, 124), lambda p: (p[0] / BW + 0.5, 0.5 - (p[2] - BZ) / BH), BACK_IN)
boxes([((0, BY, BZ + k * (BH + e) / 2), (BW + 2 * e, 0.075, e)) for k in (-1, 1)] + [((k * (BW + e) / 2, BY, BZ), (e, 0.075, BH)) for k in (-1, 1)], OAK, (1792, 384, 256, 124), lambda p: (p[0] / (BW + 0.2) + 0.5, 0.5 - (p[2] - BZ) / (BH + 0.2)), BACK_IN)

# The desk: a long one with round ends, and little on it. The middle is Sophia's.
DX, DY, DW, DD, TH = 0, 0.12, 4.5, 1.5, 0.055; z = TABLE['z']
edge = [(DX + sx * (DW / 2 - DD / 2) + math.cos(q) * DD / 2, DY + math.sin(q) * DD / 2) for sx, a0 in ((1, -math.pi / 2), (-1, math.pi / 2)) for q in [a0 + math.pi * i / 20 for i in range(21)]]
n = len(edge); box = LARGE[1]; OF_DESK = [box]; was_room = room_for
def room_for(w, h): q = was_room(w, h); OF_DESK.append(q); return q
over = lambda x, y: ((x - DX) / DW + 0.5, 0.5 - (y - DY) / DD)
verts = [(DX, DY, z)] + [(x, y, z) for x, y in edge]; add(verts, [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], [[(0.5, 0.5), over(*edge[i]), over(*edge[(i + 1) % n])] for i in range(n)], DESK, box)
verts = [(x, y, zz) for x, y in edge for zz in (z, z - TH)]; add(verts, [(2 * i, 2 * i + 1, 2 * ((i + 1) % n) + 1, 2 * ((i + 1) % n)) for i in range(n)], [[(i / n, 0), (i / n, 1), ((i + 1) / n, 1), ((i + 1) / n, 0)] for i in range(n)], DESK, room_for(900, 20))
for sx in (-1, 1): lathe([(0.27, z - TH), (0.24, 0.35), (0.27, 0.0)], DESK, 40, room_for(220, 110), at=(sx * 1.5, DY + 0.1))
np.save(os.path.join(OUT, 'desk.npy'), np.array(OF_DESK)); room_for = was_room
def turned(x, y, z_, w, d, h, material, deg, scale=220):
    """Something laid on the desk at an angle."""
    start = len(PARTS); block((0, 0, h / 2), (w, d, h), material, scale, ('foot',)); a = math.radians(deg)
    for o, _ in PARTS[start:]:
        for v in o.data.vertices: c = v.co.copy(); v.co = (x + c.x * math.cos(a) - c.y * math.sin(a), y + c.x * math.sin(a) + c.y * math.cos(a), z_ + c.z)
turned(-1.42, 0.02, z, 0.42, 0.30, 0.022, INK, 9); turned(-1.42, 0.02, z + 0.022, 0.40, 0.285, 0.006, PAPER, 9); turned(-1.17, -0.06, z + 0.028, 0.17, 0.009, 0.009, BRASS, 62, 400)
for i, (w, c, d) in enumerate(((0.36, INK, -6), (0.33, CLAY, 3), (0.29, WHITE, -11))): turned(1.62, 0.33, z + i * 0.042, w, 0.25, 0.042, c, d)
lathe([(0.0005, z + 0.012), (0.034, z + 0.012), (0.042, z + 0.09), (0.047, z + 0.09), (0.038, z + 0.002), (0.0005, z + 0.002)], CLAY, 28, room_for(160, 50), at=(-0.98, 0.32)); lathe([(0.0005, z + 0.076), (0.040, z + 0.076)], INK, 20, room_for(40, 40), at=(-0.98, 0.32), planar=0.09)
LAMP = (-1.52, 0.56); lathe([(0.0005, z + 0.02), (0.085, z + 0.02), (0.09, z), (0.09, z)], BRASS, 28, room_for(90, 90), at=LAMP, planar=0.2); lathe([(0.009, z + 0.36), (0.009, z + 0.02)], BRASS, 8, room_for(20, 60), at=LAMP)
lathe([(0.0005, z + 0.50)] + [(0.155 * math.sin(q), z + 0.35 + 0.15 * math.cos(q)) for q in [math.pi / 2 * i / 8 for i in range(1, 9)]] + [(0.150, z + 0.35)], WHITE, 32, room_for(260, 80), at=LAMP); plant(1.98, 0.02, z, 0.062, 0.10, (0.13, 0.14), 90, 0.075, 88)


def lights():
    for l in PASSES['day']: l.hide_viewport = True; bpy.data.objects.remove(l)
    for l in PASSES['night']: bpy.data.objects.remove(l)
    day_, night_ = [], []
    def put(kind, name, energy, colour, at, to, into, **k): q = lamp(kind, name, energy, colour, **k); q.location = at; (aim(q, at, to) if to else None); into.append(q)
    put('SUN', 'sun', 5.6, (1.0, 0.85, 0.66), (-8.2, 9.4, 4.0), (-0.75, 0.2, 0.74), day_, angle=math.radians(1.2))
    put('AREA', 'window', 150, (0.93, 0.96, 1.0), (wx, 5.75, 2.1), (wx + 1.2, 0, 0.9), day_, shape='RECTANGLE', size=1.7, size_y=2.0); put('POINT', 'view', 60, (1.0, 0.98, 0.9), (wx, 5.7, 3.2), None, day_, shadow_soft_size=0.4)
    put('AREA', 'soft', 430, (1.0, 0.97, 0.93), (0, -0.6, HIGH - 0.05), (0, 0.4, 0), day_, shape='DISK', size=5.0); put('AREA', 'next', 30, (1.0, 0.95, 0.88), (4.0, 6.0, 3.35), (4.0, 6.1, 0), day_, shape='DISK', size=1.5)
    put('SUN', 'nothing', 0.0, (1, 1, 1), (0, 0, 9), (0, 0, 0), day_)
    put('POINT', 'desk', 13, (1.0, 0.74, 0.45), (*LAMP, z + 0.30), None, night_, shadow_soft_size=0.05); put('POINT', 'shade', 5, (1.0, 0.78, 0.5), (LAMP[0], LAMP[1] - 0.05, z + 0.60), None, night_, shadow_soft_size=0.12)
    put('AREA', 'wash1', 55, (1.0, 0.80, 0.57), (0, 4.0, 3.55), (0, 5.2, 1.9), night_, shape='RECTANGLE', size=4.4, size_y=0.2); put('AREA', 'room', 95, (1.0, 0.76, 0.52), (0, 0, HIGH - 0.05), (0, 0, 0), night_, shape='DISK', size=4.0)
    put('AREA', 'next2', 62, (1.0, 0.80, 0.56), (4.0, 6.0, 3.35), (4.0, 6.1, 0), night_, shape='DISK', size=1.2); put('POINT', 'yard', 8, (0.6, 0.7, 1.0), (wx, 5.8, 3.0), None, night_, shadow_soft_size=0.4)
    PASSES['day'], PASSES['night'] = day_, night_
print('PICTURE', round(room_for.used / SIZE ** 2 * 100), '% used')
