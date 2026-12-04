"""Convertit un maillage JSON (verts en mm, tris) en fichier binaire compact .bin :
positions quantifiées sur 16 bits dans la boîte de chaque pièce (précision < 0,1 mm), indices 16 bits.
Format : [u32 longueur de l'en-tête][en-tête JSON][données alignées sur 4 octets].
Usage : python tools/convert_mesh.py maillage.json assets/mesh/wing_jig.bin (le maillage JSON source, en mm, n'est pas publié)"""
import json, struct, sys, gzip

def convert(src, dst):
    parts = json.load(open(src))
    head, blobs, off = [], [], 0
    for p in parts:
        v = [[c / 1000.0 for c in row] for row in p['verts']] if 'verts' in p else None
        flat = [x for row in v for x in row]
        tris = [i for t in p['tris'] for i in t]
        mn = [min(flat[k::3]) for k in range(3)]; mx = [max(flat[k::3]) for k in range(3)]
        ext = [max(mx[k] - mn[k], 1e-9) for k in range(3)]
        q = []
        for i in range(0, len(flat), 3):
            for k in range(3):
                q.append(round((flat[i + k] - mn[k]) / ext[k] * 65535))
        pos = struct.pack('<%dH' % len(q), *q)
        idx = struct.pack('<%dH' % len(tris), *tris)
        pad = lambda b: b + b'\0' * (-len(b) % 4)
        pos, idx = pad(pos), pad(idx)
        head.append({'n': p['name'], 'c': p['color'], 'nv': len(v), 'ni': len(tris), 'mn': mn, 'ext': ext, 'po': off, 'io': off + len(pos)})
        blobs += [pos, idx]; off += len(pos) + len(idx)
    h = json.dumps(head, separators=(',', ':')).encode()
    h += b' ' * (-(len(h)) % 4)
    raw = struct.pack('<I', len(h)) + h + b''.join(blobs)
    open(dst, 'wb').write(gzip.compress(raw, 9, mtime=0))
    print(dst, len(raw), '->', len(gzip.compress(raw, 9)))

if __name__ == '__main__':
    convert(sys.argv[1], sys.argv[2])
