"""Turn .glb car models into the game's assets/cars/<name>.bin.

    MESHOPT_DIR=<folder with meshoptimizer> python -I tools/pack-cars.py <folder with the .glb files>

File layout (read by loadModel in src/render/vehicles.js): uint32 header length,
JSON header, then for all vertices int16 xyz_ (1/8 unit), int8 normal xyz_,
uint8 linear colour rgb_, then uint16/uint32 indices. Nose points to +z, wheels
stand on y = 0. Groups: 0 paint, 1 trim (vertex colour), 2 tail lights,
3 headlights, 4 glass. A player's car has its wheels as separate parts.
Where each .glb comes from is listed in assets/CREDITS.txt.
"""
import io
import json
import os
import struct
import subprocess
import sys
import tempfile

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


def simplify(parts, targets):
    d = tempfile.mkdtemp()
    a, b = os.path.join(d, 'a.json'), os.path.join(d, 'b.json')
    json.dump([dict(pos=p[0].ravel().tolist(), nor=p[1].ravel().tolist(), idx=p[3].ravel().tolist(), target=int(t) * 3)
               for p, t in zip(parts, targets)], open(a, 'w'))
    subprocess.run(['node', os.path.join(HERE, 'simplify.mjs'), a, b], check=True)
    out = []
    for p, r in zip(parts, json.load(open(b))):
        u, inv = np.unique(np.array(r['idx']), return_inverse=True)
        out.append((p[0][u], p[1][u], p[2][u], inv.reshape(-1, 3)))
    return out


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


def concept(src):
    """The detailed concept car: outside only, reduced from 213,000 triangles."""
    skip = ('Interior', 'Engine', 'BodyHoodInterior', 'BodyWindshieldWipers', 'License', 'BodyHoodUnder')
    budget = {0: 15000, 1: 5200, 2: 220, 3: 280, 4: 2200}
    raw, wheels = {}, []
    for name, mat, P, N, C, T in Glb(src).prims():
        if name.startswith(skip):
            continue
        if name.startswith('Wheel') or mat.startswith('Tire'):
            if 'BrakePad' not in name:
                wheels.append((mat, P, N, T))
            continue
        g = 0 if mat.startswith('Paint 1') else {'Brakelight': 2, 'Headlight': 3, 'Glass': 4}.get(mat, 1)
        col = {'Signallight': [.35, .1, .01], 'Mirror': [.5, .5, .55]}.get(mat, [.02, .02, .025] if g == 1 else [1, 1, 1])
        raw.setdefault(g, []).append((P, N, np.tile(np.array(col, float), (len(P), 1)), T))
    parts = {g: join(ps) for g, ps in raw.items()}
    if parts[3][0][:, 2].mean() < 0:        # nose must point to +z
        parts = {g: (turn(p[0]), turn(p[1]), p[2], p[3]) for g, p in parts.items()}
        wheels = [(m, turn(P), turn(N), T) for m, P, N, T in wheels]
    A = np.concatenate([p[0] for p in parts.values()])
    lo, hi = A.min(0), A.max(0)
    mid = np.array([(lo[0] + hi[0]) / 2, min(w[1][:, 1].min() for w in wheels), (lo[2] + hi[2]) / 2])
    s = 2600 / (hi[2] - lo[2])
    k = np.array([1235 / (hi[0] - lo[0]), s, s])
    gs = sorted(parts)
    body = dict(zip(gs, simplify([weld((parts[g][0] - mid) * k, *parts[g][1:]) for g in gs], [budget[g] for g in gs])))
    out = []
    for sx in (-1, 1):                       # the rear wheels stand straight; the front ones reuse them
        ps = []
        for m, P, N, T in wheels:
            c = P.mean(0)
            if np.sign(c[0]) != sx or c[2] > 0:
                continue
            col = [.012, .012, .014] if m.startswith('Tire') else {'Disc': [.1, .1, .11], 'Rim1': [.42, .43, .47]}.get(m, [.05, .05, .06])
            ps.append(((P - mid) * s, N, np.tile(np.array(col, float), (len(P), 1)), T))
        w = join(ps)
        w = simplify([weld(w[0] - (w[0].min(0) + w[0].max(0)) / 2, *w[1:])], [2300])[0]
        r = np.ptp(w[0][:, 1]) / 2
        x = sx * (1235 / 2 - np.ptp(w[0][:, 0]) / 2 - 22)
        for fr in (True, False):
            z = np.mean([((P - mid) * k)[:, 2].mean() for m, P, *_ in wheels if m.startswith('Tire') and (P[:, 2].mean() > 0) == fr])
            out.append((w, dict(x=round(x, 1), y=round(r, 1), z=round(float(z), 1), r=round(r, 1), front=fr)))
    write('concept', body, out)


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


def garage(src, name, pick, length=2600, width=1190, flip=False, height=1, wheel_tris=900, body_tris=9000, lamps=None, shut=None):
    """A garage car with four wheels of its own. pick(node, material) -> 'w' wheel, None leave out, a group,
    'lamps' (headlights in front, tail lights behind) or a colour for the trim; `flip`: the nose points to -z;
    `shut`: (node, degrees, hinge y, hinge z) closes a hood that was modelled open."""
    raw, wh = {}, []
    for node, mat, P, N, C, T in Glb(src).prims():
        g = pick(node, mat)
        if g is None:
            continue
        if shut and node == shut[0]:
            a = np.radians(shut[1])
            R, o = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]]), np.array([0, *shut[2:]])
            P, N = (P - o) @ R.T + o, N @ R.T
        if flip:
            P, N = turn(P), turn(N)
        if g == 'w':
            wh.append((P, N, C, T))
        elif g == 'lamps':
            z = P[T].mean(1)[:, 2]
            mid = (P[:, 2].min() + P[:, 2].max()) / 2
            for k, sel in ((3, z > mid), (2, z <= mid)):
                if sel.any():
                    raw.setdefault(k, []).append((P, N, C, T[sel]))
        elif isinstance(g, tuple):
            raw.setdefault(1, []).append((P, N, np.tile(np.array(g, float), (len(P), 1)), T))
        else:
            raw.setdefault(g, []).append((P, N, C, T))
    parts = {g: join(ps) for g, ps in raw.items()}
    used = np.concatenate([p[0][np.unique(p[3])] for p in parts.values()])
    W = join(wh)
    lo, hi = used.min(0), used.max(0)
    mid = np.array([(lo[0] + hi[0]) / 2, W[0][:, 1].min(), (lo[2] + hi[2]) / 2])
    s = length / (hi[2] - lo[2])
    k = np.array([width / (hi[0] - lo[0]), s * height, s])
    parts = {g: ((p[0] - mid) * k, *p[1:]) for g, p in parts.items()}
    P, N, C, T = parts[4]
    parts[4] = (P, N, C, np.concatenate([T, T[:, ::-1]]))      # some models have panes facing inwards
    if lamps:
        add_lamps(parts, width, length, lamps)
    body = {g: weld(*crease(p[0], p[2], p[3])) for g, p in parts.items()}
    total = sum(len(p[3]) for p in body.values())
    if total > body_tris:
        gs = sorted(body)
        body = dict(zip(gs, simplify([body[g] for g in gs], [max(60, len(body[g][3]) * body_tris / total) for g in gs])))
    WP, c = (W[0] - mid) * [k[0], s, s], (W[0] - mid)[W[3]].mean(1)
    out = []
    for sx in (-1, 1):
        for front in (True, False):
            sel = (np.sign(c[:, 0]) == sx) & ((c[:, 2] > 0) == front)
            w = weld(*crease(WP, W[2], W[3][sel]))
            if len(w[3]) > wheel_tris:
                w = simplify([w], [wheel_tris])[0]
            a, b = w[0].min(0), w[0].max(0)
            o = (a + b) / 2
            r = (b[1] - a[1]) / 2
            out.append(((w[0] - o, *w[1:]), dict(x=round(float(o[0]), 1), y=round(float(r), 1), z=round(float(o[2]), 1), r=round(float(r), 1), front=front)))
    write(name, body, out)


def resmooth(name):
    """The older car files: same shapes, crease-smoothed, indexed, glass split off."""
    b = open(os.path.join(OUT, name + '.bin'), 'rb').read()
    hl = struct.unpack('<I', b[:4])[0]
    h = json.loads(b[4:4 + hl])
    if 'idx' in h:
        return
    V, at = h['verts'], 4 + hl
    P = np.frombuffer(b, '<i2', V * 4, at).reshape(-1, 4)[:, :3] / 8
    C = np.frombuffer(b, 'u1', V * 4, at + V * 12).reshape(-1, 4)[:, :3] / 255

    def part(s, c):
        return weld(*crease(P[s:s + c].astype(float), C[s:s + c], np.arange(c).reshape(-1, 3)))

    body = {g: part(h['body']['start'] + s, c) for s, c, g in h['body']['groups'] if c}
    if 1 in body:                            # near-black trim above the belt line is the glasshouse
        T = body[1]
        top = max(p[0][:, 1].max() for p in body.values())
        mid = T[0][T[3]].mean(1)
        gl = (T[2][T[3][:, 0]].mean(1) < .09) & (mid[:, 1] > top * .55)
        if gl.any() and not gl.all():
            body[1], body[4] = (*T[:3], T[3][~gl]), (*T[:3], T[3][gl])
    write(name, body, [(part(w['start'], w['count']), {k: w[k] for k in ('x', 'y', 'z', 'r', 'front')}) for w in h['wheels']])


def near(c, *rgb):
    return np.abs(c - rgb).max(1) < .06


# the wedge is built from unnamed groups: these are its tyres and hubs, and its windows
WEDGE_WHEELS = {'group' + n for n in ('227849536 781553572 204903765 1904857623 437350753 274866912 1312886809 1220012367 729334323 1005955219 '
                                      '424329267 2145006746 1216388560 76365213 714428804 914838733').split()}
WEDGE_GLASS = {('group1128419807', 'mat23'), ('group988151536', 'mat23'), ('group461244471', 'mat23'), ('group1956411283', 'mat23')}


def wedge(node, mat):
    if node in WEDGE_WHEELS:
        return 'w'
    if (node, mat) in WEDGE_GLASS:
        return 4
    return {'mat2': 0, 'mat1': 0, 'mat25': 3, 'mat14': 2, 'mat8': 2}.get(mat, 1)


QUATERNIUS = {'Windows': 4, 'TailLights': 2, 'Headlights': 3}

if __name__ == '__main__':
    def f(n):
        return os.path.join(sys.argv[1], n)
    concept(f('car.glb'))
    traffic(f('t_unqqkULtRU.glb'), 't-sedan', 2600, 1180, {**QUATERNIUS, 'LightBlue': 0})
    traffic(f('t_x43lOScTpN.glb'), 't-taxi', 2650, 1180, {**QUATERNIUS, 'Yellow': 0})
    traffic(f('t_xsMtZhBkxL.glb'), 't-suv', 2650, 1240, {**QUATERNIUS, 'White': 0})
    atlas = {'Headlights': 3, 'BrakeLight': 2}
    traffic(f('t_qn4grQgHm8.glb'), 't-pickup', 2720, 1230, atlas, split=lambda c, m: np.where(near(c, .07, .26, .42), 0, np.where(near(c, .05, .05, .05) & (m[:, 1] > 560), 4, 1)))
    traffic(f('t_cXw6oiFtZ8.glb'), 't-truck', 3400, 1500, atlas, split=lambda c, m: np.where(near(c, .3, .35, .04), 0, 1))
    traffic(f('t_BbRojf2v3H.glb'), 't-van', 2750, 1280, {'bodywork': 0, 'glass': 4, 'back_lights': 2, 'front_lights': 3}, sideways=True)
    traffic(f('t_4CPpvEmrMoF.glb'), 't-bus', 4600, 1500, {}, split=lambda c, m: np.where(near(c, .86, .86, .86), 0, np.where(near(c, .53, .83, 1), 4, 1)), lamps=430)
    BLACK = (.02, .02, .025)
    garage(f('DobtD8JyoW.glb'), 'f4', lambda n, m: 'w' if n.startswith(('Rim', 'Rubber')) else {'Mat_M3Body': 0, 'Window glass': 4, 'Mat_Lights': 'lamps'}.get(m, BLACK), wheel_tris=1100)
    garage(f('dVLJ5CjB0h.glb'), 'v6t', lambda n, m: 'w' if 'Wheel' in n else {'Material.001': 0, 'Material.004': 'lamps', 'Material.006': 4}.get(m, BLACK), flip=True)
    garage(f('7tPSW5UYD20.glb'), 'ev', wedge, flip=True)
    garage(f('jxV8VZ9fYo.glb'), 'big', lambda n, m: 'w' if n.startswith('Wheel') else None if n.startswith(('Engine', 'Cables', 'Chair', 'Dash')) else {'Body': 0, 'Windows': 4, 'Headlights': 3, 'Tailights': 2}.get(m, 1), shut=('Hood', 27, .36, .78))
    garage(f('c7vlPQ8dlt.glb'), 'rot', lambda n, m: None if n in ('Cube', 'Cube.002', 'Cylinder.004') else 'w' if n.startswith('Cylinder') else None if m.startswith(('Interior', 'Plate')) else {'Body.001': 0, 'Windows': 4, 'Headlights': 3, 'Brakelights.001': 2}.get(m, 1))
    garage(f('coSYdjhglCZ.glb'), 'dsl', lambda n, m: 'w' if n.startswith('tires') else {'glass': 4, 'body': 0, 'signal': 'lamps'}.get(m, BLACK), width=1240, lamps=560, height=.84)
    traffic(f('BwwnUrWGmV.glb'), 't-police', 2650, 1200, {**QUATERNIUS, 'White': 0})
    traffic(f('a27WN4TXbwk.glb'), 't-ambulance', 3300, 1400, {'FFFFFF': 0, '80DEEA': 4}, flip=True, lamps=700)
    traffic(f('P4XkeNmBLj.glb'), 't-fire', 4400, 1450, {'firetruck_main_colour': 0, 'firetruck_windows': 4, 'firetruck_red_light': 2, 'firetruck_light': 3})
    traffic(f('BG0KAhmGDt.glb'), 't-hatch', 2300, 1160, {}, split=lambda c, m: np.where(c[:, 0] > 4 * c[:, 1], 0, np.where((np.ptp(c, 1) < .2) & (m[:, 1] > 560), 4, 1)))
    for old in ('v6', 'i6t', 'v8', 'v8f', 'w12', 'v8s', 'f1'):
        resmooth(old)
