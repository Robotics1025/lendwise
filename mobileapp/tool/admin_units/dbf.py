import struct
import sys


def read(path):
    with open(path, 'rb') as f:
        h = f.read(32)
        n, hl, rl = struct.unpack('<4xIHH20x', h)
        fields = []
        while True:
            d = f.read(32)
            if d[0] == 0x0D:
                break
            name = d[:11].split(b'\0')[0].decode()
            fields.append((name, chr(d[11]), d[16]))
        f.seek(hl)
        rows = []
        for _ in range(n):
            r = f.read(rl)
            if r[0:1] == b'*':
                continue
            pos = 1
            row = {}
            for name, _typ, ln in fields:
                row[name] = r[pos:pos + ln].decode('utf-8', 'replace').strip()
                pos += ln
            rows.append(row)
    return fields, rows


if __name__ == '__main__':
    for p in sys.argv[1:]:
        fl, rows = read(p)
        print('==', p, len(rows))
        print(fl)
        for r in rows[:3]:
            print(r)
