import re
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}


def col_index(ref):
    letters = re.match(r'[A-Z]+', ref).group()
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n - 1


def sheets(path):
    z = zipfile.ZipFile(path)
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        root = ET.fromstring(z.read('xl/sharedStrings.xml'))
        for si in root.findall('m:si', NS):
            shared.append(''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])))
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    names = [s.get('name') for s in wb.find('m:sheets', NS)]
    out = {}
    for i, name in enumerate(names, 1):
        root = ET.fromstring(z.read(f'xl/worksheets/sheet{i}.xml'))
        rows = []
        for row in root.iter('{%s}row' % NS['m']):
            vals = {}
            for c in row.findall('m:c', NS):
                v = c.find('m:v', NS)
                t = c.get('t')
                if t == 'inlineStr':
                    text = ''.join(x.text or '' for x in c.iter('{%s}t' % NS['m']))
                elif v is None:
                    text = ''
                elif t == 's':
                    text = shared[int(v.text)]
                else:
                    text = v.text
                vals[col_index(c.get('r'))] = text
            if vals:
                rows.append([vals.get(j, '') for j in range(max(vals) + 1)])
        out[name] = rows
    return out


if __name__ == '__main__':
    for name, rows in sheets(sys.argv[1]).items():
        print('==', name, len(rows))
        for r in rows[:3]:
            print(r)
