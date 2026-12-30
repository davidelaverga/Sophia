# The solid room as the app loads it: python tools/room-set/pack.py <dir> <dest> <look> [wall].  `wall`: only its wall, in a
# picture of its own three times as fine, from what solid.py made of it with `wall`. Four pictures: what each thing is made of,
# the day, the lamps and Sophia's light, as light and to a gamma of 2.2; and its shape, twelve bytes for each point, in text
# a build can carry: first the building, then its table, then its chairs, and last its ceiling, so that one can have the table
# of one room and the chairs of another.
# `as=early`: only the day, by another sun (solid.py, `sun=`), under that name.
import sys, os, base64, numpy as np
from PIL import Image
SRC, DEST = sys.argv[1], os.path.join(sys.argv[2], 'solid', sys.argv[3]); os.makedirs(DEST, exist_ok=True)
load = lambda n: np.load(f'{SRC}/{n}.npy').astype(np.float32)
def blur(a, s):
    k = np.exp(-0.5 * (np.arange(-3, 4) / s) ** 2); k /= k.sum()
    for ax in (0, 1): a = sum(np.roll(a, i - 3, ax) * w for i, w in enumerate(k))
    return a
made = load('made'); there = (made.sum(2) > 0).astype(np.float32)[..., None]
def calm(a, s):
    """Without its grain, and never across from one thing to another."""
    return blur(a * there, s) / np.maximum(blur(there, s), 1e-3) * there
def spread(a):
    """On past the edge of each thing, so that nothing dark comes in from between them."""
    w = there.copy(); out = a.copy()
    for _ in range(8):
        n = blur(w, 1.2); f = blur(out * w, 1.2) / np.maximum(n, 1e-6); new = (w == 0) & (n > 1e-3); out = np.where(new, f, out); w = np.where(new, 1, w)
    return out
rng = np.random.default_rng(7)
DAY = {'garden': 0.6}.get(sys.argv[3], 0.5)  # how much of the day comes in: the garden has more of it
def lit(name):
    """What is written on the board is read on it at any hour: it is as light as paper."""
    a = load(name).copy(); a[256:382, 1792:] *= {'day': 1.3, 'night': 1.45}.get(name, 1); return a
enc = lambda c, m: (np.clip(c / m, 0, 1) ** (1 / 2.2) * 255 + rng.random(c.shape[:2] + (1,)) - 0.5).clip(0, 255).round().astype(np.uint8)
AS = next((a[3:] for a in sys.argv[4:] if a.startswith('as=')), None)
if AS:
    if 'wall' in sys.argv[4:]: a, name = spread(calm(load('day') * DAY, 1.6)), 'wall-day'
    else:
        a = load('day').copy(); k = a.shape[0] / 2048; a[int(256 * k):int(382 * k), int(1792 * k):] *= 1.3; a, name = spread(calm(a * DAY, 0.8)), 'day'
    Image.fromarray(enc(a, 3.2)).save(f'{DEST}/{name}-{AS}.webp', quality=84, method=6); print(name, AS, os.path.getsize(f'{DEST}/{name}-{AS}.webp') // 1024); sys.exit(0)
if 'wall' in sys.argv[4:]:
    Image.fromarray(enc(spread(made), 1)).save(f'{DEST}/wall-made.webp', quality=84, method=6)
    Image.fromarray(enc(spread(calm(load('day') * DAY, 1.6)), 3.2)).save(f'{DEST}/wall-day.webp', quality=84, method=6)
    print({f: os.path.getsize(f'{DEST}/{f}') // 1024 for f in sorted(os.listdir(DEST))}); sys.exit(0)
half = lambda a: Image.fromarray(a).resize((1024, 1024), Image.BOX)
grey = lambda a: a @ np.array([0.3, 0.55, 0.15], np.float32)[:, None]
Image.fromarray(enc(spread(made), 1)).save(f'{DEST}/made.webp', quality=88, method=6)
Image.fromarray(enc(spread(calm(lit('day') * DAY, 0.8)), 3.2)).save(f'{DEST}/day.webp', quality=88, method=6)
for n, m, k in (('night', 1.4, 'night'), ('hers', 1.4, 'her')):
    im = enc(spread(calm(grey(lit(k)), 1.8)), m); half(np.repeat(im, 3, 2)).save(f'{DEST}/{n}.webp', quality=88, method=6)
z = np.load(f'{SRC}/shape.npz'); at, uv, index, late = z['at'], z['uv'], z['index'], int(z['late'])
uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1)  # a page's pictures begin at the top
FAR = 7.0; q = np.zeros((len(at), 6), np.uint16); q[:, :3] = ((at.clip(-FAR, FAR) + FAR) / (2 * FAR) * 65535).round(); q[:, 3:5] = (uv.clip(0, 1) * 65535).round()
assert len(at) < 65536
# Which part each face is of, by where in the picture it is: the rooms share out theirs alike (meeting.py).
mid = uv[index.reshape(-1, 3)].mean(1) * 2048; part = np.zeros(len(mid), int)
part[(mid[:, 0] < 1024) & (mid[:, 1] > 256) & (mid[:, 1] < 1536)] = 1; part[mid[:, 1] > 1536] = 2
part[late // 3:] = 3; index = index.reshape(-1, 3)[np.argsort(part, kind='stable')].reshape(-1); ends = np.cumsum(np.bincount(part, minlength=4)) * 3
raw = np.array([len(at), *ends], np.uint32).tobytes() + q.tobytes() + index.astype(np.uint16).tobytes()
open(f'{DEST}/shape.txt', 'w').write(base64.b64encode(raw).decode()); print({f: os.path.getsize(f'{DEST}/{f}') // 1024 for f in sorted(os.listdir(DEST))}, len(index) // 3, 'triangles')
