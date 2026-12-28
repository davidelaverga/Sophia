"""Read only local experiment output from stdin. No access to its authoring inputs."""
import hashlib
import io
import json
import posixpath as path
import sys
import xml.etree.ElementTree as ET
from zipfile import ZipFile


def xml(archive, name):
    return ET.fromstring(archive.read(name))


def linked(part, element):
    directory, name = path.split(part)
    rels = xml(deck, path.join(directory, '_rels', name + '.rels'))
    key = element.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
    rel, = [r for r in rels if r.attrib['Id'] == key]
    if rel.get('TargetMode') == 'External':
        raise ValueError('external target')
    return path.normpath(path.join(directory, rel.attrib['Target'])).lstrip('/')


def text(node):
    return ''.join(t.text or '' for t in node.findall('.//{*}t'))


def cache(kind):
    points = series.findall('.//{*}' + kind + '//{*}pt')
    if [p.get('idx') for p in points] != list(map(str, range(len(points)))):
        raise ValueError('unordered or missing points')
    return [p.findtext('{*}v') for p in points]


data = sys.stdin.buffer.read()
deck = ZipFile(io.BytesIO(data))
root = 'ppt/presentation.xml'
pages = []
tables = []
charts = []
for number, entry in enumerate(xml(deck, root).findall('.//{*}sldId'), 1):
    part = linked(root, entry)
    slide = xml(deck, part)
    page = {}
    for shape in slide.findall('.//{*}sp'):
        key = shape.find('.//{*}cNvPr').get('name').split('.')[-1]
        if key in ('title', 'lead'):
            if key in page:
                raise ValueError('duplicate label')
            page[key] = '\n'.join(text(p) for p in shape.findall('./{*}txBody/{*}p'))
    rels = xml(deck, path.join(path.dirname(part), '_rels', path.basename(part) + '.rels'))
    rel, = [r for r in rels if r.get('Type').endswith('/notesSlide') and not r.get('TargetMode')]
    notes = xml(deck, path.normpath(path.join(path.dirname(part), rel.get('Target'))))
    page['notes'], = [text(s) for s in notes.findall('.//{*}sp') if s.find('.//{*}ph[@type="body"]') is not None]
    page.setdefault('lead', '')
    pages.append(page)
    for tbl in slide.findall('.//{*}tbl'):
        tables.append((number, [[text(c) for c in r.findall('{*}tc')] for r in tbl.findall('{*}tr')]))
    charts.extend((number, linked(part, c)) for c in slide.findall('.//{*}chart'))

(data_page, table), = tables
(chart_page, chart_part), = charts
chart = xml(deck, chart_part)
series, = chart.findall('.//{*}ser')
external, = chart.findall('.//{*}externalData')
book = ZipFile(io.BytesIO(deck.read(linked(chart_part, external))))
strings = [text(s) for s in xml(book, 'xl/sharedStrings.xml')]
workbook = []
for row in xml(book, 'xl/worksheets/sheet1.xml').findall('.//{*}row'):
    cells = []
    for c in row.findall('{*}c'):
        if c.get('r') != chr(65 + len(cells)) + str(len(workbook) + 1):
            raise ValueError('wrong cell address')
        value = c.findtext('{*}v')
        cells.append(strings[int(value)] if c.get('t') == 's' else float(value))
    workbook.append(cells)
json.dump(dict(sha=hashlib.sha256(data).hexdigest(), pages=pages, dataPage=data_page,
               table=table, categories=cache('cat'), values=list(map(float, cache('val'))),
               workbook=workbook, **({'chartPage':chart_page} if chart_page != data_page else {})), sys.stdout)
