# Two more meeting rooms (meeting.py runs it): the same places, so that all the app has in the room is where it was, in another
# building, of other things and in another light. A table of one stands in any other: they are as wide at the foot.
def tiled(a, b, line, size, turn=0.0, jitter=0.5):
    """Slabs with a joint between them, each a little lighter or darker than the next."""
    def build(t, p):
        n, l = t.nodes, t.links; co = n.new('ShaderNodeTexCoord'); m = n.new('ShaderNodeMapping'); m.inputs['Rotation'].default_value = (0, 0, turn)
        b_ = n.new('ShaderNodeTexBrick'); b_.offset = 0.5; b_.inputs['Color1'].default_value = (*a, 1); b_.inputs['Color2'].default_value = (*b, 1); b_.inputs['Mortar'].default_value = (*line, 1)
        b_.inputs['Scale'].default_value = 1; b_.inputs['Brick Width'].default_value = size[0]; b_.inputs['Row Height'].default_value = size[1]; b_.inputs['Mortar Size'].default_value = size[2]; b_.inputs['Bias'].default_value = 0
        noise = n.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 3.1; noise.inputs['Detail'].default_value = 8
        mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = jitter
        l.new(co.outputs['Object'], m.inputs[0]); l.new(m.outputs[0], b_.inputs['Vector']); l.new(co.outputs['Object'], noise.inputs['Vector'])
        ramp = n.new('ShaderNodeMapRange'); ramp.inputs['To Min'].default_value = 0.72; ramp.inputs['To Max'].default_value = 1.2; l.new(noise.outputs['Fac'], ramp.inputs[0])
        l.new(b_.outputs['Color'], mix.inputs['A']); l.new(ramp.outputs[0], mix.inputs['B']); l.new(mix.outputs['Result'], p.inputs['Base Color'])
    return build

def flecked(base, flecks, scale=60, much=0.5):
    """Stone with stones in it."""
    def build(t, p):
        n, l = t.nodes, t.links; co = n.new('ShaderNodeTexCoord'); v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = scale; l.new(co.outputs['Object'], v.inputs['Vector'])
        r_ = n.new('ShaderNodeValToRGB'); e = r_.color_ramp; e.interpolation = 'CONSTANT'; e.elements[0].color = (*base, 1); e.elements[1].position = 1 - much; e.elements[1].color = (*flecks[0], 1)
        for i, c in enumerate(flecks[1:], 1): q = e.elements.new(1 - much + much * i / len(flecks)); q.color = (*c, 1)
        sep = n.new('ShaderNodeSeparateColor'); l.new(v.outputs['Color'], sep.inputs[0]); l.new(sep.outputs[0], r_.inputs[0]); l.new(r_.outputs[0], p.inputs['Base Color'])
    return build

def stained(a, b):
    """The table's own sunburst, in another wood."""
    def build(t, p):
        veneer(t, p); m = [q for q in t.nodes if q.bl_idname == 'ShaderNodeMix'][-1]; m.inputs['A'].default_value = (*a, 1); m.inputs['B'].default_value = (*b, 1)
    return build

def washed(a, b, scale=2.4):
    def build(t, p):
        n, l = t.nodes, t.links; co = n.new('ShaderNodeTexCoord'); q = n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = 9; q.inputs['Roughness'].default_value = 0.62
        m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.inputs['A'].default_value = (*a, 1); m.inputs['B'].default_value = (*b, 1)
        l.new(co.outputs['Object'], q.inputs['Vector']); l.new(q.outputs['Fac'], m.inputs['Factor']); l.new(m.outputs['Result'], p.inputs['Base Color'])
    return build

SPARE = (1792, 512, 256, 512)  # of the picture, what the first room has nothing in
def leaves(at, crown, many, size, material, box, seed, flat=0.45):
    """A crown of leaves, each with its own few dots of the picture."""
    g = np.random.default_rng(seed); verts, faces, uvs = [], [], []; side = math.ceil(math.sqrt(many))
    for i in range(many):
        d = Vector(g.normal(size=3)).normalized(); far = g.uniform(0.35, 1) ** 0.5; c = Vector(at) + Vector((d.x * crown[0], d.y * crown[0], d.z * crown[1])) * far
        way = (d + Vector(g.normal(size=3)) * 0.8 + Vector((0, 0, flat))).normalized(); across = way.cross(Vector(g.normal(size=3))).normalized(); s_ = size * g.uniform(0.7, 1.25); o = len(verts)
        verts += [tuple(c), tuple(c + way * s_ * 0.5 + across * s_ * 0.2), tuple(c + way * s_), tuple(c + way * s_ * 0.5 - across * s_ * 0.2)]; faces.append((o, o + 1, o + 2, o + 3))
        x, y = (i % side) / side, (i // side) / side; e = 1 / side; uvs.append([(x + e * u, y + e * v) for u, v in ((0.2, 0.2), (0.8, 0.2), (0.8, 0.8), (0.2, 0.8))])
    return add(verts, faces, uvs, material, box)

def tree(x, y, high, crown, pot, box, seed, many=240, size=0.17):
    X, Y, W_, H_ = box
    lathe([(0.0005, 0.40), (0.2, 0.40), (0.225, 0.44), (0.25, 0.44), (0.235, 0.2), (0.17, 0.0)], pot, 20, (X, Y, W_ // 2, H_ // 4), at=(x, y))
    lathe([(0.018, high), (0.026, high * 0.6), (0.034, 0.38)], BARK, 7, (X + W_ // 2, Y, W_ // 2, H_ // 4), lambda rr, zz, a: rr, at=(x, y))
    leaves((x, y, high), crown, many, size, LEAF, (X, Y + H_ // 4, W_, H_ * 3 // 4), seed)
SPARE_EDGE = (1922, 1026, 124, 420)
polar = lambda deg, rr: (math.cos(math.radians(deg)) * rr, math.sin(math.radians(deg)) * rr)
LEAF = mat('leaf', (0.16, 0.26, 0.09), 0.7, washed((0.10, 0.20, 0.06), (0.30, 0.40, 0.15), 9)); BARK = mat('bark', (0.24, 0.17, 0.11), 0.9)

if LOOK == 'garden':
    # Limewash and clay under a vault, and its arches stand open to a garden.
    LIME = mat('lime', (0.8, 0.72, 0.62), 0.95, washed((0.74, 0.655, 0.55), (0.86, 0.80, 0.71)))
    FLOOR = mat('clay', (0.6, 0.36, 0.25), 0.6, tiled((0.56, 0.315, 0.205), (0.66, 0.40, 0.275), (0.70, 0.60, 0.50), (0.62, 0.62, 0.014)))
    TOP_M = mat('terrazzo', (0.86, 0.82, 0.75), 0.3, flecked((0.60, 0.545, 0.465), [(0.52, 0.44, 0.35), (0.40, 0.45, 0.34), (0.56, 0.33, 0.23)], 46, 0.34)); RIM_M = TOP_M
    BASE_M = mat('stone', (0.74, 0.66, 0.56), 0.9, washed((0.66, 0.58, 0.48), (0.78, 0.71, 0.61), 6)); WALL_M = ROOF_M = LIME
    CLOTH = mat('sage', (0.30, 0.36, 0.24), 0.95, boucle); CLOTH.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.29, 0.36, 0.235, 1)
    METAL = mat('leg2', (0.55, 0.45, 0.34), 0.5); TUB = dict(back=0.76, arm=0.10, half=128); POT = mat('pot', (0.66, 0.40, 0.28), 0.8)
    drum = [(0.40, z - t), (0.42, 0.52), (0.52, 0.30), (0.69, 0.10), (0.74, 0.03), (0.74, 0.0)]; carved = None
    walls = None; ARCHES = [52, 27, 2, 128]; HALF, SPRING = 9.0, 1.95; RISE = R * math.radians(HALF)
    cuts = [0, 0.02, 0.6, 1.2, SPRING] + [SPRING + 0.075 * i for i in range(1, 14)] + [3.4, 4.2, TOP]; round_ = 480
    def open_(a, zz):
        for c in ARCHES:
            u = abs((a - c + 180) % 360 - 180) / HALF
            if u < 1 and zz < SPRING + RISE * math.sqrt(1 - u * u): return True
        return False
    OUTSIDE = mat('outside', (0.35, 0.5, 0.2), 1, washed((0.13, 0.27, 0.07), (0.74, 0.80, 0.46), 1.5))
    def extras():
        # The edge of each arch, thick as the wall is: the wall's own is only near it.
        verts, faces, uvs = [], [], []
        for n, c in enumerate(ARCHES):
            line = [(-1, 0.0), (-1, 0.9), (-1, SPRING)] + [(-math.cos(q), SPRING + RISE * math.sin(q)) for q in [math.pi * i / 18 for i in range(1, 18)]] + [(1, SPRING), (1, 0.9), (1, 0.0)]
            o = len(verts); k = len(line)
            for i, (u, zz) in enumerate(line):
                away_ = Vector((u, (zz - SPRING) / RISE if zz > SPRING else 0)).normalized() * 0.11
                for rr, grow in ((R + 0.42, 0), (R - 0.05, 0), (R - 0.05, 1), (R + 0.05, 1)): verts.append((*polar(c + (u * HALF) + grow * math.degrees(away_.x / R), rr), zz + grow * away_.y))
            for i in range(k - 1):
                for j in range(3):
                    # Each of its sides looks out of the wall: its light is worked out on that one.
                    f = (o + i * 4 + j, o + (i + 1) * 4 + j, o + (i + 1) * 4 + j + 1, o + i * 4 + j + 1); w = [(q, p) for p, q in ((i / k, (n + j / 3) / 4), ((i + 1) / k, (n + j / 3) / 4), ((i + 1) / k, (n + (j + 1) / 3) / 4), (i / k, (n + (j + 1) / 3) / 4))]
                    faces.append(f[::-1]); uvs.append(w[::-1])
        add(verts, faces, uvs, LIME, SPARE_EDGE)
        verts, faces, uvs = [], [], []  # what is outside
        for a0, a1 in ((-14, 68), (112, 144)):
            o = len(verts); n = 24
            for i in range(n + 1):
                for zz in (0.0, 1.7, 3.4): verts.append((*polar(a0 + (a1 - a0) * i / n, 6.85), zz))
            for i in range(n):
                for j in (0, 1): faces.append((o + i * 3 + j, o + i * 3 + 3 + j, o + i * 3 + 4 + j, o + i * 3 + 1 + j)); w0 = 0 if a0 < 0 else 0.72; w = 0.72 if a0 < 0 else 0.28; uvs.append([(w0 + w * (i + q) / n, 1 - (j + p) / 2) for q, p in ((0, 0), (1, 0), (1, 1), (0, 1))])
        add(verts, faces, uvs, OUTSIDE, (1792, 512, 256, 96))
        for i, (deg, rr, high, crown) in enumerate(((39.5, 4.75, 1.75, (0.62, 0.6)), (140, 4.75, 1.9, (0.66, 0.62)), (14, 4.8, 1.5, (0.5, 0.5)))):
            tree(*polar(deg, rr), high, crown, POT, (1792, 608 + i * 138, 256, 136), 11 + i, 460, 0.125)
        for i, deg in enumerate((60, 53, 45, 33, 26, 18, 6, -4, 122, 129, 136)): leaves((*polar(deg, 6.45), 0.35 + 0.25 * (i % 3)), (0.5, 0.6), 110, 0.24, LEAF, (1024 + (i % 6) * 106, 1432 + 48 * (i // 6), 104, 46), 40 + i)
        lathe([(6.95, -0.004), (R + 0.09, -0.004)], OUTSIDE, 96, (1922, 1450, 124, 80), skip=lambda a, zz: not (a < 70 or a > 345 or 112 < a < 144))
    def lights():
        # The garden's own light comes in by the arches, and lies on the floor before them.
        for i, c in enumerate(ARCHES):
            q = lamp('AREA', f'arch{i}', 62, (1.0, 0.95, 0.82), shape='RECTANGLE', size=1.7, size_y=2.4); aim(q, (*polar(c, 6.3), 1.5), (*polar(c, 2.0), 0.5)); PASSES['day'].append(q)
            q = lamp('POINT', f'leaf{i}', 24, (1.0, 0.97, 0.84), shadow_soft_size=0.3); q.location = (*polar(c, 6.25), 2.6); PASSES['day'].append(q)
        for l in PASSES['day']:
            if l.name.startswith('sun'): l.data.color = (1.0, 0.83, 0.62); l.data.energy = 6.6
            if l.name.startswith('soft'): l.data.energy = 105
            if l.name.startswith('sky'): l.data.energy = 110
        for i, c in enumerate(ARCHES): q = lamp('POINT', f'lantern{i}', 14, (1.0, 0.72, 0.42), shadow_soft_size=0.12); q.location = (*polar(c, 6.2), 1.2); PASSES['night'].append(q)

if LOOK == 'library':
    # Panels of a deep green up to where a hand reaches, plaster over them, walnut and leather, and a ring of light.
    GREEN = mat('green', (0.10, 0.19, 0.17), 0.5, washed((0.095, 0.185, 0.165), (0.125, 0.225, 0.20), 3)); CREAM = mat('cream', (0.80, 0.74, 0.65), 0.9, washed((0.77, 0.71, 0.62), (0.83, 0.78, 0.70)))
    WALNUT = mat('walnut', (0.2, 0.1, 0.06), 0.35, stained((0.115, 0.058, 0.032), (0.27, 0.15, 0.085))); BRASS = mat('brass', (0.62, 0.42, 0.17), 0.3)
    TOP_M, RIM_M, BASE_M = WALNUT, BRASS, mat('black', (0.05, 0.045, 0.045), 0.4); ROOF_M = CREAM; FRAME = mat('walnut2', (0.19, 0.105, 0.062), 0.45)
    CLOTH = mat('leather', (0.36, 0.15, 0.065), 0.45, washed((0.31, 0.125, 0.052), (0.42, 0.185, 0.085), 7)); METAL = BRASS; TUB = dict(back=0.86, arm=0.22, half=112)
    drum = [(0.50, z - t), (0.16, z - t - 0.10), (0.13, 0.40), (0.16, 0.14), (0.70, 0.05), (0.74, 0.0)]; carved = None
    def parquet(t_, p):
        tiled((0.20, 0.115, 0.068), (0.29, 0.175, 0.105), (0.10, 0.055, 0.035), (0.85, 0.12, 0.004), 0.7)(t_, p)
        n, l = t_.nodes, t_.links; was = p.inputs['Base Color'].links[0].from_socket; co = n.new('ShaderNodeTexCoord'); far = n.new('ShaderNodeVectorMath'); far.operation = 'LENGTH'; l.new(co.outputs['Object'], far.inputs[0])
        rug = n.new('ShaderNodeValToRGB'); e = rug.color_ramp; e.interpolation = 'CONSTANT'; e.elements[0].color = (0.62, 0.52, 0.40, 1); e.elements[1].position = 0.80; e.elements[1].color = (0.36, 0.15, 0.09, 1)
        for q, c in ((0.86, (0.62, 0.52, 0.40, 1)), (0.96, (0.36, 0.15, 0.09, 1))): k = e.elements.new(q); k.color = c
        by = n.new('ShaderNodeMath'); by.operation = 'DIVIDE'; by.inputs[1].default_value = 3.0; l.new(far.outputs['Value'], by.inputs[0]); l.new(by.outputs[0], rug.inputs[0])
        in_ = n.new('ShaderNodeMath'); in_.operation = 'LESS_THAN'; in_.inputs[1].default_value = 3.0; l.new(far.outputs['Value'], in_.inputs[0]); m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; l.new(in_.outputs[0], m.inputs['Factor']); l.new(was, m.inputs['A']); l.new(rug.outputs[0], m.inputs['B']); l.new(m.outputs['Result'], p.inputs['Base Color'])
    FLOOR = mat('parquet', (0.25, 0.15, 0.09), 0.4, parquet); RAIL = 2.6  # under the app's own bar from any seat, all the way round
    def two(t_, p):
        n, l = t_.nodes, t_.links; co = n.new('ShaderNodeTexCoord'); s_ = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Object'], s_.inputs[0]); up = n.new('ShaderNodeMath'); up.operation = 'GREATER_THAN'; up.inputs[1].default_value = RAIL; l.new(s_.outputs['Z'], up.inputs[0])
        m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.inputs['A'].default_value = (0.105, 0.20, 0.178, 1); m.inputs['B'].default_value = (0.80, 0.745, 0.66, 1); l.new(up.outputs[0], m.inputs['Factor']); l.new(m.outputs['Result'], p.inputs['Base Color'])
    WALL_M = mat('two', (0.5, 0.5, 0.5), 0.6, two); BAYS = 40; round_ = BAYS * 14
    cuts = [0, 0.17, 0.18, 0.34, 0.36, 0.98, 1.0, 1.10, 1.12, 2.40, 2.42, 2.55, 2.56, 2.62, 2.63, 3.4, TOP]
    def walls(rr, zz, a):
        # Two rows of panels, let in; a skirting and a rail stand out.
        if zz < 0.175 or 2.555 < zz < 2.625: return rr - 0.035
        if zz > 2.6: return rr + D
        u = abs((a / TAU * BAYS) % 1 - 0.5) * 2; let = u < 0.80 and (0.35 < zz < 0.99 or 1.11 < zz < 2.41); return rr + (0.045 if let else 0)
    def extras():
        lathe([(0.93 + 0.022 * math.cos(q), 3.02 + 0.03 * math.sin(q)) for q in [TAU * i / 8 for i in range(9)]], BRASS, 64, (1792, 512, 256, 60))
        boxes([((*polar(q, 0.93), 3.9), (0.008, 0.008, 1.75)) for q in (90, 210, 330)], BRASS, (1792, 576, 40, 80), lambda p: (p[0] / 2 + 0.5, (4.8 - p[2]) / 1.9))
        X = 5.0; face = lambda p: ((p[1] - 0.6) / 3.3 + 0.5, 0.5 - (p[2] - 1.55) / 3.0); spare = (1792, 660, 256, 232)
        boxes([((X, 0.6, 0.12 + i * 0.58), (0.34, 3.2, 0.045)) for i in range(6)] + [((X, 0.6 + k * 1.6, 1.57), (0.34, 0.05, 2.95)) for k in (-1, 0, 1)], FRAME, spare, face); more = [[] for _ in SPINES]
        for i in range(5):
            y = -0.96
            while y < 2.1:
                w = rng.uniform(0.045, 0.09)
                if rng.random() < 0.88 and abs(y + w / 2 - 0.6) > 0.09: h = rng.uniform(0.33, 0.48); more[rng.integers(5)].append(((X - 0.02, y + w / 2, 0.145 + i * 0.58 + h / 2), (0.24, w * 0.94, h)))
                y += w
        for m_, b_ in zip(SPINES, more): boxes(b_, m_, spare, face)
    for i, c in enumerate([(0.62, 0.53, 0.40), (0.33, 0.12, 0.08), (0.12, 0.22, 0.20), (0.50, 0.33, 0.17), (0.20, 0.17, 0.22)]): SPINES[i].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1)
    def lights():
        for i in range(12): q = lamp('AREA', f'ring{i}', 9, (1.0, 0.80, 0.56), shape='DISK', size=0.16); at = (*polar(i * 30, 0.93), 2.97); aim(q, at, (at[0] * 1.4, at[1] * 1.4, 0)); PASSES['night'].append(q)
        for i, (x, y) in enumerate(((-4.7, 0.2), (4.6, 0.6), (-1.9, 4.75), (1.9, 4.75))): q = lamp('AREA', f'shelf{i}', 16, (1.0, 0.76, 0.48), shape='DISK', size=0.3); aim(q, (x, y, 3.35), (x * 1.12, y * 1.06, 1.0)); PASSES['night'].append(q)
        for l in PASSES['day']:
            if l.name.startswith('soft'): l.data.energy = 330
