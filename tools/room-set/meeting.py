# The meeting room's things (solid.py runs it): what another look has otherwise is in looks.py. Where the table, the seats, the
# board, the shelves and the windows are is every look's: they are the numbers of features/map/set/place.ts.
r, z, t = TABLE['r'], TABLE['z'], TABLE['thick']
TOP_M = RIM_M = BASE_M = WOOD; WALL_M = ROOF_M = PLASTER; TUB = dict(back=0.80, arm=0.15, half=118)
drum = [(0.72, z - t), (0.66, z - t - 0.10), (0.64, 0.34), (0.70, 0.06), (0.74, 0.0)]; carved = lambda rr, zz, a: rr - 0.022 * (0.5 + 0.5 * math.cos(a * 48)) ** 0.7
walls = lambda rr, zz, a: rr + D * abs(math.sin(a * F / 2)) ** 0.9
cuts, round_, open_ = [0, 0.02, 0.35, 1.6, 2.9, 4.2, TOP], F * 4, lambda a, zz: False
def extras(): pass
def lights(): pass
if LOOK != 'ash': exec(compile(open(os.path.join(here, 'looks.py'), encoding='utf-8').read(), 'looks.py', 'exec'))
turn = [(r - t / 2 + math.cos(a) * t / 2, z - t / 2 + math.sin(a) * t / 2) for a in [math.pi / 2 - math.pi * i / 7 for i in range(8)]]
lathe([(0.0005, z), (0.6, z), (1.25, z), turn[0]], TOP_M, 128, (0, 256, 1024, 1024), planar=2 * r)
lathe(turn + [(1.0, z - t), (0.6, z - t)], RIM_M, 128, (0, 1280, 1024, 96))
lathe(drum, BASE_M, 192, (0, 1376, 1024, 160), carved)
lathe([(0.001, 0), (0.8, 0), (2.4, 0), (R + D + 0.04, 0)], FLOOR, 96, (1024, 256, 768, 768), planar=2 * R + 0.2)

def seat_at(deg): a = math.radians(deg); return Vector((math.sin(a), math.cos(a), 0))
def chair(i, deg):
    cx, cy = (i % 10) * 204, 1536; d = seat_at(deg); at = d * (r + 0.40); face = math.atan2(-d.y, -d.x)
    verts, faces, uvs = [], [], []; steps, ring = 26, 10; half = math.radians(TUB['half'])
    for s in range(steps + 1):
        u = s / steps * 2 - 1; a = face + math.pi + u * half; tall = TUB['back'] - TUB['arm'] * abs(u) ** 2.6; thick = 0.105 * (1 - 0.25 * abs(u) ** 6); fade = min(1, (1 - abs(u)) * 14)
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
wall = lathe([(R, q) for q in cuts], WALL_M, round_, (0, 0, 2048, 250), walls, skip=lambda a, zz: hole(a, zz) or open_(a, zz))
# It begins behind the wall and under its edge: between a round and a fluted one the sky would be seen.
cove = [(R + D + 0.04, TOP - 0.05)] + [(R - 1.9 * (1 - math.cos(a)), TOP + 1.3 * math.sin(a)) for a in [math.pi / 2 * i / 6 for i in range(0, 7)]] + [(1.2, TOP + 1.3), (0.001, TOP + 1.3)]
if LOOK == 'library':
    for p in wall.data.polygons: p.use_smooth = False
ceiling = lathe(cove, ROOF_M, 72, (1664, 1024, 256, 256), planar=2 * R + 0.3, late=True)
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
extras()
