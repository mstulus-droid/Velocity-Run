"""Turn .glb models of real cars into the game's assets/cars/<name>.bin.

    MESHOPT_DIR=<folder with meshoptimizer> python -I tools/pack-real.py <folder with the .glb files> [name ...]

What cannot be seen from outside (engine, cabin, underbody) is thrown away
first, so the triangles that are left go into what can. A garage car is written
twice: <name>.bin for the player and <name>-r.bin, much lighter, for rivals.

File layout (read by loadModel in src/render/vehicles.js): uint32 header length,
JSON header, then for all vertices int16 xyz_ (1/8 unit), int8 normal xyz_,
uint8 linear colour rgb_, uint16 uv (only if the header says `uv`), then the
indices. Nose points to +z, wheels stand on y = 0. Groups: 0 paint, 1 trim,
2 tail lights, 3 headlights, 4 glass, 5 bright metal, 6 textured (<name>.webp).
Where each .glb comes from is listed in assets/CREDITS.txt.
"""
import importlib.util
import io
import json
import os
import re
import struct
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location('packcars', os.path.join(HERE, 'pack-cars.py'))
base = importlib.util.module_from_spec(_s)
_s.loader.exec_module(base)
OUT = os.environ.get('CARS_OUT', base.OUT)
PAINT, TRIM, TAIL, HEAD, GLASS, METAL, TEX = range(7)


# ---------- reading ----------
class Glb(base.Glb):
    def rgba(self, tex):
        im = self.j['images'][self.j['textures'][tex]['source']]
        v = self.j['bufferViews'][im['bufferView']]
        o = v.get('byteOffset', 0)
        return Image.open(io.BytesIO(self.bin[o:o + v['byteLength']])).convert('RGBA')

    def parts(self):
        """Yield (node, material, positions, normals, uv or None, triangles) in world space."""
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
            for p in j['meshes'][n['mesh']]['primitives'] if 'mesh' in n else []:
                if p.get('mode', 4) != 4:
                    continue
                P = self.acc(p['attributes']['POSITION']).astype(float)
                T = (self.acc(p['indices'])[:, 0] if 'indices' in p else np.arange(len(P))).astype(int).reshape(-1, 3)
                P = P @ M[:3, :3].T + M[:3, 3]
                uv = self.acc(p['attributes']['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in p['attributes'] else None
                N = self.acc(p['attributes']['NORMAL']).astype(float) @ np.linalg.inv(M[:3, :3])
                N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
                if np.linalg.det(M[:3, :3]) < 0:
                    T = T[:, ::-1]
                yield name, j['materials'][p['material']] if 'material' in p else {}, P, N, uv, T
            for c in n.get('children', []):
                yield from walk(c, M, name)

        for r in j['scenes'][j.get('scene', 0)]['nodes']:
            yield from walk(r, np.eye(4), '')


# ---------- what each material is ----------
# p paint, k trim in its own colour, c bright metal, g glass, h headlight, t tail light, L lamp (front or rear by
# its place), T textured, W tyre, w the rest of a wheel, v and V trim and bright
# metal that belong to the wheel where they are inside one, x left out
def guess(m):
    """A role for a material the recipe does not name."""
    pbr = m.get('pbrMetallicRoughness', {})
    r, g, b, a = pbr.get('baseColorFactor', [1, 1, 1, 1])
    lum = .3 * r + .6 * g + .1 * b
    if m.get('alphaMode') == 'BLEND' and 'baseColorTexture' not in pbr:
        return 'g' if lum < .2 and a > .5 else 'x'
    if pbr.get('metallicFactor', 1) > .6 and lum > .25 and 'baseColorTexture' not in pbr:
        return 'c'
    return 'k'


def seen(P, T, views, size=640):
    """Which triangles can be seen from any of `views` (unit vectors): points strewn over them against a depth picture."""
    rng = np.random.default_rng(1)
    A, B, C = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    area = np.linalg.norm(np.cross(B - A, C - A), axis=1) / 2
    ext = np.ptp(P[T].reshape(-1, 3), axis=0).max() * 1.05
    n = np.minimum(np.ceil(area / (ext / size) ** 2 * 3).astype(int) + 2, 60000)
    tri = np.repeat(np.arange(len(T)), n)
    u, v = rng.random((2, len(tri)))
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    S = A[tri] + u[:, None] * (B - A)[tri] + v[:, None] * (C - A)[tri]
    S -= (S.min(0) + S.max(0)) / 2
    ok = np.zeros(len(T), bool)
    for d in views:
        d = np.array(d, float) / np.linalg.norm(d)
        r = np.cross([0, 1, 0], d)
        r /= np.linalg.norm(r)
        up = np.cross(d, r)
        k = (((S @ up / ext + .5) * size).astype(int).clip(0, size - 1) * size + ((S @ r / ext + .5) * size).astype(int).clip(0, size - 1))
        deep = -(S @ d)
        buf = np.full(size * size, np.inf)
        np.minimum.at(buf, k, deep)
        ok[tri[deep <= buf[k] + ext * .003]] = True
    return ok


AROUND = [(np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)) for e in np.radians([-3, 8, 24, 48]) for a in np.radians(np.arange(0, 360, 24) + 7)] + [(.05, 1, .05)]


# ---------- one vehicle ----------
def load(path, roles, turn, only):
    """Everything as flat arrays, one row per triangle, with its role. `turn`: degrees about y that bring the nose to +z."""
    g = Glb(path)
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    Y = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    got = dict(P=[], N=[], U=[], T=[], C=[])
    role, mat, tex, off, images = [], [], [], 0, {}
    for node, m, p, n, uv, t in g.parts():
        name = m.get('name', '')
        r = next((v for k, v in roles.items() if re.search(k, name + '|' + node)), None) or guess(m)
        if r == 'x' or (only and not only(node, name)):
            continue
        pbr = m.get('pbrMetallicRoughness', {})
        rgb = np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3], float)
        ti = pbr.get('baseColorTexture', {}).get('index')
        if ti is None and 'emissiveTexture' in m:
            ti, rgb = m['emissiveTexture']['index'], np.ones(3)
        cl = np.tile(rgb, (len(t), 1))
        if ti is not None and uv is not None:
            if ti not in images:
                images[ti] = g.rgba(ti)
            X = np.asarray(images[ti])
            q = uv[t].mean(1) % 1
            px = X[(q[:, 1] * (X.shape[0] - 1)).astype(int), (q[:, 0] * (X.shape[1] - 1)).astype(int)] / 255
            cl = px[:, :3] ** 2.2 * rgb
            if m.get('alphaMode') == 'MASK':      # what the picture leaves open is a hole
                t, cl = t[px[:, 3] > .35], cl[px[:, 3] > .35]
        got['P'].append(p @ Y.T)
        got['N'].append(n @ Y.T)
        got['U'].append(uv if uv is not None else np.zeros((len(p), 2)))
        got['T'].append(t + off)
        got['C'].append(cl)
        off += len(p)
        role += [r] * len(t)
        mat += [name + '|' + node] * len(t)
        tex += [-1 if ti is None else ti] * len(t)
    return dict({k: np.concatenate(v) for k, v in got.items()}, role=np.array(role), mat=np.array(mat), tex=np.array(tex), images=images)


def tyres(M):
    """The four tyres: (centre, radius, half width, front, side)."""
    pts = M['P'][M['T'][M['role'] == 'W']].reshape(-1, 3)
    mid = (pts.min(0) + pts.max(0)) / 2
    for sx in (-1, 1):
        for front in (True, False):
            q = pts[(np.sign(pts[:, 0] - mid[0]) == sx) & ((pts[:, 2] > mid[2]) == front)]
            lo, hi = q.min(0), q.max(0)
            yield (lo + hi) / 2, (hi[1] - lo[1]) / 2, (hi[0] - lo[0]) / 2, front, sx


def take(M, sel):
    T = M['T'][sel]
    return M['P'][T].reshape(-1, 3), M['N'][T].reshape(-1, 3), np.repeat(M['C'][sel], 3, 0), M['U'][T].reshape(-1, 2), np.arange(T.size).reshape(-1, 3)


def weld(p):
    P, N, C, U, T = p
    q = np.concatenate([np.round(P * 4), np.round(N * 40), np.round(C * 60), np.round(U * 4096)], 1).astype(np.int32)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    T = inv.reshape(-1)[T]
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    return P[first], N[first], C[first], U[first], T


def simplify(parts, targets):
    d = tempfile.mkdtemp()
    a, b = os.path.join(d, 'a.bin'), os.path.join(d, 'b.bin')
    with open(a, 'wb') as f:
        f.write(struct.pack('<I', len(parts)))
        for p, t in zip(parts, targets):
            f.write(struct.pack('<III', len(p[0]), p[4].size, int(t) * 3))
            f.write(p[0].astype('<f4').tobytes() + np.concatenate([p[1], p[3]], 1).astype('<f4').tobytes() + p[4].astype('<u4').tobytes())
    subprocess.run(['node', os.path.join(HERE, 'simplify-real.mjs'), a, b], check=True)
    raw, out, at = np.fromfile(b, '<u4'), [], 0
    for p in parts:
        idx = raw[at + 1:at + 1 + int(raw[at])].astype(int)
        at += 1 + len(idx)
        u, inv = np.unique(idx, return_inverse=True)
        out.append((*(p[k][u] for k in range(4)), inv.reshape(-1, 3)))
    return out


def budget(parts, total):
    """Share out triangles: a detailed part gets more, but less than in proportion."""
    n = np.array([len(p[4]) for p in parts], float)
    lo, hi = 0, 1e6
    for _ in range(60):
        k = (lo + hi) / 2
        lo, hi = (lo, k) if np.minimum(n, k * n ** .72).sum() > total else (k, hi)
    return np.minimum(n, np.maximum(lo * n ** .72, 40))


def write(name, body, wheels, size, textured):
    parts, vo, io_ = [], 0, 0

    def put(p):
        nonlocal vo, io_
        parts.append((*p[:4], p[4].reshape(-1) + vo))
        vo += len(p[0])
        io_ += p[4].size
        return io_ - p[4].size, p[4].size

    groups = [[*put(body[g]), g] for g in sorted(body)]
    hdr = dict(body=dict(start=0, count=io_, groups=groups), wheels=[], size=[round(float(v)) for v in size])
    for p, m in wheels:
        s, c = put(p)
        hdr['wheels'].append(dict(start=s, count=c, **m))
    P, N, C, U, I = (np.concatenate([p[k] for p in parts]) for k in range(5))
    hdr.update(verts=len(P), idx=len(I), wide=len(P) > 65535)
    if textured:
        hdr['uv'] = True

    def pad(a, t):
        return np.concatenate([a, np.zeros((len(a), 1))], 1).astype(t).tobytes()

    h = json.dumps(hdr, separators=(',', ':')).encode()
    h += b' ' * (-(4 + len(h)) % 8)
    data = (struct.pack('<I', len(h)) + h + pad(np.round(P * 8), '<i2') + pad(np.round(N * 127), 'i1')
            + pad(np.clip(np.round(C * 255), 0, 255), 'u1') + (np.round(U.clip(0, 1) * 65535).astype('<u2').tobytes() if textured else b'')
            + I.astype('<u4' if hdr['wide'] else '<u2').tobytes())
    open(os.path.join(OUT, name + '.bin'), 'wb').write(data)
    print(f"{name:12} verts {len(P):6} tris {len(I) // 3:6} KB {len(data) // 1024:5} size {hdr['size']} groups {[(g, c // 3) for _, c, g in groups]} wheels {[(w['count'] // 3, w['r']) for w in hdr['wheels']]}", flush=True)


def pack_atlas(M, sel, name, size):
    """Put the pictures these triangles use into one, and point their uv there."""
    T, tx = M['T'][sel], M['tex'][sel]
    used = sorted(set(tx.tolist()) - {-1})
    n = int(np.ceil(np.sqrt(len(used))))
    cell, sheet = size // n, Image.new('RGB', (size, size))
    # neighbours may wrap differently: every triangle gets corners of its own
    new = len(M['P']) + np.arange(T.size).reshape(-1, 3)
    for key in ('P', 'N', 'U'):
        M[key] = np.concatenate([M[key], M[key][T].reshape(-1, M[key].shape[1])])
    M['T'][sel] = new
    for i, t in enumerate(used):
        at = np.array([i % n * cell, i // n * cell])
        sheet.paste(M['images'][t].convert('RGB').resize((cell, cell), Image.LANCZOS), tuple(int(v) for v in at))
        v = new[tx == t]
        q = M['U'][v]
        q = q - np.floor(q.mean(1, keepdims=True))
        M['U'][v] = (np.clip(q, .002, .998) * (cell - 2) + 1 + at) / size
    sheet.save(os.path.join(OUT, name + '.webp'), quality=82, method=6)


GROUP = {'p': PAINT, 'k': TRIM, 't': TAIL, 'h': HEAD, 'g': GLASS, 'c': METAL, 'T': TEX, 'w': TRIM, 'W': TRIM, 'v': TRIM, 'V': METAL}


def vehicle(src, name, roles, turn=0, length=2600, width=None, height=1, tris=(42000, 9000), wheel=(3000, 450), only=None, drop=None, split=None, atlas=1024, solid=False, twin=False, mirror=None, boxes=()):
    """`split(colour, middle, role, material)` may change roles per triangle; middle is 0..1 of the car's box (x, y, z).
    `drop(middle, material)`: triangles to leave out. `solid`: traffic, with the wheels fixed on, one file.
    `twin`: put the rear wheels in front too (the model's front ones are steered). `mirror`: replace what lies left of this
    x by a mirror image of the right half (a door stands open). `boxes`: (w, h, l, x, y, z, role, colour) to add."""
    M = load(src, roles, turn, only)

    def box():
        q = M['P'][M['T']]
        lo, hi = q.reshape(-1, 3).min(0), q.reshape(-1, 3).max(0)
        return lo, hi, (q.mean(1) - lo) / (hi - lo)

    lo, hi, mid = box()
    if drop:
        keep = ~drop(mid, M['mat'])
        for k in ('T', 'C', 'role', 'mat', 'tex'):
            M[k] = M[k][keep]
        lo, hi, mid = box()
    if split:
        M['role'] = split(M['C'], mid, M['role'].copy(), M['mat'])
    if mirror:
        T, cut = M['T'], mid[:, 0] >= mirror
        flip, n = M['P'] * [-1, 1, 1] + [2 * (lo[0] + mirror * (hi[0] - lo[0])), 0, 0], len(M['P'])
        M['P'], M['N'], M['U'] = np.concatenate([M['P'], flip]), np.concatenate([M['N'], M['N'] * [-1, 1, 1]]), np.tile(M['U'], (2, 1))
        M['T'] = np.concatenate([T[cut], T[cut][:, ::-1] + n])
        for k in ('C', 'role', 'mat', 'tex'):
            M[k] = np.concatenate([M[k][cut]] * 2)
        lo, hi, mid = box()
    if (M['role'] == 'x').any():
        keep = M['role'] != 'x'
        for k in ('T', 'C', 'role', 'mat', 'tex'):
            M[k] = M[k][keep]
        lo, hi, mid = box()
    tyre = M['role'] == 'W'
    s = length / (hi[2] - lo[2])
    k = np.array([width / (hi[0] - lo[0]) if width else s, s * height, s])
    ground = M['P'][M['T'][tyre]].reshape(-1, 3)[:, 1].min() if tyre.any() else lo[1]
    M['P'] = (M['P'] - [(lo[0] + hi[0]) / 2, ground, (lo[2] + hi[2]) / 2]) * k
    M['N'] /= k
    M['N'] /= np.linalg.norm(M['N'], axis=1, keepdims=True) + 1e-9
    for w, h, l, x, y, z, role, rgb in boxes:
        for ax in range(3):
            for sg in (-1, 1):
                a, b = (ax + 1) % 3, (ax + 2) % 3
                q, n = np.zeros((4, 3)), np.zeros(3)
                q[:, ax], q[:, a], q[:, b], n[ax] = sg, [-1, 1, 1, -1], [-1, -1, 1, 1], sg
                t = np.array([[0, 1, 2], [0, 2, 3]])[:, ::sg] + len(M['P'])
                for key, v in (('P', q * [w / 2, h / 2, l / 2] + [x, y, z]), ('N', np.tile(n, (4, 1))), ('U', np.zeros((4, 2))), ('T', t),
                               ('C', np.tile(np.array(rgb, float), (2, 1))), ('role', [role] * 2), ('mat', ['box'] * 2), ('tex', [-1] * 2)):
                    M[key] = np.concatenate([M[key], v])
    c = M['P'][M['T']].mean(1)
    lamp = M['role'] == 'L'
    M['role'][lamp & (c[:, 2] > 0)], M['role'][lamp & (c[:, 2] <= 0)] = 'h', 't'
    see, turning, wheels = seen(M['P'], M['T'], AROUND), np.zeros(len(c), bool), []
    if tyre.any() and not solid:
        for o, r, hw, front, sx in tyres(M):
            sel = np.isin(M['role'], ['w', 'W', 'v', 'V']) & (np.hypot(c[:, 1] - o[1], c[:, 2] - o[2]) < r * 1.001) & (np.abs(c[:, 0] - o[0]) < hw * 1.3)
            turning |= sel
            i = np.flatnonzero(sel)
            ring = [(sx * np.cos(e), np.sin(e) * np.cos(a), np.sin(e) * np.sin(a)) for e in np.radians([5, 30, 60, 85]) for a in np.radians([10, 100, 190, 280])]
            p = take(M, i[seen(M['P'], M['T'][i], ring, 300)])
            wheels.append((weld((p[0] - o, *p[1:3], p[3] * 0, p[4])), dict(x=round(float(o[0]), 1), y=round(float(r), 1), z=round(float(o[2]), 1), r=round(float(r), 1), front=front)))
        if twin:
            wheels = [(next(w for w, n in wheels if not n['front'] and n['x'] * m['x'] > 0), m) for _, m in wheels]
        turning |= np.isin(M['role'], ['w', 'W'])
    G = np.array([GROUP[r] for r in M['role']])
    stay = see & ~turning
    textured = bool((G[stay] == TEX).any())
    if textured:
        pack_atlas(M, stay & (G == TEX), name, atlas)
    gs = sorted(set(G[stay].tolist()))
    whole = []
    for g in gs:
        p = take(M, stay & (G == g))
        whole.append(weld((*p[:3], p[3] * (g == TEX), p[4]) if g != TEX else (p[0], p[1], p[2] * 0 + 1, p[3], p[4])))
    for tail, total, wt in [('', tris[0], 0)] if solid else [('', tris[0], wheel[0]), ('-r', tris[1], wheel[1])]:
        body = dict(zip(gs, simplify(whole, budget(whole, total))))
        ws = [(w, m) for w, (_, m) in zip(simplify([w for w, _ in wheels], [wt] * 4), wheels)] if wheels else []
        write(name + tail, body, ws, (hi - lo) * k, textured)


# ---------- the cars: which material is what ----------
def named(mat, start):
    return np.char.startswith(mat, start)


def koenig(c, m, r, mat):
    wheel = (np.hypot((m[:, 1] - .275) * 1.44, (np.abs(m[:, 2] - .5) - .288) * 5.46) < .4) & (np.abs(m[:, 0] - .5) > .3)
    r = np.where((c[:, 0] > .25) & (c[:, 1] < .15) & (r == 'k'), 'p', r)
    r = np.where((r == 't') & (m[:, 2] > .2), 'k', r)
    return np.where(np.char.endswith(mat, 'Object_2') & wheel, 'W', r)


# this one comes without its colours
VAN = {'Color_A01_1': 'p', 'Material|Gray_1': 'g', 'Gray_2|Color_C12': 't', 'Gray[|]|Color_000': 'h'}


def dark(c, m, r, mat):
    c[r == 'k'] = .03
    c[named(mat, 'Color_A25')] = .3
    return r


def recipes(f):
    R = {}

    def car(name, src, roles, **more):
        R[name] = lambda: vehicle(f(src), name, roles, **more)

    def other(name, src, roles, **more):
        R['t-' + name] = lambda: vehicle(f(src), 't-' + name, roles, **{'solid': True, 'tris': (7000, 0), **more})

    car('i4', 'a5737bf3', {'Primary': 'p', 'Windows': 'g', 'LampCovers': 'L', 'Reflector': 'c', 'Tire': 'W', 'RimMat|Brake_Disc': 'w', 'Shadow': 'x', 'LicensePlate': 'T'})
    car('f4', 'f81da345', {'Car_Paint': 'p', 'lampu': 'L', 'Material.005': 'W', 'velg': 'w', 'Window': 'g', 'plate': 'T'})
    car('v6', '762b90ef', {'Scene': 'x', 'CarPaint': 'p', 'HeadLights': 'x', '^Light[|]': 'h', 'RearLights': 't', 'Windows': 'g', 'Tire': 'W', 'Secon|Textures|MainColor': 'w', 'Licence': 'T'})
    # stands in a street of its own, of which only the car is kept
    car('dsl', '94a30eec', {'_water': 'p', '_glass': 'g', '_tire[|]': 'W', '_tirewheel': 'w', '_scene': 'x', '_details2': 'L', '_details[|]': 'T'},
        drop=lambda m, mat: (np.abs(m[:, 0] - .5) > .013) | (m[:, 2] < .64) | (m[:, 1] > .04))
    car('i6t', 'ff8fb225', {'Material.001': 'p', 'Material.009': 't', 'Material.006': 'g', 'Material.010': 'W', 'Material.012': 'w', 'Material.013|Material.015': 'k', 'Material.032|Material.011': 'T'})
    car('rot', '8568d9d1', {'^paint': 'p', 'coat|material_0|refraction': 'x', '^glass': 'g', '930_lights': 'L', 'chromes': 'c', 'rim': 'w', 'tire': 'W', 'plate': 'T'},
        split=lambda c, m, r, mat: np.where((m[:, 1] > .43) & (np.abs(m[:, 2] - .706) < .012) & (np.abs(m[:, 0] - .131) < .03) & (r != 'p'), 'x', r))
    car('v8', '790c40cc', {'Body_Color': 'p', 'Day_L|Headlights[|]': 'h', 'Tailli|Brake_Li': 't', 'Windsh|Other_Gl|Dark_Eng': 'g', 'Tire_': 'W', '^material|Brake_Disc': 'w', 'Painted_B': 'v', 'Badges|License_Plate[|]': 'T'}, turn=180)
    car('big', 'fd8d342b', {'Metal_Finish': 'p', '[|]Tire': 'W', 'Steering|Torus|Dashboard_Console|Bottom[|]': 'x', 'Glass_Font': 'h', '^Glass|Dark_glass': 'g', 'Chrome|Matte_Metal': 'V', 'Black_Shiny|Tires': 'v'}, turn=-90, twin=True, mirror=.6095,
        boxes=[(196, 76, 24, x, 394, -1256, 't', (1, 0, 0)) for x in (-342, 342)])
    car('v8f', '6dacb03f', {'paint_red': 'p', 'light_red': 't', 'white_inner_[123]': 'h', 'light_yellow': 'k', '^glass': 'g', '^tire': 'W', '^material|rim_bolt|brake_disk|logo_rim': 'w', 'license|fer_logo|pen_logo': 'T'})
    car('v6t', 'c8cd27c3', {'lambert1': 'p', 'RedLights': 't', 'chrome_light': 'h', 'LightGlass|RedightGlass|dark_glassw': 'x', '^Glass[|]': 'g', '^wheel': 'w', '^tire': 'W', '^aluminium[|]': 'v'})
    car('v10', 'ff0eb224', {'^paint[|]': 'p', 'glow_back|glass_red': 't', 'emission': 'h', 'glass_trans|glass_lens': 'x', '^glass[|]|glass_engine': 'g', '^tire': 'W', '^material|brake_disk': 'w'})
    car('w12', '82b38bec', {'Material.001': 'p', 'Material.007': 't', 'Material.018': 'g', 'Material.025': 'L', 'Material.026': 'w', 'Material.027': 'W', 'Logo': 'T'})
    car('ev', 'f12e6715', {'^Material[|]': 'p', 'Material.00[12]': 'g', 'Material.004': 'h', 'Material.005': 't', 'Material.006': 'W', 'Material.007': 'w'})
    car('v12', 'd76b9488', {'Material.012': 'p', 'Material.025': 'W', 'Material.011|Material.020|Material.042': 'w', 'Material.007': 'g', 'Material.009': 't', 'Material.005': 'h', 'Material.00[48]': 'x', 'Material.003': 'V', 'Material.013|Material.029': 'T'}, turn=180)
    car('v8s', '8d253a7f', {'Object_3': 'w', 'Object_7': 't', 'Object_5': 'k'}, split=koenig)
    car('f1', '967ecec3', {'st_wheel': 'x', 'rim_png': 'w', 'tread|tyrewall': 'W'}, split=lambda c, m, r, mat: np.where(named(mat, 'mcl35m_png') & (c[:, 0] > .4) & (c[:, 2] < .1), 'p', r))

    other('taxi', '2429a825', {'^glass[|]': 'L', 'glass_window': 'g', 'interior': 'x', '': 'T'}, length=2650)
    other('police', '9f30d360', {'^glass': 'L', 'interior': 'x', '': 'T'}, length=2700, split=lambda c, m, r, mat: np.where((r == 'L') & (m[:, 1] > .58), 'g', r))
    other('pickup', 'c2d4113e', {'': 'T'}, length=2720)
    other('van', '152f6280', VAN, length=2950, split=dark)
    other('kombi', '5336a93b', {'': 'T'}, length=2500)
    other('bus', '050e8acd', {'': 'T'}, turn=-90, length=4600)
    other('suv', 'bec38f58', {'': 'T'}, length=2550)
    other('sedan', '1baa016f', {'Red_paint': 'p', 'Cutter': 'x', 'Tail_l': 't', 'Headl|Fog': 'h', '^Glass': 'g'})
    other('mercy', '119c5e10', {'mat_body': 'p', 'mat_glass': 'g', 'mat_lights[|]': 'k', 'lights_glass2': 't', 'lights_glass[|]': 'L', 'chrome': 'c'}, turn=180, length=2700)
    other('civic', 'ff844e29', {'main_mat': 'p', '^kaca[|]': 'g', 'kaca_lampu': 'h', 'Lampu_bel|emiter_B': 't', 'chrom|^material': 'c'}, turn=90)
    other('corolla', 'c4d66d21', {'Material_83': 'p', 'Glass_Clear': 't', 'Material_53': 'g', 'Alum': 'c'}, turn=180, length=2480)
    other('truck', '29931659', {'carpaint': 'k', 'windowglass': 'g', 'clearglass': 'h'}, length=4200,
          boxes=[(1100, 1010, 2900, 0, 945, -640, 'p', (1, 1, 1)), (1120, 40, 2920, 0, 440, -640, 'k', (.02, .02, .02)), (150, 70, 20, -440, 520, -2095, 't', (1, 0, 0)), (150, 70, 20, 440, 520, -2095, 't', (1, 0, 0))])
    other('ambulance', '152f6280', VAN, length=2950, split=dark,
          boxes=[(1000, 70, 1750, 0, 600, -120, 'k', (.6, .0, .0)), (560, 60, 130, 0, 1296, 420, 'k', (.02, .02, .03))]
          + [(1000, *hl, 0, 860, -500, 'k', (.6, .0, .0)) for hl in ((60, 200), (200, 60))])
    return R


if __name__ == '__main__':
    cars = recipes(lambda u: os.path.join(sys.argv[1], u + '.glb'))
    for name in sys.argv[2:] or cars:
        try:
            cars[name]()
        except Exception as e:
            if len(sys.argv) == 3:
                raise
            print(name, 'FAILED', repr(e))
