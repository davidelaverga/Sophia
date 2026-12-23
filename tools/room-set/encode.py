# The passes as the app loads them (features/map/set/): python tools/room-set/encode.py <dir> <dest>. Light is kept as it is, to a gamma of 2.2:
# day as it is shown at noon, up to 1.6; the lamps up to 1; hers, without a colour, up to 1.2. `forms` has the table and how
# far each thing is; seat-*.webp, what of someone there is seen behind the table.
import sys, os, numpy as np
from PIL import Image
SRC, DEST = sys.argv[1], sys.argv[2]
for view, (cx, cy, cz, pitch) in {'wide': (0, -4.55, 1.80, 9.6), 'tall': (0, -5.15, 3.75, 33.2)}.items():
    if not os.path.isdir(f'{SRC}/{view}'): continue
    out = f'{DEST}/{view}'; os.makedirs(out, exist_ok=True)
    g = lambda n: np.load(f'{SRC}/{view}/{n}.npy').astype(np.float32)
    rng = np.random.default_rng(7)
    enc = lambda c, m: (np.clip(c / m, 0, 1) ** (1 / 2.2) * 255 + rng.random(c.shape[:2] + (1,)) - 0.5).clip(0, 255).round().astype(np.uint8)
    Image.fromarray(enc(g('day') * 0.5, 1.6)).save(f'{out}/day.webp', quality=93, method=6)
    Image.fromarray(enc(g('night'), 1.0)).save(f'{out}/night.webp', quality=92, method=6)
    h = g('her').mean(2, keepdims=True); Image.fromarray(np.repeat(enc(h, 1.2), 3, 2)).save(f'{out}/hers.webp', quality=92, method=6)
    half = lambda a: np.asarray(Image.fromarray(a).resize((a.shape[1] // 2, a.shape[0] // 2), Image.BOX))
    p = g('place'); a = np.radians(pitch)
    far = (p[..., 1] - cy) * np.cos(a) - (p[..., 2] - cz) * np.sin(a)
    far = np.where(far < 0.5, 11, far)
    near = np.clip(2.2 / far, 0, 1)  # how much it moves as the eye does
    t = g('table')[..., 0]
    forms = np.stack([half((t * 255).astype(np.uint8)), half((near * 255).astype(np.uint8)), np.zeros((t.shape[0] // 2, t.shape[1] // 2), np.uint8)], 2)
    Image.fromarray(forms).save(f'{out}/forms.webp', lossless=True, method=6)
    for i in range(4):
        for s in 'lr':
            m = half((g(f'seat{s}{i}')[..., 0].clip(0, 1) * 255).astype(np.uint8))
            w = np.full(m.shape + (4,), 255, np.uint8); w[..., 3] = m
            # Over the card's own top there is nobody to hide: all of it is seen.
            ys = np.where(m.max(1) > 0)[0]; w[:ys[0] + 4, :, 3] = 255 if len(ys) else 0
            Image.fromarray(w).save(f'{out}/seat-{s}{i}.webp', lossless=True, method=6, exact=False)
    print(view, {f: os.path.getsize(f'{out}/{f}') // 1024 for f in sorted(os.listdir(out))}, 'near', near.min(), near.max())
