"""
The rider's rigid gear, modelled in Blender by script: writes binding.glb, goggles.glb and
mitt.glb to src/render/models/.

  python3 scripts/model-gear.py [--blend dir] [--render dir]          (pip install bpy)
  blender -b -P scripts/model-gear.py -- [--blend dir] [--render dir]

--blend also saves each scene, to carry on by hand; --render writes preview stills.
Written against Blender 5.3.

The boot and binding are written in the game's binding frame (board.ts createBinding):
origin at the ankle point the rig bolts the leg to, toe toward -X, +Y up, +Z the outside of
the foot. The other foot is this one mirrored in Z, done at load. Metres. Two objects come
out: `fixed` (binding, toe strap, the boot's foot) and `shaft` (the boot's shaft, the ankle
strap and the highback), which the rig tilts about the origin to follow the shin.

Material names are palette keys in the game (BOARD in board.ts, the kit's materials in
outfit.ts), which stay the palette: the colours here are only for previews.

Reference: product photos of current bindings, boots and goggles (Whitelines' 2026-27 gear
round-ups). What they agree on, and what is modelled: side rails sweeping up to a heel hoop,
a tall highback standing in it, an ankle strap running up at about 45 degrees from beside the
ankle with its ratchet outside, a cap strap over the toe; a boot with a deep rounded toe box
and a heel ledge; goggles with a large cylindrical lens, a thin frame and a wide strap.
A disc binding shows no mounting hardware once a boot is in it: the disc and its screws are
under the footbed. What does show is that the boot is centred across the board, toe and heel
overhanging the edges equally (board.ts bootSetback does that).
"""
import math
import os
import sys

import bpy  # before bmesh: as a pip module, bpy brings the others in
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src', 'render', 'models')

PALETTE = {
    'chassis': 0xE6E8EA, 'footbed': 0x34363A, 'strap': 0x16171A, 'ratchet': 0xF2F2F2,
    'leanAdjuster': 0x6B6233, 'boot': 0x1C1D20, 'bootCuff': 0xD9D2BD, 'collar': 0x16171A,
    'midsole': 0xD9D2BD, 'outsole': 0x1B1B1B, 'lugs': 0x7FC4A4,
    # Goggles: OUTFIT in outfit.ts. The lens takes its tint from a texture there.
    'frame': 0xEEEEEC, 'lens': 0x7C3550, 'face': 0x1D1E21, 'goggleStrap': 0xF0F0F0, 'strapEdge': 0x16171A,
    # Mitt: OUTFIT in outfit.ts.
    'mitt': 0xB5562A, 'palm': 0x17181B, 'mittSeam': 0x7A3A1C,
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


def make(name, verts, faces, mats, face_mats=None, solidify=0.0, outward=False, bevel=0.0, subsurf=0, sharp=40, uvs=None, facing=None):
    """A mesh object from game-frame points, with modifiers applied and shading set."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([G(v) for v in verts], [], faces)
    mats = [mats] if isinstance(mats, str) else mats
    for m in mats:
        me.materials.append(material(m))
    if face_mats:
        for p, i in zip(me.polygons, face_mats):
            p.material_index = i
    if uvs:  # per vertex; only for meshes that take no modifiers
        layer = me.uv_layers.new(name='UVMap')
        for loop in me.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if solidify:
        m = ob.modifiers.new('solid', 'SOLIDIFY')
        m.thickness = solidify
        m.offset = 1 if outward else 0  # outward: grow along the face normals only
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
    if facing:  # an open sheet has no outside to find: say which way one of its faces looks
        bm.faces.ensure_lookup_table()
        if bm.faces[facing[0]].normal.dot(G(facing[1])) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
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
    surface (the toe box) rather than square to the arch. Returns points, tangents, normals,
    and how far each point is held on the boot (0 at an anchor, 1 where it lies on it).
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
    pts, hold = [], []
    for i in range(n):
        phi = math.pi * i / (n - 1)
        anchor = mid + zax * (anchor_z if phi < math.pi / 2 else -anchor_z)
        s = smooth(free[0], free[1], min(phi, math.pi - phi))
        pts.append(anchor.lerp(mid + rays[i] * (eased[i] + gap + thick / 2), s))
        hold.append(s)
        nrm[i] = rays[i].lerp(nrm[i], s * lie).normalized()
    for _ in range(2):
        pts = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, n - 1)] + [pts[-1]]
    tan = [(pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(n)]
    nrm = [(nrm[i] - tan[i] * nrm[i].dot(tan[i])).normalized() for i in range(n)]
    return pts, tan, nrm, hold


def band(name, path, bvh, width, thick, mat, gap=0.002, lift=0.0, span=(0.0, 1.0), across=4):
    """
    A band along a strap path, `width(u)` wide over u = 0 (outside anchor) .. 1. Every point
    across it is dropped onto the boot by ray, so its whole underside lies `gap` off the
    surface, then it is thickened outward: it cannot cut into what it is strapped over.
    """
    pts, tan, nrm, hold = path
    n = len(pts)
    verts, rows = [], 0
    for i in range(n):
        u = i / (n - 1)
        if u < span[0] or u > span[1]:
            continue
        A = tan[i].cross(nrm[i]).normalized()
        N = A.cross(tan[i])
        for k in range(across + 1):
            base = pts[i] + A * ((2 * k / across - 1) * width(u) / 2) - N * (thick / 2)
            hit = bvh.ray_cast(G(base + N * 0.05), G(-N), 0.1)[0]
            on = Vector((hit.x, hit.z, -hit.y)) + N * gap if hit else base
            # Never below where the run to the anchor puts it, so the ends stay straight.
            if (on - base).dot(N) < 0:
                on = base
            verts.append(base.lerp(on, hold[i]) + N * lift)
        rows += 1
    w = across + 1
    faces = [(r * w + k, r * w + k + 1, (r + 1) * w + k + 1, (r + 1) * w + k) for r in range(rows - 1) for k in range(across)]
    a, b, c = (Vector(verts[q]) for q in faces[len(faces) // 2][:3])
    if (b - a).cross(c - a).dot(nrm[n // 2]) < 0:  # wound to face out, for the thickening
        faces = [f[::-1] for f in faces]
    return make(name, verts, faces, mat, solidify=thick, outward=True, sharp=50)


def ratchet(name, path, u, size):
    """A buckle on the outside run of a strap: a base, an open lever lying up the strap."""
    pts, tan, nrm, _ = path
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
    pts, tan, nrm, _ = path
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


def build_binding():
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
    # The ankle strap pivots on the hoop beside the ankle, close to the axis the shaft tilts about.
    pivot = hoop_at(0.02, 1)
    for side in (1, -1):
        z = side * (WALL_OUT + 0.0005)
        fixed.append(bolt(f'pivot{side}', (pivot.x, pivot.y, side * 0.0715), (0, 0, side), 0.008, 0.004))
        fixed.append(bolt(f'toebolt{side}', (-0.103, DECK + 0.011, z), (0, 0, side), 0.0055, 0.0035))

    # Ankle strap: from the pivots up over the front of the ankle at 45 degrees. It rides with
    # the shaft: a boot flexes under its strap, and a strap fixed to the binding would be run
    # through by the shaft every time the shin leans.
    ankle = hug(boot_bvh, (pivot.x, pivot.y, 0), (pivot.x - 0.085, pivot.y + 0.085, 0), 0.0745, free=(0.05, 0.42), ease=10)
    shaft.append(band('ankle', ankle, boot_bvh, lambda u: 0.022 + 0.04 * smooth(0.14, 0.4, min(u, 1 - u)), 0.006, 'strap'))
    shaft.append(band('anklepad', ankle, boot_bvh, lambda u: 0.012 + 0.024 * smooth(0.3, 0.5, min(u, 1 - u)), 0.004, 'strap', lift=0.006, span=(0.3, 0.7)))
    shaft += ratchet('ankler', ankle, 0.19, 1.0) + teeth('anklet', ankle, 0.04, 0.12, 5)

    # Toe strap: a cap over the front of the toe box, on the foot.
    toe = hug(boot_bvh, (-0.103, DECK + 0.011, 0), (-0.156, 0.03, 0), 0.0745, free=(0.04, 0.33), thick=0.006, lie=0.7)
    fixed.append(band('toe', toe, boot_bvh, lambda u: 0.018 + 0.024 * smooth(0.16, 0.38, min(u, 1 - u)), 0.005, 'strap'))
    fixed.append(band('toepad', toe, boot_bvh, lambda u: 0.01 + 0.016 * smooth(0.3, 0.5, min(u, 1 - u)), 0.003, 'strap', lift=0.005, span=(0.3, 0.7)))
    fixed += ratchet('toer', toe, 0.2, 0.78) + teeth('toet', toe, 0.03, 0.13, 4)

    # Highback and its forward-lean block ride with the shaft.
    shaft += [highback(), lean_block()]

    return [join('fixed', fixed), join('shaft', shaft)]


def duplicate(ob):
    copy = ob.copy()
    copy.data = ob.data.copy()
    bpy.context.collection.objects.link(copy)
    return copy


# ---------------------------------------------------------------- goggles

# In the head's frame (outfit.ts): origin at the goggles' centre on the head, -X straight
# ahead, +Y up. The frame is bent round the face about Y. Sizes from the reference photos:
# a big cylindrical lens in a thin frame, a nose cutout, a wide strap.
GOGGLE_FRONT = 0.130  # radius of the frame's front, from the head's axis
GOGGLE_BACK = 0.102  # radius at the face, where the foam sits
GOGGLE_W, GOGGLE_H = 0.235, 0.104  # round the face, and top to bottom
GOGGLE_BORDER = 0.007  # frame showing round the lens
GOGGLE_NOSE = (0.062, 0.038)  # the cutout's width at the bottom, and its height
STRAP_R = 0.116


def goggle_edge(u, grow=1.0, inset=0.0):
    """Top and bottom of the outline at arc length `u` round the face."""
    U = GOGGLE_W / 2 * grow - inset
    H = GOGGLE_H / 2 * grow - inset
    k = clamp(abs(u) / U)
    side = (1 - k**3.4) ** (1 / 3.4)  # square shoulders, round ends at the temples
    top = H * side + 0.004 * (1 - k * k) * side  # a slight arch over the brow
    cheek = 0.007 * math.exp(-((abs(u) - 0.062) / 0.03) ** 2) * side  # it dips over the cheeks
    nw, nh = GOGGLE_NOSE[0] + 2 * inset, GOGGLE_NOSE[1]
    nose = nh * (0.5 + 0.5 * math.cos(math.pi * clamp(abs(u) / (nw / 2)))) ** 0.75
    return top, -H * side - cheek + nose * side


def goggle_point(u, v, r):
    """Bent round the face: `u` is arc length at the front radius. A little curve up and down too."""
    a = u / GOGGLE_FRONT
    rr = r - v * v / (2 * 0.2)
    return (-rr * math.cos(a), v, rr * math.sin(a))


def goggle_loop(r, grow=1.0, inset=0.0, n=44):
    U = GOGGLE_W / 2 * grow - inset
    us = spread(-U, U, n)
    top = [(u, goggle_edge(u, grow, inset)[0]) for u in us]
    bottom = [(u, goggle_edge(u, grow, inset)[1]) for u in reversed(us[1:-1])]
    return [goggle_point(u, v, r) for u, v in top + bottom]


def build_goggles():
    parts = []
    # Lens: a sheet with UVs running 0 at its bottom to 1 at its top, for the tint in outfit.ts.
    U = GOGGLE_W / 2 - GOGGLE_BORDER
    us = spread(-U, U, 28)
    rows = 6
    verts, uvs = [], []
    lo = min(goggle_edge(u, inset=GOGGLE_BORDER)[1] for u in us)
    hi = max(goggle_edge(u, inset=GOGGLE_BORDER)[0] for u in us)
    for u in us:
        top, bottom = goggle_edge(u, inset=GOGGLE_BORDER)
        for k in range(rows + 1):
            v = bottom + (top - bottom) * k / rows
            verts.append(goggle_point(u, v, GOGGLE_FRONT + 0.002))
            uvs.append((0.5 + u / (2 * U), (v - lo) / (hi - lo)))
    w = rows + 1
    faces = [((j + 1) * w + k, (j + 1) * w + k + 1, j * w + k + 1, j * w + k) for j in range(len(us) - 1) for k in range(rows)]
    parts.append(make('lens', verts, faces, 'lens', uvs=uvs, sharp=80, facing=(len(faces) // 2, (-1, 0, 0))))

    # Frame: a lip under the lens's edge, the front face, the wall back toward the face, foam.
    rings = [goggle_loop(GOGGLE_FRONT - 0.002, inset=GOGGLE_BORDER + 0.002), goggle_loop(GOGGLE_FRONT + 0.0005, inset=GOGGLE_BORDER - 0.001),
             goggle_loop(GOGGLE_FRONT, grow=1.0), goggle_loop(GOGGLE_FRONT - 0.004, grow=1.025),
             goggle_loop(GOGGLE_FRONT - 0.018, grow=1.05), goggle_loop(GOGGLE_BACK + 0.004, grow=1.06), goggle_loop(GOGGLE_BACK - 0.004, grow=1.05)]
    v, f = loft(rings, cap=False)
    n = len(rings[0])
    face_mats = [1 if j >= len(rings) - 2 else 0 for j in range(len(rings) - 1) for _ in range(n)]
    parts.append(make('frame', v, f, ['frame', 'face'], face_mats, sharp=38, facing=(n + n // 4, (-1, 0, 0))))

    # Strap: from inside the frame's sides round the back of the head, dark edges top and bottom.
    # It leaves the frame no wider than the frame and is out at the head's width by the ears.
    a0, seg = 0.8, 36
    for name, mat, y0, y1 in (('strap', 'goggleStrap', -0.017, 0.017), ('edge-top', 'strapEdge', 0.017, 0.021), ('edge-bottom', 'strapEdge', -0.021, -0.017)):
        ring = []
        for i in range(seg + 1):
            a = a0 + (math.tau - 2 * a0) * i / seg
            r = STRAP_R - 0.009 * (1 - smooth(a0, 1.45, min(a, math.tau - a)))
            ring.append([(-r * math.cos(a), y, r * math.sin(a)) for y in (y0, y1)])
        v, f = loft(ring, closed=False, cap=False)
        parts.append(make(name, v, f, mat, solidify=0.0025, sharp=60))
    return [join('goggles', parts)]


# ---------------------------------------------------------------- mitt

# The mitt, in the hand frame rig.ts sets: origin at the wrist, +Y to the fingertips, +Z the back
# of the hand, thumb toward +X (the other hand is this one mirrored in X, at load).
# (y, half-width, depth to the back, depth to the palm, centre toward the palm): a short cuff
# that goes up inside the sleeve, a cinched wrist, a flat hand about twice as wide as it is thick
# with the fingers curled, so it reads as a hand at rest rather than a paddle or a boxing glove.
# The fingertips curl to 4 cm from the hand's plane on the palm side, which is what a grab
# leaves between the hand and the deck (rig.ts DECK_HAND_Y): they touch it, the palm is cupped.
MITT = [(-0.110, 0.046, 0.030, 0.028, 0.0), (-0.060, 0.047, 0.031, 0.029, 0.0), (-0.030, 0.048, 0.031, 0.029, 0.0),
        (-0.010, 0.040, 0.025, 0.023, 0.0), (0.012, 0.050, 0.030, 0.026, 0.0), (0.040, 0.056, 0.032, 0.027, 0.0),
        (0.072, 0.057, 0.031, 0.026, 0.004), (0.100, 0.052, 0.026, 0.024, 0.011), (0.117, 0.042, 0.019, 0.020, 0.017),
        (0.127, 0.024, 0.010, 0.012, 0.022)]
MITT_WRIST = 0.0  # the seam the palm leather starts from
MITT_TIP = 0.108  # above this the leather wraps over the fingertips onto the back
MITT_AROUND = 28  # points round the hand; the wrist's gathers are one per pair
MITT_ELASTIC = -0.010  # where the wrist elastic sits
MITT_FOLDS = ((0.082, 0.005, 0.0055), (0.103, 0.004, 0.003))  # (y, half-width, depth) of the creases the curled fingers fold into the palm


def mitt_at(y):
    return [curve([(r[0], r[k]) for r in MITT], y) for k in (1, 2, 3, 4)]


def mitt_relief(y, a):
    """m the surface stands off the plain section: knuckles, finger creases, the elastic's gathers."""
    c = math.cos(a)
    bump = lambda at, w: math.exp(-((y - at) / w) ** 2)
    palm = smooth(-0.1, 0.6, -c)  # round onto the sides, so the outline shows them too
    r = -sum(depth * bump(at, w) for at, w, depth in MITT_FOLDS) * palm
    r += 0.003 * smooth(0.2, 0.8, c) * bump(0.086, 0.012)  # the knuckles, one ridge under the shell
    r += 0.0026 * math.sin(MITT_AROUND / 2 * a) * bump(MITT_ELASTIC, 0.011)
    return r


def mitt_point(y, a, grow=0.0):
    """Round the section at `y`: a = 0 is the back of the hand, a quarter turn the thumb side."""
    w, back, palm, cz = mitt_at(y)
    grow += mitt_relief(y, a)
    e = 2 / 2.7  # boxy
    c, sn = math.cos(a), math.sin(a)
    x = (w + grow) * math.copysign(abs(sn) ** e, sn)
    z = ((back if c > 0 else palm) + grow) * math.copysign(abs(c) ** e, c) - cz
    return (x, y, z)


def on_mitt(bvh, x, y, lift):
    """The point on the back of the hand over (x, y), lifted off it along the surface."""
    hit, n, _, _ = bvh.ray_cast(G((x, y, 0.2)), G((0, 0, -1)))
    return Vector((hit.x, hit.z, -hit.y)) + Vector((n.x, n.z, -n.y)) * lift


def snap(bvh, p, lift):
    """The nearest point of a built surface to `p`, lifted off it: subdivision pulls the surface in from the drawn section."""
    hit, n, _, _ = bvh.find_nearest(G(p))
    return Vector((hit.x, hit.z, -hit.y)) + Vector((n.x, n.z, -n.y)) * lift


def welt(name, bvh, path, width, thick, mat):
    """A strip lying on the back of the hand along an (x, y) path: a seam, the zip's tape."""
    # Close stations, and three points across: the hand curves under it both ways.
    fine = [path[0]]
    for a, b in zip(path, path[1:]):
        steps = max(1, round(math.dist(a, b) / 0.003))
        fine += [(a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps) for k in range(1, steps + 1)]
    verts = []
    for i, (x, y) in enumerate(fine):
        (xa, ya), (xb, yb) = fine[max(i - 1, 0)], fine[min(i + 1, len(fine) - 1)]
        t = Vector((xb - xa, yb - ya)).normalized()
        for side in (-1, 0, 1):
            verts.append(on_mitt(bvh, x - t.y * side * width / 2, y + t.x * side * width / 2, 0.0005))
    faces = [(3 * i + k, 3 * i + k + 1, 3 * i + k + 4, 3 * i + k + 3) for i in range(len(fine) - 1) for k in (0, 1)]
    return make(name, verts, faces, mat, solidify=thick, sharp=50)  # thickened both ways: a closed strip


def thumb_frame(t):
    """Centre and section axes along the thumb: out of the palm's side, then curling in toward the fingers."""
    p0, p1, p2 = Vector((0.036, 0.002, -0.009)), Vector((0.073, 0.020, -0.010)), Vector((0.086, 0.066, -0.023))
    u = clamp(t)
    c = p0 * (1 - u) ** 2 + p1 * (2 * u * (1 - u)) + p2 * u ** 2
    axis = ((p1 - p0) * (1 - u) + (p2 - p1) * u).normalized()
    c += axis * ((t - u) * 0.08)  # below the base it runs straight on into the hand
    A = axis.cross(Vector((0, 0, 1))).normalized()  # away from the hand
    return c, A, A.cross(axis)  # ...and toward its back


THUMB = [(-0.15, 0.014), (0.0, 0.0195), (0.14, 0.0175), (0.3, 0.0165), (0.44, 0.016), (0.53, 0.0155), (0.6, 0.0155), (0.67, 0.0155),
         (0.78, 0.015), (0.88, 0.0135), (0.94, 0.011), (0.98, 0.0075), (1.0, 0.003)]  # (along, radius)
THUMB_JOINT = 0.6  # where it creases on the palm side


def thumb_point(t, a, grow=0.0):
    """a = 0 is the side away from the hand, a quarter turn the back."""
    c, A, B = thumb_frame(t)
    r = curve(THUMB, t) + grow - 0.0035 * smooth(0.0, 0.8, -math.sin(a)) * math.exp(-((t - THUMB_JOINT) / 0.06) ** 2)
    return tuple(c + (A * math.cos(a) + B * math.sin(a) * 0.86) * r)  # flatter than it is wide


def build_mitt():
    n = MITT_AROUND
    ys = [-0.110, -0.085, -0.060, -0.042, -0.028, -0.021, -0.014, -0.007, 0.0, 0.007, 0.016, 0.028, 0.040, 0.056, 0.068, 0.076,
          0.082, 0.088, 0.094, 0.099, 0.103, 0.108, 0.118, 0.127]
    rings = [[mitt_point(y, math.tau * (i + 0.5) / n) for i in range(n)] for y in ys]
    v, f = loft(rings)
    mats = []
    for j in range(len(ys) - 1):
        for i in range(n):
            a = math.tau * (i + 1) / n
            leather = ys[j] >= MITT_WRIST and (math.cos(a) < -0.2 or ys[j] >= MITT_TIP)
            mats.append(1 if leather else 0)
    mats += [0, 1]  # the caps: cuff end, fingertips
    hand = make('hand', v, f, ['mitt', 'palm'], mats, subsurf=1, sharp=60)

    # Thumb: a lobe off the side of the palm, bowed out and curling back in, creased at its joint.
    # Leather inside, shell outside, a welt down the outside where the two are sewn.
    m = 12
    rings = [[thumb_point(t, math.tau * (i + 0.5) / m) for i in range(m)] for t, _ in THUMB]
    v, f = loft(rings)
    mats = [1 if math.sin(math.tau * (i + 1) / m) < 0.1 else 0 for _ in range(len(THUMB) - 1) for i in range(m)] + [1, 1]
    thumb = make('thumb', v, f, ['mitt', 'palm'], mats, subsurf=1, sharp=60)
    ts = [0.12 + 0.76 * i / 16 for i in range(17)]
    edge = math.pi / m  # where the leather stops on the outside
    on_thumb = BVHTree.FromObject(thumb, bpy.context.evaluated_depsgraph_get())
    v, f = loft([[snap(on_thumb, thumb_point(t, edge + k), 0.0003) for t in ts] for k in (-0.09, 0.09)], closed=False, cap=False)
    thumb_seam = make('thumbseam', v, f, 'mittSeam', solidify=0.0008, sharp=50)

    bvh = BVHTree.FromObject(hand, bpy.context.evaluated_depsgraph_get())
    parts = [hand, thumb, thumb_seam]
    # The wrist seam, right round; the seams of the back panel; the diagonal zip and its puller.
    v, f = loft([[snap(bvh, mitt_point(MITT_WRIST + k, math.tau * i / 56), 0.0003) for i in range(56)] for k in (-0.0015, 0.0015)], cap=False)
    parts.append(make('wristseam', v, f, 'mittSeam', solidify=0.0008, sharp=50))
    across = [(x, 0.09 + 0.006 * math.cos(x / 0.045 * 1.4)) for x in spread(-0.045, 0.043, 14)]
    parts.append(welt('seam-across', bvh, across, 0.003, 0.0008, 'mittSeam'))
    down = [(-0.012 + 0.004 * t, 0.094 - 0.046 * t) for t in [i / 8 for i in range(9)]]
    parts.append(welt('seam-down', bvh, down, 0.003, 0.0008, 'mittSeam'))
    zip_path = [(0.03 - 0.068 * t, 0.014 + 0.026 * t) for t in [i / 10 for i in range(11)]]
    parts.append(welt('zip', bvh, zip_path, 0.008, 0.0014, 'palm'))
    end = on_mitt(bvh, zip_path[-1][0] + 0.004, zip_path[-1][1] + 0.006, 0.0025)
    parts.append(box('puller', end, (0.95, 0.3, 0), (-0.3, 0.95, 0), (0, 0, 1), 0.004, 0.008, 0.0018, 'palm', r=0.0015))
    return [join('mitt', parts)]


# ---------------------------------------------------------------- output

def triangles(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def export(name, objects):
    path = os.path.join(OUT, name)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_texcoords=True, export_animations=False)
    print(name, ', '.join(f'{ob.name} {triangles(ob)} triangles' for ob in objects), f'- {os.path.getsize(path)} bytes')


def stage():
    """Light and camera for preview stills. Cycles, on the CPU."""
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
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def shoot(cam, directory, views, target):
    for name, (direction, scale) in views.items():
        d = G(direction).normalized()
        cam.location = G(target) + d * 2
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = scale
        bpy.context.scene.render.filepath = os.path.join(directory, name + '.png')
        bpy.ops.render.render(write_still=True)


def mock_deck():
    """The board under the front binding, where the game puts it: for previews only."""
    setback, duck, half = 0.025, 0.26, 0.1364  # board.ts bootSetback, stanceFront; half-width at the foot
    c, s = math.cos(duck), math.sin(duck)
    corners = []
    for bx, bz in ((-half, -0.3), (half, -0.3), (half, 0.3), (-half, 0.3)):
        x, z = bx - setback, bz  # from the ankle, still in the board's axes
        corners.append((x * c - z * s, DECK, x * s + z * c))
    deck = bpy.data.meshes.new('deck')
    deck.from_pydata([G(p) for p in corners], [], [(0, 3, 2, 1)])
    m = bpy.data.materials.new('deckmat')
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.01, 0.15, 0.11, 1)
    deck.materials.append(m)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('deck', deck))


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    option = lambda flag: os.path.abspath(argv[argv.index(flag) + 1]) if flag in argv else None
    os.makedirs(OUT, exist_ok=True)
    for name, build, views, target in (
        ('binding', build_binding, {'side': ((0.0, 0.05, 1.0), 0.42), 'front34': ((-0.8, 0.45, 0.7), 0.42), 'back34': ((0.8, 0.4, 0.75), 0.42),
                                    'inside34': ((-0.7, 0.4, -0.8), 0.42), 'top': ((-0.001, 1.0, 0.0), 0.5), 'toe': ((-0.75, 0.3, 0.45), 0.24)}, (-0.02, 0.04, 0)),
        ('goggles', build_goggles, {'front': ((-1.0, 0.0, 0.0), 0.3), 'front34': ((-0.8, 0.15, 0.6), 0.3), 'side': ((0.0, 0.0, 1.0), 0.3),
                                    'top': ((-0.001, 1.0, 0.0), 0.3)}, (-0.05, 0, 0)),
        ('mitt', build_mitt, {'back': ((0.0, 0.0, 1.0), 0.36), 'palm': ((0.0, 0.0, -1.0), 0.36), 'side': ((1.0, 0.0, 0.0), 0.36),
                              'back34': ((0.6, 0.5, 0.7), 0.36), 'palm34': ((0.6, 0.3, -0.8), 0.36), 'tip': ((-0.5, 0.8, 0.5), 0.36)}, (0.01, 0.01, 0)),
    ):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        _materials.clear()
        objects = build()
        export(name + '.glb', objects)
        if option('--blend'):
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(option('--blend'), name + '.blend'))
        if option('--render'):
            os.makedirs(os.path.join(option('--render'), name), exist_ok=True)
            cam = stage()
            if name == 'binding':
                mock_deck()
            shoot(cam, os.path.join(option('--render'), name), views, target)


main()
