"""Offline regression on private operator files. Supply the evidence root and Calder source JSON."""
import hashlib
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

import pypdfium2 as pdf

root, source = map(Path, sys.argv[1:])
old, new = root / 'original', root / 'candidate'
pins = {
    'marlow': ('29d7915847166817026d845d6a68ca5584b9e3601f65036414aeeb66a13064a1',
               '6e5ed8e120b4322eb7292908e5d27cfbba8bd78764f96ac6a25644a1599bda8c', {1}),
    'calder': ('68d814767ad6b29c903f1d6d417ba08f9d48bc001b78b834b7d5dd29fcf3c806',
               '74d9e501a445465e7ed2ce2dc54df885d398264b9321fdde5dec6a77a3640fbd', {3, 5}),
}


def rendered(folder, mode, name):
    path = folder / mode / (name + '.pdf')
    fonts = re.findall(rb'/BaseFont\s*/([^/< >\s]+)', path.read_bytes())
    assert fonts and any(b'Avenir' in font for font in fonts) == (mode == 'normal')
    doc = pdf.PdfDocument(path)
    text = [p.get_textpage().get_text_range().replace('\r', '') for p in doc]
    images = [p.render(scale=1280 / p.get_width()).to_pil().convert('RGB') for p in doc]
    assert all(im.size == (1280, 720) for im in images)
    return text, images


def bars(image):
    # Sample through each column's center. Allow a pixel for gridline and raster rounding.
    heights = [sum(image.getpixel((x, y)) == (86, 169, 177) for y in range(250, 475))
               for x in (250, 520, 790, 1060)]
    assert heights[1] > 0
    assert all(abs(h - heights[1] * v / totals[1]) <= 1 for h, v in zip(heights, totals, strict=True))
    return heights


facts = json.loads(source.read_text())['facts']
rows = [r['cells'] for r in facts['rows']]
names, totals, stamped, replaced = zip(*rows)
assert facts['headers'] == ['Part', 'Panes', 'Stamped', 'Replaced'] and facts['series'] == 1
assert sum(totals) == 100 and sum(replaced) == 16 and sum(totals)-sum(stamped)-sum(replaced) == 44
assert names[replaced.index(max(replaced))] == 'Branches'
shares = [100 * r / n for r, n in zip(replaced, totals)]
assert names[shares.index(max(shares))] == 'Stars' and shares[3] == 31.25 and shares[1] == 15
reader = Path(__file__).resolve().parents[1] / 'slide-readback.py'
for name, (parent, child, changed) in pins.items():
    parts = []
    for folder, expected in ((old, parent), (new, child)):
        path = folder / (name + '.pptx')
        assert hashlib.sha256(path.read_bytes()).hexdigest() == expected
        with ZipFile(path) as z:
            assert not z.testzip()
            parts.append({k: z.read(k) for k in z.namelist()})
        if name == 'calder':
            obs = json.loads(subprocess.check_output([sys.executable, '-I', str(reader)], input=path.read_bytes()))
            assert (obs['dataPage'], obs['chartPage']) == (4, 5)
            assert obs['table'] == [facts['headers']] + [list(map(str, r)) for r in rows]
            assert obs['workbook'] == [['', 'Panes']] + [r[:2] for r in rows]
            assert tuple(obs['categories']) == names and tuple(obs['values']) == totals
            chart = ET.fromstring(parts[-1]['ppt/charts/chart1.xml'])
            assert [e.text for e in chart.findall('.//{*}f')] == [
                'Sheet1!$B$1', 'Sheet1!$A$2:$A$5', 'Sheet1!$B$2:$B$5']
            assert [e.text for e in chart.findall('.//{*}t')] == ['Panes', 'Part']
            assert float(chart.find('.//{*}valAx/{*}scaling/{*}min').get('val')) == 0
    a, b = parts
    assert a.keys() == b.keys()
    assert {k for k in a if a[k] != b[k]} == {f'ppt/slides/slide{i}.xml' for i in changed}
    for mode in ['normal', 'absent'] + (['portable'] if name == 'marlow' else []):
        prior, x = rendered(old, mode, name)
        current, y = rendered(new, mode, name)
        assert len(y) == (4 if name == 'marlow' else 6)
        assert {i for i, (u, v) in enumerate(zip(x, y, strict=True), 1) if u.tobytes() != v.tobytes()} == changed
        if name == 'marlow':
            title = 'Same scene.\nAnother reading.'
            assert title in current[0]
            if mode != 'normal':
                assert title not in prior[0]
        else:
            assert 'Largest count: 6\nFOX' in current[2]
            assert 'The branches have the most panes' in current[4]
            assert '31.25%' in current[4] and '15%' in current[4]
            print('Measured pane bars', mode, bars(y[4]))
        print(name, mode, 'verified', child)
