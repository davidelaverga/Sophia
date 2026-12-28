"""mask: writes a PNG whose transparent part may change. compare: what moved outside the area, and a joined picture
that takes only the area from the edit (12 px soft edge inside the area), so everything outside is the original."""
import json
import sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 1536, 1024


def inside(rects):
    m = np.zeros((H, W), np.uint8)
    for x0, y0, x1, y1 in rects:
        m[y0:y1, x0:x1] = 255
    return m


if sys.argv[1] == 'mask2':  # the picture itself, see-through in the area, colours kept underneath
    m = inside(json.loads(sys.argv[3]))
    rgb = np.asarray(Image.open(sys.argv[4]).convert('RGB'))
    Image.fromarray(np.dstack([rgb, 255 - m])).save(sys.argv[2])
elif sys.argv[1] == 'markup':  # a red outline on an otherwise see-through layer
    m = inside(json.loads(sys.argv[3]))
    pad = Image.fromarray(np.pad(m, 20))
    ring = (np.asarray(pad.filter(ImageFilter.MaxFilter(5))).astype(int) - np.asarray(pad.filter(ImageFilter.MinFilter(9))))[20:-20, 20:-20] > 0
    a = np.zeros((H, W, 4), np.uint8)
    a[ring] = (230, 40, 40, 255)
    Image.fromarray(a).save(sys.argv[2])
elif sys.argv[1] == 'mask':
    m = inside(json.loads(sys.argv[3]))
    a = np.zeros((H, W, 4), np.uint8)
    a[..., 3] = 255 - m
    Image.fromarray(a).save(sys.argv[2])
else:
    before = np.asarray(Image.open(sys.argv[2]).convert('RGB')).astype(np.int16)
    img = Image.open(sys.argv[3]).convert('RGB')
    size = img.size
    after = np.asarray(img.resize((W, H)) if size != (W, H) else img).astype(np.int16)
    m = inside(json.loads(sys.argv[4]))
    d = np.abs(before - after).max(axis=2)
    out = d[m == 0]
    # soft edge that lies wholly inside the area; picture borders count as inside so the edge there stays hard
    pad = np.pad(m, 40, mode='edge')
    near = np.asarray(Image.fromarray(pad).filter(ImageFilter.MinFilter(13)).filter(ImageFilter.BoxBlur(6)))[40:-40, 40:-40]
    w = (np.minimum(near, m) / 255.0)[..., None]
    joined = (before * (1 - w) + after * w).round().astype(np.uint8)
    Image.fromarray(joined).save(sys.argv[5])
    jd = np.abs(before - joined.astype(np.int16)).max(axis=2)[m == 0]
    print(json.dumps({
        'size': list(size),
        'outsideSame': round(float((out == 0).mean() * 100), 1),
        'outsideVisible': round(float((out > 16).mean() * 100), 2),
        'outsideMean': round(float(out.mean()), 2),
        'insideVisible': round(float((d[m > 0] > 16).mean() * 100), 1),
        'joinedOutsideChanged': int((jd > 0).sum()),
    }))
