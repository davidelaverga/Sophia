"""Joins an edit to the original. Outside the area every pixel is the original's. Inside, the edit's small overall
colour drift is estimated from pixels that did not really change, removed, and only what changed is taken over."""
import sys, json
import numpy as np
from PIL import Image, ImageFilter


before, after, rects, out = sys.argv[1:]
b = np.asarray(Image.open(before).convert('RGB')).astype(np.float32)
a = np.asarray(Image.open(after).convert('RGB')).astype(np.float32)
H, W = b.shape[:2]
m = np.zeros((H, W), np.uint8)
for x0, y0, x1, y1 in json.loads(rects): m[y0:y1, x0:x1] = 255
d = np.abs(a - b).max(axis=2)
calm = np.asarray(Image.fromarray((d <= 14).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(9))) > 0
# drift: average of (edit - original) over calm pixels nearby, on a coarse grid spread outwards
g = 32
hh, ww = H // g, W // g
cnt = calm.reshape(hh, g, ww, g).sum((1, 3)).astype(np.float64)
s = ((a - b) * calm[..., None]).reshape(hh, g, ww, g, 3).sum((1, 3)).astype(np.float64)
yy, xx = np.mgrid[0:hh, 0:ww]
drift = np.zeros((hh, ww, 3))
for y in range(hh):
    for x in range(ww):
        k = cnt * np.exp(-((yy - y) ** 2 + (xx - x) ** 2) / (2 * 2.5 ** 2)) + 1e-9
        kk = np.exp(-((yy - y) ** 2 + (xx - x) ** 2) / (2 * 2.5 ** 2))
        drift[y, x] = (s * kk[..., None]).sum((0, 1)) / k.sum()
drift = np.dstack([np.asarray(Image.fromarray(drift[..., c].astype(np.float32)).resize((W, H), Image.BICUBIC)) for c in range(3)])
fixed = np.clip(a - drift, 0, 255)
ch = Image.fromarray(((d > 14) & (m > 0)).astype(np.uint8) * 255).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.BoxBlur(7))
w = (np.minimum(np.asarray(ch), m) / 255.0)[..., None]
j = (b * (1 - w) + fixed * w).round().astype(np.uint8)
Image.fromarray(j).save(out)
print(out.split('/')[-1], 'outside changed:', int((j != b.astype(np.uint8)).any(axis=2)[m == 0].sum()))
