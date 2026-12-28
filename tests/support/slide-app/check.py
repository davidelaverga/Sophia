"""Read back the actual downloaded bytes and each visual change without importing the renderer."""
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

out, source = map(Path, sys.argv[1:])
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
original = source/'candidate.pptx'
assert sha(original) == '68d814767ad6b29c903f1d6d417ba08f9d48bc001b78b834b7d5dd29fcf3c806'
proof = json.loads((out/'proof.json').read_text())
assert len(proof['receipts']) == len(proof['bridge']) == 2
files = [out/f'return-{i}.pptx' for i in [1,2]]
for path, r, b in zip(files,proof['receipts'],proof['bridge']):
    assert sha(path) == r['sha']
    assert all(r[k]==b[k] for k in ('revision','operation','deck','parent'))
    assert r['decision']['work']=='human'
    assert b['role']=='sophia-slides-designer-v1' and b['provider']=='scripted loopback'
a,b=proof['receipts']
assert a['deck']==b['deck'] and a['revision']==b['parent'] and a['message']!=b['message']
assert a['conversation']==b['conversation'] and a['operation']!=b['operation']
def parts(p):
    with ZipFile(p) as z:
        assert not z.testzip()
        return {k:z.read(k) for k in z.namelist() if not k.endswith('/')}
before,after=map(parts,files)
assert before.keys()==after.keys()
changed=sorted(k for k in before if before[k]!=after[k])
slide='ppt/slides/slide3.xml'
assert slide in changed and set(changed)<={slide,'docProps/core.xml'}, changed
assert sum(bool(re.fullmatch('ppt/slides/slide[0-9]+.xml',k)) for k in before)==4
assert not any(k.startswith(('ppt/charts/','ppt/media/')) for k in before)
def shape(x):
    labels=[s for s in x.findall('.//{*}sp') if s.find('.//{*}cNvPr').get('name')=='window-parts.swifts-label']
    assert len(labels)==1
    assert 'SWIFTS' in ''.join(t.text or '' for t in labels[0].findall('.//{*}t'))
    return labels[0]
x,y=[ET.fromstring(parts[slide]) for parts in (before,after)]
for tree,ink in [(x,'56A9B1'),(y,'FFFFFF')]:
    colors=shape(tree).findall('.//{*}srgbClr')
    assert colors and all(c.get('val')==ink for c in colors)
    for c in colors:c.set('val','SAME')
assert ET.tostring(x)==ET.tostring(y)
print('Two downloads agree with receipts. Only slide 3 changed visually. The Swifts label changed from 56A9B1 to FFFFFF.')
print('Changed ZIP parts',changed)
print('Original museum file',sha(original))
for f in files:print(f.name,sha(f))
for version, file in enumerate(files, 1):
    assert (out/f'reopened-{version}.pptx').read_bytes() == file.read_bytes()
assert [item['status'] for item in proof['trace'] if item['action']=='adverse check']==[200,409,409,409,409]
print('Both reloaded files match. Duplicate replay and four rejection receipts verified.')
