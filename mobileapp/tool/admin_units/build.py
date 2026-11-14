"""Build mobileapp/assets/admin_units/uganda_admin_units.json.gz.

Inputs (downloaded by hand, see assets/admin_units/README.md):
  codab.xlsx  - OCHA COD-AB Uganda (UBOS), CC BY-IGO: district, county, sub county
  PARISHES_2016_UTM_36N.dbf - UBOS boundaries as of 17-08-2018, CC0: parishes

Usage: python3 -I build.py <scripts dir> <inputs dir> <output .json.gz> <app districts .dart>
"""
import collections
import gzip
import json
import re
import sys

sys.path.insert(0, sys.argv[1])
import dbf  # noqa: E402
import xlsx  # noqa: E402

base, out, app_districts = sys.argv[2], sys.argv[3], sys.argv[4]

# Names the app already uses, where COD-AB spells them differently.
DISTRICT_ALIASES = {'SSEMBABULE': 'SEMBABULE'}
SUFFIXES = ('TOWN COUNCIL', 'MUNICIPALITY', 'MUNICIPAL COUNCIL', 'DIVISION',
            'COUNTY', 'CITY', 'DISTRICT', 'SUB COUNTY', 'SUBCOUNTY', 'TC')


def clean(name):
    return re.sub(r'\s+', ' ', name).strip().upper()


def norm(name):
    return re.sub(r'[^A-Z0-9 ]', ' ', clean(name)).split()


def key(name):
    return ' '.join(norm(name))


def core(name):
    text = key(name)
    changed = True
    while changed:
        changed = False
        for suffix in SUFFIXES:
            if text.endswith(' ' + suffix):
                text = text[: -len(suffix) - 1]
                changed = True
    return text


def table(rows):
    head = rows[0]
    return [dict(zip(head, row)) for row in rows[1:]]


sheets = xlsx.sheets(base + '/codab.xlsx')
subcounties = table(sheets['uga_admin4'])
counties = table(sheets['uga_admin3'])
districts = table(sheets['uga_admin2'])

tree = collections.OrderedDict()  # district -> county -> subcounty -> [parishes]
for row in sorted(districts, key=lambda r: r['adm2_name'].upper()):
    name = clean(row['adm2_name'])
    tree[DISTRICT_ALIASES.get(name, name)] = collections.OrderedDict()
county_district = {}
for row in counties:
    d = clean(row['adm2_name'])
    county_district[row['adm3_pcode']] = DISTRICT_ALIASES.get(d, d)
by_sub = collections.defaultdict(list)
by_sub_core = collections.defaultdict(list)
for row in sorted(subcounties, key=lambda r: (r['adm3_name'].upper(), r['adm4_name'].upper())):
    d = county_district[row['adm3_pcode']]
    c, s = clean(row['adm3_name']), clean(row['adm4_name'])
    if d == 'KAMPALA':
        # Kampala has one "county" (KCCA) whose units are the five divisions.
        # People write the division as the county, so the division becomes
        # the county and its only sub county.
        c, s = s, core(s)
    tree[d].setdefault(c, collections.OrderedDict())[s] = []
    entry = (d, c, s)
    by_sub[key(s)].append(entry)
    by_sub_core[core(s)].append(entry)

_, parishes = dbf.read(base + '/dbf/PARISHES_2016_UTM_36N.dbf')
matched = unmatched = 0
for p in parishes:
    d16, c16, s16, name = p['DName2016'], p['CName2016'], p['SName2016'], clean(p['PName2016'])
    if not name:
        continue
    found = None
    for index, k in ((by_sub, key(s16)), (by_sub_core, core(s16))):
        cands = index.get(k, [])
        if len(cands) > 1:
            narrowed = [x for x in cands if core(x[1]) == core(c16)]
            cands = narrowed or cands
        if len(cands) > 1:
            cands = [x for x in cands if x[0] == clean(d16)]
        if len(cands) == 1:
            found = cands[0]
            break
    if found is None:
        unmatched += 1
        continue
    matched += 1
    d, c, s = found
    bucket = tree[d][c][s]
    if name not in bucket:
        bucket.append(name)

app = re.findall(r"'([A-Z\- ]+)'", open(app_districts).read())
missing = sorted(set(app) - set(tree))
payload = {
    'v': 1,
    't': [
        [d, [[c, [[s, sorted(ps)] for s, ps in subs.items()]] for c, subs in cs.items()]]
        for d, cs in tree.items()
    ],
}
raw = json.dumps(payload, separators=(',', ':'), ensure_ascii=True).encode()
with gzip.GzipFile(out, 'wb', mtime=0) as fh:
    fh.write(raw)
print('districts', len(tree), 'counties', sum(len(x) for x in tree.values()),
      'subcounties', sum(len(s) for x in tree.values() for s in x.values()))
print('parishes matched', matched, 'unmatched', unmatched)
print('app districts with no tree:', missing)
print('raw bytes', len(raw))
