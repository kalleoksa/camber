"""
Boot and binding, modelled in Blender by script. Writes src/render/models/binding.glb.

  python3 scripts/model-binding.py [--blend out.blend] [--render dir]     (pip install bpy)
  blender -b -P scripts/model-binding.py -- [--blend out.blend] [--render dir]

--blend also saves the scene, to carry on by hand; --render writes preview stills.
Written against Blender 5.3.

Everything below is written in the game's binding frame (board.ts createBinding): origin at
the ankle point the rig bolts the leg to, toe toward -X, +Y up, +Z the outside of the foot.
The other foot is this one mirrored in Z, done at load. Metres.

Two objects come out: `fixed` (binding, straps, the boot's foot) and `shaft` (the boot's
shaft and the highback), which the rig tilts about the origin to follow the shin. Material
names are the BOARD palette keys in board.ts; the colours here are only for previews.
"""
import math
import os
import sys

import bpy  # before bmesh: as a pip module, bpy brings the others in
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src', 'render', 'models', 'binding.glb')

PALETTE = {
    'chassis': 0xE6E8EA, 'footbed': 0x34363A, 'strap': 0x16171A, 'ratchet': 0xF2F2F2,
    'leanAdjuster': 0x6B6233, 'boot': 0x1C1D20, 'bootCuff': 0xD9D2BD, 'collar': 0x16171A,
    'midsole': 0xD9D2BD, 'outsole': 0x1B1B1B, 'lugs': 0x7FC4A4,
}

DECK = -0.062  # top of the board under the binding
SOLE = DECK + 0.017  # underside of the boot: on the footbed
TOE, HEEL = -0.18, 0.13  # the sole's ends
MID_TOP = SOLE + 0.036  # top of the midsole, where the upper starts


# ---------------------------------------------------------------- maths

def G(p):
    """Game frame to Blender's Z-up: a rotation, so winding survives."""
    return Vector((p[0], -p[2], p[1]))


def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def smooth(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def curve(points, x):
    """Catmull-Rom through (x, y) control points, clamped at the ends."""
    if x <= points[0][0]:
        return points[0][1]
    if x >= points[-1][0]:
        return points[-1][1]
    for i in range(len(points) - 1):
        x0, y0 = points[i]
        x1, y1 = points[i + 1]
        if x <= x1:
            xa, ya = points[i - 1] if i > 0 else (2 * x0 - x1, 2 * y0 - y1)
            xb, yb = points[i + 2] if i + 2 < len(points) else (2 * x1 - x0, 2 * y1 - y0)
            m0 = (y1 - ya) / (x1 - xa) * (x1 - x0)
            m1 = (yb - y0) / (xb - x0) * (x1 - x0)
            t = (x - x0) / (x1 - x0)
            return ((2 * t**3 - 3 * t**2 + 1) * y0 + (t**3 - 2 * t**2 + t) * m0
                    + (-2 * t**3 + 3 * t**2) * y1 + (t**3 - t**2) * m1)
    return points[-1][1]


def spread(a, b, n):
    """n+1 values a..b, bunched toward both ends, where outlines turn fastest."""
    return [a + (b - a) * (0.5 - 0.5 * math.cos(math.pi * i / n)) for i in range(n + 1)]


# ---------------------------------------------------------------- mesh building

_materials = {}


def material(name):
    if name not in _materials:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        c = PALETTE[name]
        rgb = [((c >> s) & 255) / 255 for s in (16, 8, 0)]
        bsdf = m.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = (*[v**2.2 for v in rgb], 1)
        bsdf.inputs['Roughness'].default_value = 0.6
        _materials[name] = m
    return _materials[name]


def make(name, verts, faces, mats, face_mats=None, solidify=0.0, bevel=0.0, subsurf=0, sharp=40):
    """A mesh object from game-frame points, with modifiers applied and shading set."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([G(v) for v in verts], [], faces)
    mats = [mats] if isinstance(mats, str) else mats
    for m in mats:
        me.materials.append(material(m))
    if face_mats:
        for p, i in zip(me.polygons, face_mats):
            p.material_index = i
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if solidify:
        m = ob.modifiers.new('solid', 'SOLIDIFY')
        m.thickness = solidify
        m.offset = 0
    if bevel:
        m = ob.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = 2
        m.limit_method = 'ANGLE'
        m.angle_limit = math.radians(40)
    if subsurf:
        m = ob.modifiers.new('subd', 'SUBSURF')
        m.levels = subsurf
    if ob.modifiers:
        done = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        ob.modifiers.clear()
        ob.data = done
        bpy.data.meshes.remove(me)
        me = done
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(sharp))
    return ob


def loft(rings, closed=True, cap=True):
    """Quads between successive rings of equal length; the ends closed with one face each."""
    n = len(rings[0])
    verts = [p for r in rings for p in r]
    faces = []
    for j in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    if cap:
        faces.append(tuple(reversed(range(n))))
        faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return verts, faces


def rounded(ha, hb, r, n=3):
    """A rounded rectangle, half-sizes ha x hb, as (a, b) points."""
    r = min(r, ha * 0.98, hb * 0.98)
    out = []
    for ca, cb, a0 in ((ha - r, hb - r, 0), (-(ha - r), hb - r, 90), (-(ha - r), -(hb - r), 180), (ha - r, -(hb - r), 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((ca + r * math.cos(a), cb + r * math.sin(a)))
    return out


def sweep(frames, r=0.003, n=3):
    """A rounded-rectangle section carried along frames of (centre, A, B, half A, half B)."""
    rings = []
    for c, A, B, ha, hb in frames:
        c, A, B = Vector(c), Vector(A), Vector(B)
        rings.append([tuple(c + A * a + B * b) for a, b in rounded(ha, hb, r, n)])
    return loft(rings)


def box(name, centre, A, B, C, ha, hb, hc, mat, r=0.002, n=2):
    """A box with its A-B edges rounded, half-sizes along three unit axes."""
    c, C = Vector(centre), Vector(C)
    v, f = sweep([(c - C * hc, A, B, ha, hb), (c + C * hc, A, B, ha, hb)], r, n)
    return make(name, v, f, mat, sharp=50)


def bolt(name, centre, axis, radius, depth, mat='ratchet', n=10):
    c, ax = Vector(centre), Vector(axis).normalized()
    side = ax.cross(Vector((0, 1, 0))).normalized()
    up = side.cross(ax)
    rings = [[tuple(c + ax * d + (side * math.cos(a) + up * math.sin(a)) * rr) for a in [math.tau * i / n for i in range(n)]]
             for d, rr in ((0, radius), (depth * 0.7, radius), (depth, radius * 0.7))]
    v, f = loft(rings)
    return make(name, v, f, mat, sharp=50)


# ---------------------------------------------------------------- boot

def sole_t(x):
    return (x - TOE) / (HEEL - TOE)


def sole_half(t):
    """Half-width of the sole, toe (0) to heel (1): round toe, wide forefoot, a slight waist."""
    fore, heel = 0.056, 0.051
    if t < 0.24:
        return fore * (1 - ((0.24 - t) / 0.24) ** 2.5) ** (1 / 2.5)
    if t > 0.84:
        return heel * (1 - ((t - 0.84) / 0.16) ** 2.3) ** (1 / 2.3)
    return curve([(0.24, fore), (0.42, 0.0555), (0.63, 0.0495), (0.84, heel)], t)


def sole_centre(t):
    """The toe's point sits toward the big toe, the inside (-Z)."""
    return -0.006 * clamp((0.5 - t) / 0.5) ** 1.6


def spring(t):
    """How far the sole lifts off the footbed: toe spring, and a bevelled heel."""
    return 0.011 * clamp((0.2 - t) / 0.2) ** 2 + 0.004 * clamp((t - 0.92) / 0.08) ** 2


def slab(name, y0, y1, inset, mat, lift0=1.0, lift1=1.0, r=0.004):
    """A layer of the sole from y0 to y1, its outline pulled in by `inset`."""
    frames = []
    for t in spread(0.002, 0.998, 26):
        w = max(sole_half(t) - inset, 0.0015)
        b, top = y0 + spring(t) * lift0, y1 + spring(t) * lift1
        frames.append(((TOE + t * (HEEL - TOE), (b + top) / 2, sole_centre(t)), (0, 0, 1), (0, 1, 0), w, (top - b) / 2))
    v, f = sweep(frames, r, 2)
    return make(name, v, f, mat)


# The boot's foot: arches standing on the midsole, toe to heel. x, height, squareness.
UPPER_H = [(-0.178, 0.006), (-0.170, 0.026), (-0.150, 0.045), (-0.120, 0.056), (-0.090, 0.064),
           (-0.060, 0.080), (-0.035, 0.094), (0.0, 0.098), (0.05, 0.094), (0.085, 0.08), (0.10, 0.058),
           (0.11, 0.04), (0.117, 0.022)]  # the heel rounds forward under the shaft, which leans the same way
UPPER_END = 0.117  # back of the heel counter; the sole's ledge runs on behind it


def upper_half(x):
    t = sole_t(x)
    w = sole_half(t) - 0.0035
    w = min(w, 0.052)  # under the shaft, stay inside it
    if x > 0.067:  # the heel counter is rounder than the sole's ledge
        w = min(w, 0.0505 * math.sqrt(max(1 - ((x - 0.067) / (UPPER_END - 0.067 + 0.0005)) ** 2, 0)))
    return max(w, 0.003)


def upper_ring(x):
    t = sole_t(x)
    w = upper_half(x)
    h = curve(UPPER_H, x)
    zc = sole_centre(t)
    yb = MID_TOP - 0.003 + spring(t) * 0.6
    e = 2.7 - 0.5 * smooth(-0.13, -0.04, x)  # boxy toe box, rounder instep
    ring = []
    for i in range(11):
        a = math.pi * i / 10
        c, s = math.cos(a), math.sin(a)
        ring.append((x, yb + h * abs(s) ** (2 / e), zc + w * math.copysign(abs(c) ** (2 / e), c)))
    ring += [(x, yb, zc - w * 0.5), (x, yb, zc), (x, yb, zc + w * 0.5)]
    return ring


def boot_foot():
    xs = [TOE + 0.002 + (UPPER_END - TOE - 0.002) * (0.5 - 0.5 * math.cos(math.pi * i / 20)) for i in range(21)]
    v, f = loft([upper_ring(x) for x in xs])
    return make('upper', v, f, 'boot', subsurf=1)


# The shaft: y, centre x, half-depth, half-width. It leans forward as it rises.
SHAFT = [(0.012, 0.033, 0.085, 0.0545), (0.06, 0.027, 0.079, 0.053), (0.12, 0.021, 0.074, 0.054),
         (0.17, 0.018, 0.072, 0.057), (0.20, 0.017, 0.072, 0.059)]


def shaft_at(y):
    return tuple(curve([(s[0], s[k]) for s in SHAFT], y) for k in (1, 2, 3))


def shaft_point(y, a, grow=0.0, scale=1.0):
    """On the shaft at height y, angle a round it from straight behind (+X)."""
    cx, ax, bz = shaft_at(y)
    e = 2.3
    c, s = math.cos(a), math.sin(a)
    tongue = 0.005 * smooth(0.75, 0.95, -c) * smooth(0.0, 0.06, y)  # the tongue stands proud at the front
    return (cx + (ax * scale + grow + tongue) * math.copysign(abs(c) ** (2 / e), c), y,
            (bz * scale + grow) * math.copysign(abs(s) ** (2 / e), s))


def boot_shaft():
    n = 20
    angles = [math.tau * i / n for i in range(n)]
    rings, band = [], []
    ys = [0.012, 0.035, 0.06, 0.09, 0.091, 0.12, 0.15, 0.184, 0.185, 0.2]
    for j, y in enumerate(ys):
        # The bottom edge sweeps up at the front, over the instep.
        rings.append([shaft_point(y + (0.022 * smooth(0.3, 1.0, -math.cos(a)) if j == 0 else 0), a) for a in angles])
        band.append(0 if y < 0.0905 else 1 if y < 0.1845 else 2)
    # Collar: rolled over the top and down inside to a liner.
    for y, s in ((0.212, 0.97), (0.214, 0.9), (0.206, 0.84), (0.19, 0.82)):
        rings.append([shaft_point(0.2, a, scale=s)[:1] + (y,) + shaft_point(0.2, a, scale=s)[2:] for a in angles])
        band.append(2)
    v, f = loft(rings)
    face_mats = [band[j] for j in range(len(rings) - 1) for _ in range(n)] + [0, 2]
    return make('shaft-boot', v, f, ['boot', 'bootCuff', 'collar'], face_mats, sharp=50)


def laces(bvh):
    """Lace crossings up the instep, laid on the boot by ray."""
    parts = []
    for i, x in enumerate([-0.118, -0.098, -0.078]):  # only the lowest show under a pant hem
        for sgn in (1, -1):
            pts = []
            for k in range(7):
                u = k / 6
                z = sole_centre(sole_t(x)) + sgn * (0.02 - 0.04 * u)
                px = x + 0.02 * u
                hit = bvh.ray_cast(G((px, 0.3, z)), G((0, -1, 0)))[0]
                pts.append(Vector((px, hit.z + 0.0012 if hit else 0.05, z)))
            frames = []
            for k, p in enumerate(pts):
                T = (pts[min(k + 1, 6)] - pts[max(k - 1, 0)]).normalized()
                A = T.cross(Vector((0, 1, 0))).normalized()
                frames.append((p, A, A.cross(T), 0.0022, 0.0012))
            v, f = sweep(frames, 0.001, 1)
            parts.append(make(f'lace{i}{sgn}', v, f, 'bootCuff'))
    return parts


# ---------------------------------------------------------------- binding

WALL_OUT, WALL_IN = 0.072, 0.0605


def baseplate():
    rings = []
    for x in [-0.125 + 0.2 * i / 10 for i in range(11)]:
        hw = curve([(-0.125, 0.010), (-0.10, 0.018), (-0.03, 0.022), (0.02, 0.033), (0.06, 0.047), (0.075, 0.05)], x)
        y0, yf, yw = DECK, DECK + 0.008, DECK + hw
        rings.append([(x, y0, -WALL_OUT), (x, y0, WALL_OUT), (x, yw, WALL_OUT), (x, yw, WALL_IN),
                      (x, yf, WALL_IN), (x, yf, -WALL_IN), (x, yw, -WALL_IN), (x, yw, -WALL_OUT)])
    v, f = loft(rings)
    return make('base', v, f, 'chassis', bevel=0.0018, sharp=30)


def footbed():
    frames = []
    for x in spread(-0.172, 0.07, 14):
        t = sole_t(x)
        w = 0.0585 * (1 - clamp((-0.125 - x) / 0.047) ** 2.6) ** (1 / 2.6) if x < -0.125 else 0.0585
        w = max(w, 0.004)
        top = SOLE + spring(t) - 0.0005
        bottom = DECK + 0.001 if x < -0.126 else DECK + 0.007  # the gas pedal stands on the deck
        frames.append(((x, (top + bottom) / 2, sole_centre(t) * 0.5), (0, 0, 1), (0, 1, 0), w, (top - bottom) / 2))
    v, f = sweep(frames, 0.003, 2)
    return make('footbed', v, f, 'footbed')


def hoop_path():
    """The heel hoop's centreline: up each side from the front of the rails, round behind the heel."""
    z = (WALL_OUT + WALL_IN) / 2
    front = Vector((-0.035, DECK + 0.014, z))  # inside the wall
    side = Vector((0.03, DECK + 0.062, z))
    pts = [front.lerp(side, i / 6) for i in range(6)]
    e = 2.6
    for i in range(25):
        a = math.pi * i / 24
        c, s = math.cos(a), math.sin(a)
        pts.append(Vector((0.03 + 0.1 * abs(s) ** (2 / e), DECK + 0.062 + 0.02 * s * s, z * math.copysign(abs(c) ** (2 / e), c))))
    pts += [Vector((p.x, p.y, -p.z)) for p in reversed(pts[:6])]
    return pts


def hoop():
    pts = hoop_path()
    frames = []
    for i, p in enumerate(pts):
        T = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        R = T.cross(Vector((0, 1, 0))).normalized()  # out from the heel
        back = smooth(0.03, 0.12, p.x)
        frames.append((p, R, R.cross(T), 0.005, 0.0105 + 0.003 * back))
    v, f = sweep(frames, 0.0035, 2)
    return make('hoop', v, f, 'chassis', sharp=35)


def hoop_at(x, side):
    """The hoop's centreline where it passes `x` on one side."""
    pts = [p for p in hoop_path() if p.z * side > 0.03]
    pts.sort(key=lambda p: p.x)
    for a, b in zip(pts, pts[1:]):
        if a.x <= x <= b.x:
            return a.lerp(b, (x - a.x) / max(b.x - a.x, 1e-9))
    return pts[-1]


# ---------------------------------------------------------------- highback (on the shaft)

def highback():
    rows, cols = 10, 12
    wrap = [(0.0, 1.32), (0.2, 1.12), (0.42, 1.02), (0.62, 1.16), (0.85, 0.95), (1.0, 0.62)]
    verts = []
    for j in range(rows + 1):
        v = j / rows
        for i in range(cols + 1):
            u = 2 * i / cols - 1
            y0 = -0.024 + 0.026 * abs(u) ** 2  # the ears reach forward to the pivots, and sit higher
            y1 = 0.218 - 0.034 * abs(u) ** 2.4  # a rounded top
            y = y0 + (y1 - y0) * v
            a = curve(wrap, v) * u
            p = shaft_point(max(y, 0.012), a, grow=0.0045 + 0.003 * smooth(0.25, 0.0, abs(u)) * smooth(0.2, 0.6, v))
            verts.append((p[0], y, p[2]))
    faces = []
    for j in range(rows):
        for i in range(cols):
            # Two slots either side of the spine.
            if 5 <= j <= 7 and (i in (2, 3) or i in (8, 9)):
                continue
            a = j * (cols + 1) + i
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    return make('highback', verts, faces, 'chassis', solidify=0.0045, subsurf=1, sharp=45)


def lean_block():
    p = shaft_point(0.036, 0, grow=0.0105)
    return box('lean', p, (0, 0, 1), (0, 1, 0), (1, 0, 0), 0.026, 0.013, 0.005, 'leanAdjuster', 0.003)


# ---------------------------------------------------------------- straps

def hug(bvh, mid, apex, anchor_z, free=(0.12, 0.5), n=33, gap=0.0015, thick=0.007, lie=0.0, ease=4):
    """
    A strap's centreline: an arch from one anchor to the other in the plane through `mid`
    and `apex`, pulled onto the boot by ray so it lies on it, leaving the boot only at the
    ends where it runs out to its anchors. `lie` turns the band to lie flat on a sloping
    surface (the toe box) rather than square to the arch. Returns points, tangents, normals.
    """
    mid, apex = Vector(mid), Vector(apex)
    up = (apex - mid).normalized()
    zax = Vector((0, 0, 1))
    rays, reach, nrm = [], [], []
    for i in range(n):
        phi = math.pi * i / (n - 1)
        d = (zax * math.cos(phi) + up * math.sin(phi)).normalized()
        hit, hn, _, _ = bvh.ray_cast(G(mid + d * 0.4), G(-d))
        # A ray that misses is below the boot, on the run out to the anchor.
        rays.append(d)
        reach.append((Vector((hit.x, hit.z, -hit.y)) - mid).length if hit else abs(anchor_z))
        nrm.append(Vector((hn.x, hn.z, -hn.y)) if hit else d)
    # Ease out the kink where the foot meets the shaft, without ever sinking into the boot.
    eased = reach[:]
    for _ in range(ease):
        eased = [eased[0]] + [max((eased[i - 1] + eased[i] * 2 + eased[i + 1]) / 4, reach[i]) for i in range(1, n - 1)] + [eased[-1]]
        nrm = [nrm[0]] + [(nrm[i - 1] + nrm[i] * 2 + nrm[i + 1]).normalized() for i in range(1, n - 1)] + [nrm[-1]]
    pts = []
    for i in range(n):
        phi = math.pi * i / (n - 1)
        anchor = mid + zax * (anchor_z if phi < math.pi / 2 else -anchor_z)
        s = smooth(free[0], free[1], min(phi, math.pi - phi))
        pts.append(anchor.lerp(mid + rays[i] * (eased[i] + gap + thick / 2), s))
        nrm[i] = rays[i].lerp(nrm[i], s * lie).normalized()
    for _ in range(2):
        pts = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, n - 1)] + [pts[-1]]
    tan = [(pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(n)]
    nrm = [(nrm[i] - tan[i] * nrm[i].dot(tan[i])).normalized() for i in range(n)]
    return pts, tan, nrm


def band(name, path, width, thick, mat, lift=0.0, span=(0.0, 1.0)):
    """A padded band along a strap path. `width(u)` over u = 0 (outside anchor) .. 1."""
    pts, tan, nrm = path
    n = len(pts)
    frames = []
    for i in range(n):
        u = i / (n - 1)
        if u < span[0] or u > span[1]:
            continue
        A = tan[i].cross(nrm[i]).normalized()
        N = A.cross(tan[i])
        frames.append((pts[i] + N * lift, A, N, width(u) / 2, thick / 2))
    v, f = sweep(frames, thick * 0.45, 2)
    return make(name, v, f, mat)


def ratchet(name, path, u, size):
    """A buckle on the outside run of a strap: a base, an open lever lying up the strap."""
    pts, tan, nrm = path
    i = round(u * (len(pts) - 1))
    T = tan[i]
    A = T.cross(nrm[i]).normalized()
    N = A.cross(T)
    c = pts[i] + N * 0.0045
    parts = [box(name + 'base', c + N * 0.002 * size, A, N, T, 0.013 * size, 0.004 * size, 0.014 * size, 'ratchet', 0.002)]
    tilt = (T + N * 0.22).normalized()  # the lever stands a little open
    Nl = A.cross(tilt)
    lc = c + N * 0.009 * size + T * 0.012 * size
    for off in (-1, 1):  # two side arms and a crossbar: an open loop
        parts.append(box(f'{name}arm{off}', lc + A * off * 0.0095 * size, A, Nl, tilt, 0.0025 * size, 0.0028 * size, 0.021 * size, 'ratchet', 0.0015))
    parts.append(box(name + 'bar', lc + tilt * 0.019 * size, tilt, Nl, A, 0.0035 * size, 0.0028 * size, 0.012 * size, 'ratchet', 0.0015))
    parts.append(box(name + 'axle', c + N * 0.006 * size - T * 0.008 * size, T, N, A, 0.003 * size, 0.003 * size, 0.0125 * size, 'strap', 0.002))
    return parts


def teeth(name, path, u0, u1, count):
    """The ladder's ridges, below the buckle."""
    pts, tan, nrm = path
    parts = []
    for k in range(count):
        i = round((u0 + (u1 - u0) * k / max(count - 1, 1)) * (len(pts) - 1))
        A = tan[i].cross(nrm[i]).normalized()
        N = A.cross(tan[i])
        parts.append(box(f'{name}{k}', pts[i] + N * 0.0042, A, N, tan[i], 0.0075, 0.001, 0.0012, 'strap', 0.0005, 1))
    return parts


# ---------------------------------------------------------------- assembly

def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


def build():
    fixed, shaft = [], []

    # Boot.
    foot = boot_foot()
    cuff = boot_shaft()
    soles = [slab('outsole', SOLE, SOLE + 0.014, 0.0, 'outsole'),
             slab('midsole', SOLE + 0.0135, MID_TOP, 0.0012, 'midsole', lift1=0.6, r=0.005)]
    fixed += soles + [foot]
    for k in range(3):  # tread bars under the heel, the one stretch of sole that overhangs the binding
        x = 0.084 + 0.018 * k
        t = sole_t(x)
        fixed.append(box(f'lug{k}', (x, SOLE + spring(t) - 0.0008, sole_centre(t)), (1, 0, 0), (0, 1, 0), (0, 0, 1),
                         0.0055, 0.0022, sole_half(t) - 0.008, 'lugs', 0.001, 1))
    shaft.append(cuff)
    # A lacing dial on the outside of the shaft.
    shaft.append(bolt('dial', Vector(shaft_point(0.125, math.pi / 2)), (0, 0, 1), 0.013, 0.011, 'collar', 16))

    dg = bpy.context.evaluated_depsgraph_get()
    foot_bvh = BVHTree.FromObject(foot, dg)
    fixed += laces(foot_bvh)

    # The surface the straps lie on: foot and shaft together, as they stand at rest.
    both = join('both', [duplicate(o) for o in [foot, cuff] + soles])
    boot_bvh = BVHTree.FromObject(both, bpy.context.evaluated_depsgraph_get())
    bpy.data.objects.remove(both)

    # Binding chassis.
    fixed += [baseplate(), footbed(), hoop()]
    for side in (1, -1):
        z = side * (WALL_OUT + 0.0005)
        pivot = hoop_at(0.05, side)
        fixed.append(bolt(f'pivot{side}', (pivot.x, pivot.y, side * 0.0715), (0, 0, side), 0.008, 0.004))
        fixed.append(bolt(f'toebolt{side}', (-0.103, DECK + 0.011, z), (0, 0, side), 0.0055, 0.0035))

    # Ankle strap: from the hoop's sides up over the instep.
    anchor = hoop_at(0.05, 1)
    ankle = hug(boot_bvh, (0.05, anchor.y, 0), (-0.072, 0.076, 0), 0.0745, free=(0.05, 0.42), gap=0.002, ease=10)
    fixed.append(band('ankle', ankle, lambda u: 0.022 + 0.036 * smooth(0.14, 0.4, min(u, 1 - u)), 0.007, 'strap'))
    fixed.append(band('anklepad', ankle, lambda u: 0.012 + 0.022 * smooth(0.3, 0.5, min(u, 1 - u)), 0.005, 'strap', lift=0.0035, span=(0.3, 0.7)))
    fixed += ratchet('ankler', ankle, 0.17, 1.0) + teeth('anklet', ankle, 0.03, 0.11, 5)

    # Toe strap: a cap over the front of the toe box.
    toe = hug(boot_bvh, (-0.103, DECK + 0.011, 0), (-0.156, 0.03, 0), 0.0745, free=(0.04, 0.33), thick=0.006, lie=0.7)
    fixed.append(band('toe', toe, lambda u: 0.018 + 0.024 * smooth(0.16, 0.38, min(u, 1 - u)), 0.006, 'strap'))
    fixed.append(band('toepad', toe, lambda u: 0.01 + 0.016 * smooth(0.3, 0.5, min(u, 1 - u)), 0.004, 'strap', lift=0.003, span=(0.3, 0.7)))
    fixed += ratchet('toer', toe, 0.2, 0.78) + teeth('toet', toe, 0.03, 0.13, 4)

    # Highback and its forward-lean block ride with the shaft.
    shaft += [highback(), lean_block()]

    return join('fixed', fixed), join('shaft', shaft)


def duplicate(ob):
    copy = ob.copy()
    copy.data = ob.data.copy()
    bpy.context.collection.objects.link(copy)
    return copy


def triangles(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def render(directory):
    """Preview stills: a mock deck and snow, four orthographic views. Cycles, CPU."""
    os.makedirs(directory, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1100, 800
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.82, 0.95, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 1.1
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.data.angle = 0.05
    sun.rotation_euler = (math.radians(50), 0, math.radians(-50))
    scene.collection.objects.link(sun)
    deck = bpy.data.meshes.new('deck')
    deck.from_pydata([G(p) for p in ((-0.14, DECK, -0.5), (0.14, DECK, -0.5), (0.14, DECK, 0.5), (-0.14, DECK, 0.5))], [], [(0, 3, 2, 1)])
    m = bpy.data.materials.new('deckmat')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.01, 0.15, 0.11, 1)
    deck.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new('deck', deck))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    scene.collection.objects.link(cam)
    scene.camera = cam
    target = G((-0.02, 0.04, 0))
    views = {'side': ((0.0, 0.05, 1.0), 0.42), 'front34': ((-0.8, 0.45, 0.7), 0.42), 'back34': ((0.8, 0.4, 0.75), 0.42),
             'inside34': ((-0.7, 0.4, -0.8), 0.42), 'top': ((-0.001, 1.0, 0.0), 0.42), 'toe': ((-0.75, 0.3, 0.45), 0.24)}
    for name, (direction, scale) in views.items():
        d = G(direction).normalized()
        cam.location = target + d * 2
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = scale
        scene.render.filepath = os.path.join(directory, name + '.png')
        bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    fixed, shaft = build()
    print(f'fixed {triangles(fixed)} triangles, shaft {triangles(shaft)} triangles')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    fixed.select_set(True)
    shaft.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_texcoords=False, export_animations=False)
    print('wrote', OUT, os.path.getsize(OUT), 'bytes')
    if '--blend' in argv:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(argv[argv.index('--blend') + 1]))
    if '--render' in argv:
        render(os.path.abspath(argv[argv.index('--render') + 1]))


main()
