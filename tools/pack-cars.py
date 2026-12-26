"""Turn the .glb of the fire engine into assets/cars/t-fire.bin. Every other car comes from
pack-real.py, which reads its .glb files with the reader below.

    python -I tools/pack-cars.py <folder with the .glb files>

File layout (read by loadModel in src/render/vehicles.js): uint32 header length,
JSON header, then for all vertices int16 xyz_ (1/8 unit), int8 normal xyz_,
uint8 linear colour rgb_, then uint16/uint32 indices. Nose points to +z, wheels
stand on y = 0. Groups: 0 paint, 1 trim (vertex colour), 2 tail lights,
3 headlights, 4 glass.
Where each .glb comes from is listed in assets/CREDITS.txt.
"""
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets', 'cars')
DT = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


class Glb:
    def __init__(self, path):
        b = open(path, 'rb').read()
        n = struct.unpack('<I', b[12:16])[0]
        self.j = json.loads(b[20:20 + n])
        self.bin = b[28 + n:]

    def acc(self, i):
        a = self.j['accessors'][i]
        v = self.j['bufferViews'][a['bufferView']]
        t = np.dtype(DT[a['componentType']])
        c = NC[a['type']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        st = v.get('byteStride') or t.itemsize * c
        raw = np.frombuffer(self.bin, 'u1', count=st * (a['count'] - 1) + t.itemsize * c, offset=o)
        idx = np.arange(a['count'])[:, None] * st + np.arange(t.itemsize * c)
        out = raw[idx].reshape(-1).view(t).reshape(a['count'], c)
        return out / np.iinfo(t).max if a.get('normalized') else out

    def image(self, tex):
        im = self.j['images'][self.j['textures'][tex]['source']]
        v = self.j['bufferViews'][im['bufferView']]
        o = v.get('byteOffset', 0)
        return np.asarray(Image.open(io.BytesIO(self.bin[o:o + v['byteLength']])).convert('RGB')) / 255

    def prims(self):
        """Yield (node name, material name, positions, normals, colours, triangles) in world space."""
        j = self.j

        def walk(i, M, name):
            n = j['nodes'][i]
            if 'matrix' in n:
                L = np.array(n['matrix']).reshape(4, 4).T
            else:
                x, y, z, w = n.get('rotation', [0, 0, 0, 1])
                R = np.array([
                    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
                L = np.eye(4)
                L[:3, :3] = R * np.array(n.get('scale', [1, 1, 1]))
                L[:3, 3] = n.get('translation', [0, 0, 0])
            M = M @ L
            name = n.get('name') or name
            if 'mesh' in n:
                for p in j['meshes'][n['mesh']]['primitives']:
                    P = self.acc(p['attributes']['POSITION']).astype(float)
                    N = self.acc(p['attributes']['NORMAL']).astype(float) if 'NORMAL' in p['attributes'] else np.zeros_like(P)
                    T = (self.acc(p['indices'])[:, 0] if 'indices' in p else np.arange(len(P))).astype(int).reshape(-1, 3)
                    m = j['materials'][p['material']] if 'material' in p else {}
                    pbr = m.get('pbrMetallicRoughness', {})
                    C = np.tile(np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3], float), (len(P), 1))
                    if 'baseColorTexture' in pbr and 'TEXCOORD_0' in p['attributes']:
                        X = self.image(pbr['baseColorTexture']['index'])
                        uv = self.acc(p['attributes']['TEXCOORD_0']) % 1
                        mid = uv[T].mean(1)          # one colour per triangle, taken at its middle
                        px = X[(mid[:, 1] * (X.shape[0] - 1)).astype(int), (mid[:, 0] * (X.shape[1] - 1)).astype(int)] ** 2.2
                        P, N, C, T = P[T].reshape(-1, 3), N[T].reshape(-1, 3), np.repeat(px, 3, 0), np.arange(T.size).reshape(-1, 3)
                    Nw = N @ np.linalg.inv(M[:3, :3])
                    Nw /= np.linalg.norm(Nw, axis=1, keepdims=True) + 1e-9
                    if np.linalg.det(M[:3, :3]) < 0:
                        T = T[:, ::-1]
                    yield name, m.get('name', ''), P @ M[:3, :3].T + M[:3, 3], Nw, C, T
            for c in n.get('children', []):
                yield from walk(c, M, name)

        for r in j['scenes'][j.get('scene', 0)]['nodes']:
            yield from walk(r, np.eye(4), '')


# A "part" is (positions, normals, colours, triangles).

def crease(P, C, T, deg=38):
    """Smooth normals across edges flatter than `deg`: low-poly bodies read as pressed metal."""
    tri = P[T]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    ar = np.linalg.norm(fn, axis=1)
    ok = ar > 1e-9
    T, fn, un = T[ok], fn[ok], fn[ok] / ar[ok, None]
    key = np.unique(np.round(P / (np.ptp(P, 0).max() * 2e-4)).astype(int), axis=0, return_inverse=True)[1].reshape(-1)[T]
    at = {}
    for f, t in enumerate(key):
        for v in t:
            at.setdefault(v, []).append(f)
    cos = np.cos(np.radians(deg))
    out = np.zeros((len(T), 3, 3))
    for f, t in enumerate(key):
        for k, v in enumerate(t):
            fs = np.array(at[v])
            s = fn[fs[un[fs] @ un[f] > cos]].sum(0)
            out[f, k] = s / (np.linalg.norm(s) + 1e-9)
    return P[T].reshape(-1, 3), out.reshape(-1, 3), C[T].reshape(-1, 3), np.arange(T.size).reshape(-1, 3)


def weld(P, N, C, T):
    q = np.concatenate([np.round(P, 3), np.round(N, 2), np.round(C, 3)], 1)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    return P[first], N[first], C[first], inv.reshape(-1)[T]


def join(ps):
    off = np.cumsum([0] + [len(p[0]) for p in ps])
    return tuple(np.concatenate([p[k] for p in ps]) for k in range(3)) + (np.concatenate([p[3] + o for p, o in zip(ps, off)]),)


def write(name, body, wheels=()):
    """body: {group: part}; wheels: [(part, {x, y, z, r, front})]"""
    parts, vo, io_ = [], 0, 0

    def put(p):
        nonlocal vo, io_
        parts.append((p[0], p[1], p[2], p[3].reshape(-1) + vo))
        vo += len(p[0])
        io_ += p[3].size
        return io_ - p[3].size, p[3].size

    groups = [[*put(body[g]), g] for g in sorted(body)]
    hdr = dict(body=dict(start=0, count=io_, groups=groups), wheels=[])
    for p, m in wheels:
        s, c = put(p)
        hdr['wheels'].append(dict(start=s, count=c, **m))
    P, N, C, I = (np.concatenate([p[k] for p in parts]) for k in range(4))
    hdr.update(verts=len(P), idx=len(I), wide=len(P) > 65535)

    def pad(a, t):
        return np.concatenate([a, np.zeros((len(a), 1))], 1).astype(t).tobytes()

    h = json.dumps(hdr, separators=(',', ':')).encode()
    h += b' ' * (-(4 + len(h)) % 8)
    data = (struct.pack('<I', len(h)) + h + pad(np.round(P * 8), '<i2') + pad(np.round(N * 127), 'i1')
            + pad(np.clip(np.round(C * 255), 0, 255), 'u1') + I.astype('<u4' if hdr['wide'] else '<u2').tobytes())
    open(os.path.join(OUT, name + '.bin'), 'wb').write(data)
    print(name, 'verts', len(P), 'tris', len(I) // 3, 'KB', len(data) // 1024, 'size', np.ptp(P, 0).round(), 'groups', [(g, c // 3) for _, c, g in groups])


def turn(P):
    return P * [-1, 1, -1]      # half a turn about y


def add_lamps(parts, width, length, y):
    for sx in (-1, 1):
        x0, x1 = sorted((sx * width * .30, sx * width * .46))
        q = np.array([[x0, y, -length / 2 - 8], [x1, y, -length / 2 - 8], [x1, y + 150, -length / 2 - 8], [x0, y + 150, -length / 2 - 8]])
        lamp = (q, q * 0, q * 0 + 1, np.array([[0, 2, 1], [0, 3, 2]]))
        parts[2] = join([parts[2], lamp]) if 2 in parts else lamp


def traffic(src, name, length, width, groups, sideways=False, split=None, lamps=None, flip=False):
    """An ordinary vehicle as one body. groups: material name -> group; `split` sorts atlas-coloured triangles;
    `sideways`: the nose points to -x; `lamps`: height of tail lamps to add where the model has none."""
    raw = {}
    for _, mat, P, N, C, T in Glb(src).prims():
        if sideways:
            P, N = P[:, [2, 1, 0]] * [1, 1, -1], N[:, [2, 1, 0]] * [1, 1, -1]
        if flip:
            P, N = turn(P), turn(N)
        raw.setdefault(groups.get(mat, 1), []).append((P, N, C, T))
    parts = {g: join(ps) for g, ps in raw.items()}
    A = np.concatenate([p[0] for p in parts.values()])
    lo, hi = A.min(0), A.max(0)
    s = length / (hi[2] - lo[2])
    k = np.array([width / (hi[0] - lo[0]), s, s])
    o = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    parts = {g: ((p[0] - o) * k, *p[1:]) for g, p in parts.items()}
    if split:
        P, N, C, T = parts[1]
        g = split(C[T[:, 0]], P[T].mean(1))
        for v in np.unique(g).tolist():
            q = (P, N, C, T[g == v])
            parts[v] = join([parts[v], q]) if v != 1 and v in parts else q
    if lamps:
        add_lamps(parts, width, length, lamps)
    write(name, {g: weld(*crease(p[0], p[2], p[3])) for g, p in parts.items()})


if __name__ == '__main__':
    traffic(os.path.join(sys.argv[1], 'P4XkeNmBLj.glb'), 't-fire', 4400, 1450, {'firetruck_main_colour': 0, 'firetruck_windows': 4, 'firetruck_red_light': 2, 'firetruck_light': 3})
