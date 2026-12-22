"""
build_photographer.py — Protagonista de Foto-Film Calella 3D (low-poly, amb rig i animacions).

Genera el fotògraf/a jugable seguint docs/guia_estil_blender_claude.md i la portada:
jaqueta blau marí (#1e3a5f), pantalons pissarra (#1e293b), motxilla fotogràfica i
càmera penjada al coll. Totes les peces personalitzables són malles separades
(visibilitat a Three.js) i els materials tenen noms fixos (M_Jacket, M_Pants...)
perquè el joc els pugui recolorir segons el Full del personatge.

Execució (Blender com a mòdul o Blender clàssic):
    python blender/build_photographer.py
    blender -b -P blender/build_photographer.py
Després comprimeix amb Draco:
    npx @gltf-transform/cli draco blender/export/photographer_raw.glb public/models/photographer.glb

Convencions:
  * Blender: Z amunt, el personatge mira cap a +Y (a glTF/Three queda mirant cap a -Z).
  * La dreta del personatge és +X.
  * Pell rígida (cada vèrtex pertany a un sol os): estètica low-poly facetada.
  * L'os «Camera» és el sòcol on Three.js hi enganxa la càmera equipable.
"""

from __future__ import annotations

import math
import os
import sys

import bpy
import bmesh  # noqa: E402  (cal carregar bpy abans)
from mathutils import Euler, Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "export")
OUT_GLB = os.path.join(OUT_DIR, "photographer_raw.glb")
FPS = 30

# ---------------------------------------------------------------------------
# Materials (colors per defecte; el joc recoloreja els marcats com a «personalitzables»)
# ---------------------------------------------------------------------------

def hex_rgba(h: str, a: float = 1.0):
    h = h.lstrip("#")
    srgb = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)


MATERIALS = {
    # personalitzables
    "M_Jacket": ("#a9713a", 0.82, 0.0),
    "M_JacketDark": ("#8a5a2d", 0.85, 0.0),
    "M_Shirt": ("#ece8e1", 0.88, 0.0),
    "M_Pants": ("#7a7148", 0.88, 0.0),
    "M_PantsDark": ("#655d3a", 0.88, 0.0),
    "M_Skin": ("#e8b48c", 0.62, 0.0),
    "M_Hair": ("#231c1a", 0.7, 0.0),
    "M_Hat": ("#7d6440", 0.88, 0.0),
    "M_HatDark": ("#66502f", 0.88, 0.0),
    "M_Strap": ("#4f3122", 0.7, 0.0),
    "M_Backpack": ("#77713f", 0.88, 0.0),
    "M_BackpackDark": ("#5f5a32", 0.88, 0.0),
    "M_Shoe": ("#8a4f2a", 0.72, 0.0),
    # fixos
    "M_HatFront": ("#f1ece2", 0.88, 0.0),
    "M_Sole": ("#3a2a20", 0.9, 0.0),
    "M_SoleLight": ("#efebe4", 0.9, 0.0),
    "M_Sock": ("#e4ded2", 0.92, 0.0),
    "M_Eye": ("#1a1412", 0.25, 0.0),
    "M_EyeLight": ("#ffffff", 0.3, 0.0),
    "M_Mouth": ("#9c4f3f", 0.7, 0.0),
    "M_Metal": ("#b9b2a6", 0.4, 0.5),
    "M_Frame": ("#292524", 0.5, 0.0),
    "M_LensClear": ("#bae6fd", 0.15, 0.4),
    "M_LensSun": ("#0c0a09", 0.15, 0.4),
    "M_Tripod": ("#78716c", 0.35, 0.6),
}


def make_materials():
    mats = {}
    for name, (col, rough, metal) in MATERIALS.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = hex_rgba(col)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if name == "M_LensClear":
            bsdf.inputs["Alpha"].default_value = 0.55
            try:
                m.surface_render_method = "BLENDED"
            except AttributeError:
                m.blend_method = "BLEND"
        mats[name] = m
    return mats


# ---------------------------------------------------------------------------
# Primitives (low-poly suau: poques cares, normals suavitzades i arestes vives on toca)
# ---------------------------------------------------------------------------

def lerp(a, b, t):
    return a + (b - a) * t


def smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def table(rows, z):
    """Interpola una taula de files (z, a, b, ...) ordenada per z."""
    if z <= rows[0][0]:
        return rows[0][1:]
    for r0, r1 in zip(rows, rows[1:]):
        if z <= r1[0]:
            t = (z - r0[0]) / (r1[0] - r0[0])
            return tuple(lerp(p, q_, t) for p, q_ in zip(r0[1:], r1[1:]))
    return rows[-1][1:]


def densify(rows, sub=3):
    """Catmull-Rom entre files: les seccions queden arrodonides, sense esglaons."""
    out = []
    for i in range(len(rows) - 1):
        p0, p1, p2, p3 = rows[max(i - 1, 0)], rows[i], rows[i + 1], rows[min(i + 2, len(rows) - 1)]
        for s in range(sub):
            t = s / sub
            out.append(tuple(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                for a, b, c, d in zip(p0, p1, p2, p3)))
    out.append(tuple(rows[-1]))
    return out


def sup(a, rx, ry, p=2.3):
    """Punt d'una superel·lipse; angle 0 = endavant (+Y), positiu cap a la dreta (+X)."""
    s, c = math.sin(a), math.cos(a)
    e = 2 / p
    return rx * math.copysign(abs(s) ** e, s), ry * math.copysign(abs(c) ** e, c)


class Builder:
    """Acumula geometria d'una malla amb material per cara i pesos d'ossos per vèrtex."""

    def __init__(self, name: str):
        self.name = name
        self.verts: list[tuple[float, float, float]] = []
        self.weights: list[dict[str, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.fmat: list[str] = []

    def _add(self, verts, faces, mat, bone, closed=True):
        verts = [Vector(v) for v in verts]
        # Orientació: volum amb signe (peces tancades) o direcció respecte al centre (obertes)
        ctr = sum(verts, Vector()) / len(verts)
        s = 0.0
        for f in faces:
            p0 = verts[f[0]] - ctr
            for i in range(1, len(f) - 1):
                n = (verts[f[i]] - verts[f[0]]).cross(verts[f[i + 1]] - verts[f[0]])
                s += n.dot(p0) if closed else math.copysign(n.length, n.dot(p0))
        if s < 0:
            faces = [tuple(reversed(f)) for f in faces]
        base = len(self.verts)
        for v in verts:
            self.verts.append(tuple(v))
            w = bone(v) if callable(bone) else bone
            self.weights.append({w: 1.0} if isinstance(w, str) else w)
        for f in faces:
            self.faces.append(tuple(base + i for i in f))
            self.fmat.append(mat)

    def loft(self, rings, mat, bone, n=14, sub=2, p=2.3, caps=True):
        """Seccions al llarg de Z: (z, rx, ry, cx, cy)."""
        rings = densify(rings, sub) if sub > 1 else rings
        verts, faces = [], []
        for (z, rx, ry, cx, cy) in rings:
            for k in range(n):
                x, y = sup((k + 0.5) / n * math.tau, max(rx, 1e-4), max(ry, 1e-4), p)
                verts.append((cx + x, cy + y, z))
        for r in range(len(rings) - 1):
            for k in range(n):
                a, b = r * n + k, r * n + (k + 1) % n
                faces.append((a, b, b + n, a + n))
        if caps:
            faces.append(tuple(reversed(range(n))))
            last = (len(rings) - 1) * n
            faces.append(tuple(range(last, last + n)))
        self._add(verts, faces, mat, bone)

    def sheet(self, outer, inner, mat, bone, wrap=False):
        """Làmina amb gruix a partir de dues graelles (files x columnes) de punts."""
        R, C = len(outer), len(outer[0])
        verts = [p for row in outer for p in row] + [p for row in inner for p in row]
        o = R * C
        faces = []
        cols = C if wrap else C - 1
        for r in range(R - 1):
            for k in range(cols):
                a, b = r * C + k, r * C + (k + 1) % C
                faces.append((a, b, b + C, a + C))
                faces.append((o + a + C, o + b + C, o + b, o + a))
        for k in range(cols):
            a, b = k, (k + 1) % C
            faces.append((b, a, o + a, o + b))
            a, b = (R - 1) * C + k, (R - 1) * C + (k + 1) % C
            faces.append((a, b, o + b, o + a))
        if not wrap:
            for r in range(R - 1):
                a, b = r * C, (r + 1) * C
                faces.append((a, b, o + b, o + a))
                a, b = r * C + C - 1, (r + 1) * C + C - 1
                faces.append((b, a, o + a, o + b))
        self._add(verts, faces, mat, bone)

    def rbox(self, center, size, mat, bone, bevel=0.01, rot=None, taper=(1.0, 1.0), seg=2):
        """Caixa amb cantells arrodonits; `rot` és una Matrix 3x3; `taper` escala la cara de dalt."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            k = taper if v.co.z > 0 else (1.0, 1.0)
            v.co = Vector((v.co.x * size[0] * k[0], v.co.y * size[1] * k[1], v.co.z * size[2]))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.45), segments=seg, profile=0.5, affect="EDGES")
        bm.verts.index_update()
        rot = rot or Matrix.Identity(3)
        verts = [Vector(center) + rot @ v.co for v in bm.verts]
        faces = [tuple(v.index for v in f.verts) for f in bm.faces]
        bm.free()
        self._add(verts, faces, mat, bone)

    def ribbon(self, pts, width, thick, mat, bone, normals, sub=4):
        """Cinta plana que segueix una corba; `normals` = direcció cap enfora a cada punt."""
        rows = densify([tuple(p) + tuple(m) for p, m in zip(pts, normals)], sub)
        P = [Vector(r[:3]) for r in rows]
        N = [Vector(r[3:]).normalized() for r in rows]
        verts, faces = [], []
        for i, (c, m) in enumerate(zip(P, N)):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            side = t.cross(m).normalized() * (width / 2)
            up = side.cross(t).normalized() * (thick / 2)
            verts += [c - side - up, c + side - up, c + side + up, c - side + up]
        for i in range(len(P) - 1):
            for k in range(4):
                a, b = i * 4 + k, i * 4 + (k + 1) % 4
                faces.append((a, b, b + 4, a + 4))
        faces.append((3, 2, 1, 0))
        e = (len(P) - 1) * 4
        faces.append((e, e + 1, e + 2, e + 3))
        self._add(verts, faces, mat, bone)

    def tube(self, pts, mat, bone, n=8, sub=3):
        """Tub de radi variable: punts (x, y, z, r)."""
        rows = densify(pts, sub)
        P = [Vector(r[:3]) for r in rows]
        verts, faces = [], []
        ref = Vector((1, 0, 0))
        for i, c in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            u = (ref - t * ref.dot(t)).normalized()
            v = t.cross(u)
            for k in range(n):
                a = (k + 0.5) / n * math.tau
                verts.append(c + (u * math.cos(a) + v * math.sin(a)) * max(rows[i][3], 1e-4))
        for i in range(len(P) - 1):
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                faces.append((a, b, b + n, a + n))
        faces.append(tuple(reversed(range(n))))
        e = (len(P) - 1) * n
        faces.append(tuple(range(e, e + n)))
        self._add(verts, faces, mat, bone)

    def ball(self, center, radii, mat, bone, segs=10, rings=7, rot=None):
        rot = rot or Matrix.Identity(3)
        C = Vector(center)
        verts = [C + rot @ Vector((0, 0, -radii[2]))]
        for r in range(1, rings):
            phi = -math.pi / 2 + r * math.pi / rings
            for s in range(segs):
                th = (s + 0.5) / segs * math.tau
                verts.append(C + rot @ Vector((radii[0] * math.cos(phi) * math.cos(th), radii[1] * math.cos(phi) * math.sin(th), radii[2] * math.sin(phi))))
        verts.append(C + rot @ Vector((0, 0, radii[2])))
        top = len(verts) - 1
        faces = [(0, 1 + (s + 1) % segs, 1 + s) for s in range(segs)]
        for r in range(rings - 2):
            for s in range(segs):
                a, b = 1 + r * segs + s, 1 + r * segs + (s + 1) % segs
                faces.append((a, b, b + segs, a + segs))
        last = 1 + (rings - 2) * segs
        faces += [(last + s, last + (s + 1) % segs, top) for s in range(segs)]
        self._add(verts, faces, mat, bone)


# ---------------------------------------------------------------------------
# Esquelet
# ---------------------------------------------------------------------------

SH_X = 0.225     # espatlles
LEG_X = 0.105    # cames
Z_HIP = 0.92
Z_SPINE = 1.06
Z_CHEST = 1.24
Z_NECK = 1.45
Z_HEAD = 1.54
Z_TOP = 1.86
Z_SHOULDER = 1.41
Z_ELBOW = 1.13
Z_WRIST = 0.88
Z_HAND_END = 0.77
Z_KNEE = 0.51
Z_ANKLE = 0.09
CAM_REST = Vector((0.0, 0.25, 1.17))

# nom, cap, cua, pare, tipus d'orientació ('down' | 'up' | 'fwd')
BONES = [
    ("Root", (0, 0, 0), (0, 0.15, 0), None, "fwd"),
    ("Hips", (0, 0, Z_HIP), (0, 0, Z_SPINE), "Root", "up"),
    ("Spine", (0, 0, Z_SPINE), (0, 0, Z_CHEST), "Hips", "up"),
    ("Chest", (0, 0, Z_CHEST), (0, 0, Z_NECK), "Spine", "up"),
    ("Neck", (0, 0, Z_NECK), (0, 0, Z_HEAD), "Chest", "up"),
    ("Head", (0, 0, Z_HEAD), (0, 0, Z_TOP), "Neck", "up"),
    ("Camera", tuple(CAM_REST), tuple(CAM_REST + Vector((0, 0.1, 0))), "Chest", "fwd"),
]
for side, sx in (("R", 1), ("L", -1)):
    BONES += [
        (f"UpperArm.{side}", (sx * SH_X, 0, Z_SHOULDER), (sx * SH_X, 0, Z_ELBOW), "Chest", "down"),
        (f"LowerArm.{side}", (sx * SH_X, 0, Z_ELBOW), (sx * SH_X, 0, Z_WRIST), f"UpperArm.{side}", "down"),
        (f"Hand.{side}", (sx * SH_X, 0, Z_WRIST), (sx * SH_X, 0, Z_HAND_END), f"LowerArm.{side}", "down"),
        (f"UpperLeg.{side}", (sx * LEG_X, 0, Z_HIP), (sx * LEG_X, 0, Z_KNEE), "Hips", "down"),
        (f"LowerLeg.{side}", (sx * LEG_X, 0, Z_KNEE), (sx * LEG_X, 0, Z_ANKLE), f"UpperLeg.{side}", "down"),
        (f"Foot.{side}", (sx * LEG_X, 0, Z_ANKLE), (sx * LEG_X, 0.15, 0.03), f"LowerLeg.{side}", "fwd"),
    ]


def build_armature():
    arm_data = bpy.data.armatures.new("PhotographerRig")
    arm = bpy.data.objects.new("PhotographerRig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, head, tail, parent, kind in BONES:
        eb = arm_data.edit_bones.new(name)
        eb.head, eb.tail = Vector(head), Vector(tail)
        # Eixos locals coherents: X local = +X del món (dreta del personatge)
        if kind == "down":
            eb.align_roll(Vector((0, 1, 0)))
        elif kind == "up":
            eb.align_roll(Vector((0, -1, 0)))
        else:
            eb.align_roll(Vector((0, 0, 1)))
        if parent:
            eb.parent = arm_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return arm


# ---------------------------------------------------------------------------
# Pesos d'ossos (transicions suaus a les articulacions)
# ---------------------------------------------------------------------------

def mix(a, b, t):
    """Pes `t` cap a l'os b i la resta a l'os a."""
    if t <= 0.001:
        return {a: 1.0}
    if t >= 0.999:
        return {b: 1.0}
    return {a: 1.0 - t, b: t}


def torso_w(v):
    x, _, z = v
    if z < 0.90:  # faldons: acompanyen una mica les cuixes en caminar
        t = 0.55 * smooth(0.90, 0.80, z) if z > 0.80 else 0.55
        r = smooth(-0.07, 0.07, x)
        return {"Hips": 1 - t, "UpperLeg.R": t * r + 1e-4, "UpperLeg.L": t * (1 - r) + 1e-4}
    if z < Z_SPINE + 0.09:
        return mix("Hips", "Spine", smooth(Z_SPINE - 0.08, Z_SPINE + 0.08, z))
    return mix("Spine", "Chest", smooth(Z_CHEST - 0.07, Z_CHEST + 0.07, z))


def arm_w(side):
    def f(v):
        z = v[2]
        if z > Z_ELBOW + 0.06:
            return mix(f"UpperArm.{side}", "Chest", 0.55 * smooth(1.40, 1.45, z))
        if z > Z_WRIST + 0.05:
            return mix(f"UpperArm.{side}", f"LowerArm.{side}", smooth(Z_ELBOW + 0.045, Z_ELBOW - 0.045, z) if z < Z_ELBOW + 0.045 else 0)
        return mix(f"LowerArm.{side}", f"Hand.{side}", smooth(Z_WRIST + 0.015, Z_WRIST - 0.015, z) if z < Z_WRIST + 0.015 else 0)
    return f


def leg_w(side):
    def f(v):
        z = v[2]
        if z > Z_KNEE + 0.08:
            return mix(f"UpperLeg.{side}", "Hips", 0.7 * smooth(0.82, 0.93, z))
        if z > 0.16:
            return mix(f"UpperLeg.{side}", f"LowerLeg.{side}", smooth(Z_KNEE + 0.06, Z_KNEE - 0.06, z) if z < Z_KNEE + 0.06 else 0)
        return mix(f"LowerLeg.{side}", f"Foot.{side}", smooth(0.135, 0.085, z) if z < 0.135 else 0)
    return f


def neck_w(v):
    return mix("Chest", "Neck", smooth(1.42, 1.48, v[2])) if v[2] < 1.49 else mix("Neck", "Head", smooth(1.50, 1.56, v[2]))


def back_w(v):  # cabell llarg i trena: del cap al pit
    return mix("Chest", "Head", smooth(1.36, 1.56, v[2]))


# `smooth` amb els extrems invertits (e0 > e1) també serveix: 1 per sota, 0 per sobre.

# ---------------------------------------------------------------------------
# Superfícies de referència: tors i cap
# ---------------------------------------------------------------------------

TORSO = densify([  # z, rx, ry, cy
    (0.62, 0.180, 0.128, 0.0),
    (0.80, 0.174, 0.120, 0.0),
    (0.90, 0.172, 0.116, 0.0),
    (1.00, 0.160, 0.108, 0.0),
    (1.12, 0.158, 0.110, 0.002),
    (1.22, 0.170, 0.118, 0.004),
    (1.32, 0.180, 0.120, 0.0),
    (1.385, 0.172, 0.108, -0.004),
    (1.425, 0.135, 0.086, -0.008),
    (1.455, 0.082, 0.068, -0.010),
], 5)


def torso_pt(a, z, off=0.0):
    rx, ry, cy = table(TORSO, z)
    x, y = sup(a, rx + off, ry + off, 2.5)
    return Vector((x, y + cy, z))


def torso_n(a, z):
    d = torso_pt(a + 0.05, z) - torso_pt(a - 0.05, z)
    return Vector((-d.y, d.x, 0)).normalized() * (1 if Vector((-d.y, d.x, 0)).dot(torso_pt(a, z)) > 0 else -1)


HEAD = densify([  # z, rx, ry, cy
    (1.492, 0.030, 0.028, 0.050),
    (1.500, 0.056, 0.054, 0.042),
    (1.525, 0.083, 0.088, 0.026),
    (1.565, 0.103, 0.115, 0.010),
    (1.615, 0.115, 0.131, 0.003),
    (1.675, 0.120, 0.138, 0.0),
    (1.735, 0.119, 0.137, -0.003),
    (1.785, 0.103, 0.119, -0.005),
    (1.818, 0.071, 0.084, -0.006),
    (1.834, 0.028, 0.034, -0.006),
], 4)
HEAD_C = Vector((0, 0, 1.67))


def head_pt(a, z, off=0.0):
    rx, ry, cy = table(HEAD, z)
    x, y = sup(a, rx + off, ry + off, 2.25)
    return Vector((x, y + cy, z))


def head_dir(a, phi, off=0.0):
    """Punt del cap en la direcció (angle a, elevació phi en graus) des del centre, separat `off`."""
    ph = math.radians(phi)
    d = Vector((math.sin(a) * math.cos(ph), math.cos(a) * math.cos(ph), math.sin(ph)))
    lo, hi = 0.0, 0.3
    for _ in range(22):
        m = (lo + hi) / 2
        p = HEAD_C + d * m
        inside = False
        if HEAD[0][0] < p.z < HEAD[-1][0]:
            rx, ry, cy = table(HEAD, p.z)
            inside = (abs(p.x) / rx) ** 2.25 + (abs(p.y - cy) / ry) ** 2.25 < 1
        lo, hi = (m, hi) if inside else (lo, m)
    return HEAD_C + d * (lo + off)


def head_cap(b, low, off, mat, high=90.0, n=24, rows=6, inner=-0.004, bone="Head", spin=0.0, post=None):
    """Casquet sobre el cap (cabell, barrets): `low(a)` = vora en graus; `off(a, t)` = gruix."""
    outer, inn = [], []
    for r in range(rows + 1):
        t = r / rows
        ro, ri = [], []
        for k in range(n):
            a = k / n * math.tau
            ph = lerp(low(a), high - (0.5 if high > 89 else 0), t)
            po, pi_ = head_dir(a, ph, off(a, t)), head_dir(a, ph, inner)
            if post:
                po, pi_ = post(po), post(pi_)
            if spin:
                R = Matrix.Rotation(spin, 3, "Z")
                po, pi_ = R @ po, R @ pi_
            ro.append(po)
            ri.append(pi_)
        outer.append(ro)
        inn.append(ri)
    b.sheet(outer, inn, mat, bone, wrap=True)


def front(a):
    """1 al davant, 0 al darrere."""
    return 0.5 + 0.5 * math.cos(a)


def hairline(a):
    d = abs((a + math.pi) % math.tau - math.pi)  # 0 davant, pi darrere
    pts = [(0, 44), (0.5, 41), (0.85, 30), (1.15, 14), (1.4, -4), (1.62, -6), (1.8, 6), (2.0, 0), (2.3, -28), (2.7, -40), (3.15, -43)]
    return table([(p, v) for p, v in pts], d)[0]


# ---------------------------------------------------------------------------
# Modelat de les peces
# ---------------------------------------------------------------------------

SIDES = ((1, "R"), (-1, "L"))


def shell(b, zs, off, gap, mat, thick=0.012, n=26, bone=torso_w):
    """Peça de roba oberta (gap > 0, mitja obertura en metres) o tancada al voltant del tors."""
    outer, inner = [], []
    closed = gap is None
    for z in zs:
        o = off(z)
        rx = table(TORSO, z)[0] + o
        a0 = 0 if closed else math.asin(min(0.95, gap(z) / rx)) * 0.92
        ro, ri = [], []
        for k in range(n if closed else n + 1):
            a = a0 + (math.tau - 2 * a0) * k / n
            ro.append(torso_pt(a, z, o))
            ri.append(torso_pt(a, z, o - thick))
        outer.append(ro)
        inner.append(ri)
    b.sheet(outer, inner, mat, bone, wrap=closed)


def zrange(z0, z1, k):
    return [lerp(z0, z1, i / k) for i in range(k + 1)]


def on_torso(b, a, z, size, mat, off, bevel=0.007, taper=(1, 1), lift=0.0):
    """Butxaca, solapa o sivella recolzada sobre el tors (amplada, gruix, alçada)."""
    nrm = torso_n(a, z)
    # inclinació vertical de la superfície en aquest punt
    slope = (torso_pt(a, z + 0.03, off) - torso_pt(a, z - 0.03, off)).normalized()
    side = nrm.cross(slope).normalized()
    nrm = slope.cross(side).normalized()
    if nrm.dot(torso_pt(a, z)) < 0:
        nrm, side = -nrm, -side
    rot = Matrix((side, nrm, slope)).transposed()
    b.rbox(torso_pt(a, z, off) + nrm * (size[1] / 2 - 0.004 + lift), size, mat, torso_w, bevel=bevel, rot=rot, taper=taper)


def pocket(b, a, z, w, h, off, mat="M_Jacket", flap="M_JacketDark"):
    on_torso(b, a, z, (w, 0.02, h), mat, off, bevel=0.008)
    on_torso(b, a, z + h * 0.40, (w * 1.08, 0.028, h * 0.34), flap, off, bevel=0.007)
    on_torso(b, a, z + h * 0.30, (0.011, 0.032, 0.011), "M_Metal", off, bevel=0.004)


def sleeve(b, sx, side, mat, r=1.0, z_to=0.885, z_from=1.440, n=12, flare=0.0):
    rows = [  # z, r, cx (l'espatlla cau cap enfora)
        (1.440, 0.020, 0.150, -0.004),
        (1.430, 0.042, 0.164, -0.003),
        (1.405, 0.060, 0.184, -0.001),
        (1.360, 0.068, 0.204, 0.0),
        (1.290, 0.067, 0.217, 0.0),
        (1.200, 0.063, 0.224, 0.0),
        (1.130, 0.060, 0.225, -0.002),
        (1.060, 0.058, 0.225, 0.002),
        (0.960, 0.055, 0.225, 0.007),
        (0.870, 0.050, 0.225, 0.010),
    ]
    dens = [q_ for q_ in densify(rows, 3)]
    rings = [(z, rr * r + flare * smooth(z_from, z_to, z), cx, cy) for z, rr, cx, cy in dens if z_to < z <= z_from]
    zt, rt, cxt, cyt = z_to, *table(sorted(dens), z_to)
    rings.append((zt, rt * r + flare, cxt, cyt))
    b.loft([(z, rr, rr * 1.03, sx * cx, cy) for z, rr, cx, cy in rings], mat, arm_w(side), n=n, sub=1, p=2.15)


def cuff(b, sx, side, z, r, mat, h=0.04):
    x = sx * SH_X
    b.loft([(z - h / 2, r * 0.97, r, x, 0.009), (z - h / 2 + 0.004, r, r * 1.03, x, 0.009), (z + h / 2 - 0.004, r, r * 1.03, x, 0.008), (z + h / 2, r * 0.95, r * 0.98, x, 0.008)],
           mat, arm_w(side), n=12, sub=1, p=2.15)


def forearms(b, z_from):
    for sx, side in SIDES:
        sleeve(b, sx, side, "M_Skin", r=0.74, z_from=z_from, z_to=0.868, n=10)


def collar(b, mat, gap=0.045, h=0.062, flare=0.022, r0=0.0):
    rows = [(1.408, 0.130 + r0, 0.098 + r0), (1.455, 0.090 + r0, 0.078 + r0), (1.428 + h, 0.094 + r0 + flare * 0.4, 0.084 + r0 + flare * 0.4), (1.436 + h, 0.094 + r0 + flare, 0.084 + r0 + flare)]
    outer, inner = [], []
    n = 22
    for z, rx, ry in densify(rows, 2):
        g = gap(z) if callable(gap) else gap
        a0 = math.asin(min(0.95, g / rx)) if g else 0.0
        ro, ri = [], []
        for k in range(n + 1):
            a = a0 + (math.tau - 2 * a0) * k / n
            x, y = sup(a, rx, ry, 2.1)
            drop = -0.02 * front(a) ** 3  # la vora baixa pel davant
            ro.append(Vector((x, y - 0.012, z + drop)))
            x, y = sup(a, rx - 0.011, ry - 0.011, 2.1)
            ri.append(Vector((x, y - 0.012, z + drop)))
        outer.append(ro)
        inner.append(ri)
    b.sheet(outer, inner, mat, "Chest")


def hood_down(b, mat):
    b.ball((0, -0.105, 1.425), (0.125, 0.062, 0.075), mat, "Chest", segs=14, rings=8, rot=Matrix.Rotation(math.radians(-24), 3, "X"))
    pts = [torso_pt(a, 1.43, 0.018) + Vector((0, 0.004, 0.012)) for a in (-2.4, -1.7, -1.05, -0.45)]
    for s in (1, -1):
        P = [Vector((s * abs(p.x), p.y, p.z - 0.03 * i / 3)) for i, p in enumerate(pts)]
        b.tube([(p.x, p.y, p.z, r) for p, r in zip(P, (0.036, 0.032, 0.026, 0.012))], mat, "Chest", n=8)


def shirt(b, off=0.0, mat="M_Shirt", z0=0.86):
    rows = [(z, *table(TORSO, z)) for z in zrange(z0, 1.452, 15)]
    b.loft([(z, rx + off + 0.008 * smooth(1.10, 0.95, z), ry + off + 0.010 * smooth(1.10, 0.95, z), 0, cy) for z, rx, ry, cy in rows], mat, torso_w, n=22, sub=1, p=2.5)
    # vora del coll de la samarreta
    b.loft([(1.436, 0.090, 0.074, 0, -0.008), (1.446, 0.092, 0.077, 0, -0.008), (1.456, 0.082, 0.069, 0, -0.008)], mat, "Chest", n=18, sub=1)


def build_tops(part):
    # Jaqueta d'explorador: oberta, samarreta a la vista i quatre butxaques
    b = part("Top_Explorador", True)
    shirt(b)
    off = lambda z: 0.020 + 0.016 * smooth(1.05, 0.80, z) if z < 1.05 else 0.020
    gap = lambda z: 0.052 + 0.018 * smooth(1.0, 0.8, z) + 0.03 * smooth(1.30, 1.43, z)
    shell(b, zrange(0.785, 1.436, 15), off, gap, "M_Jacket", thick=0.013)
    shell(b, zrange(0.785, 0.806, 1), lambda z: 0.040, lambda z: 0.070, "M_JacketDark", thick=0.01)
    collar(b, "M_Jacket", gap=lambda z: 0.056, h=0.062, flare=0.016, r0=0.004)
    for sx, side in SIDES:
        sleeve(b, sx, side, "M_Jacket", z_to=0.885)
        cuff(b, sx, side, 0.905, 0.060, "M_JacketDark", h=0.05)
        pocket(b, sx * 0.72, 1.265, 0.088, 0.105, 0.020)
        pocket(b, sx * 0.80, 0.905, 0.105, 0.125, 0.032)
        # tira de la botonada
        P = [torso_pt(sx * math.asin(min(0.9, (gap(z) + 0.010) / (table(TORSO, z)[0] + off(z)))) * 0.92, z, off(z) + 0.002) for z in zrange(0.79, 1.40, 6)]
        b.ribbon(P, 0.022, 0.007, "M_JacketDark", torso_w, [torso_n(sx * 0.35, z) for z in zrange(0.79, 1.40, 6)], sub=2)

    # Armilla multibutxaques sobre samarreta de màniga curta
    b = part("Top_Armilla", True)
    shirt(b, 0.004)
    offv = lambda z: 0.022 + 0.008 * smooth(1.0, 0.84, z)
    gapv = lambda z: 0.045 + 0.055 * smooth(1.16, 1.42, z)
    shell(b, zrange(0.835, 1.425, 14), offv, gapv, "M_Jacket", thick=0.013)
    for sx, side in SIDES:
        sleeve(b, sx, side, "M_Shirt", r=1.0, z_to=1.225, flare=0.004)
        pocket(b, sx * 0.74, 1.245, 0.090, 0.095, 0.022)
        pocket(b, sx * 0.80, 1.085, 0.096, 0.080, 0.022)
        pocket(b, sx * 0.80, 0.930, 0.108, 0.115, 0.026)
        zs = zrange(0.84, 1.41, 7)
        P = [torso_pt(sx * math.asin(min(0.9, (gapv(z) + 0.008) / (table(TORSO, z)[0] + offv(z)))) * 0.92, z, offv(z) + 0.002) for z in zs]
        b.ribbon(P, 0.018, 0.007, "M_JacketDark", torso_w, [torso_n(sx * 0.35, z) for z in zs], sub=2)
    forearms(b, 1.27)

    # Parca impermeable: llarga, tancada, amb caputxa abaixada i tapeta de botons
    b = part("Top_Parca", True)
    offp = lambda z: 0.024 + 0.026 * smooth(1.02, 0.74, z)
    shell(b, zrange(0.735, 1.44, 17), offp, None, "M_Jacket", thick=0.014)
    shell(b, zrange(1.015, 1.040, 1), lambda z: 0.031, None, "M_JacketDark", thick=0.012)
    zs = zrange(0.75, 1.42, 8)
    b.ribbon([torso_pt(0, z, offp(z) + 0.004) for z in zs], 0.052, 0.010, "M_JacketDark", torso_w, [Vector((0, 1, 0))] * 9, sub=2)
    for z in (0.82, 0.94, 1.09, 1.21, 1.33):
        on_torso(b, 0, z, (0.014, 0.014, 0.014), "M_Metal", offp(z) + 0.008, bevel=0.005)
    collar(b, "M_Jacket", gap=0.012, h=0.085, flare=0.012, r0=0.012)
    hood_down(b, "M_Jacket")
    for sx, side in SIDES:
        sleeve(b, sx, side, "M_Jacket", r=1.08, z_to=0.885)
        cuff(b, sx, side, 0.900, 0.060, "M_JacketDark", h=0.035)
        pocket(b, sx * 0.86, 0.890, 0.115, 0.140, 0.040)
        on_torso(b, sx * 0.72, 1.275, (0.085, 0.016, 0.016), "M_JacketDark", 0.026, bevel=0.005)

    # Jaqueta esportiva: tancada amb cremallera, coll alçat i goma a la cintura
    b = part("Top_Jaqueta", True)
    offj = lambda z: 0.018 + 0.010 * math.sin(math.pi * smooth(0.86, 1.30, z))
    shell(b, zrange(0.885, 1.44, 14), offj, None, "M_Jacket", thick=0.013)
    shell(b, zrange(0.845, 0.895, 2), lambda z: 0.016, None, "M_JacketDark", thick=0.012)
    b.ribbon([torso_pt(0, z, offj(z) + 0.002) for z in zrange(0.85, 1.43, 8)], 0.014, 0.008, "M_Metal", torso_w, [Vector((0, 1, 0))] * 9, sub=1)
    collar(b, "M_JacketDark", gap=0.010, h=0.072, flare=0.004, r0=0.006)
    for sx, side in SIDES:
        sleeve(b, sx, side, "M_Jacket", z_to=0.90)
        cuff(b, sx, side, 0.895, 0.054, "M_JacketDark", h=0.045)
        P = [torso_pt(sx * a, z, 0.027) for a, z in ((0.95, 0.94), (0.78, 1.00), (0.66, 1.06))]
        b.ribbon(P, 0.012, 0.007, "M_JacketDark", torso_w, [torso_n(sx * 0.8, 1.0)] * 3, sub=2)

    # Dessuadora: butxaca cangur, cordons i caputxa abaixada
    b = part("Top_Dessuadora", True)
    offd = lambda z: 0.020 + 0.014 * math.sin(math.pi * smooth(0.84, 1.28, z))
    shell(b, zrange(0.875, 1.44, 14), offd, None, "M_Jacket", thick=0.013)
    shell(b, zrange(0.835, 0.885, 2), lambda z: 0.018, None, "M_JacketDark", thick=0.012)
    outer = [[torso_pt(lerp(-w, w, k / 8), z, offd(z) + 0.014) for k in range(9)] for z, w in ((0.90, 0.92), (0.95, 0.90), (1.0, 0.74), (1.045, 0.56))]
    inner = [[torso_pt(lerp(-w, w, k / 8), z, offd(z) - 0.004) for k in range(9)] for z, w in ((0.90, 0.92), (0.95, 0.90), (1.0, 0.74), (1.045, 0.56))]
    b.sheet(outer, inner, "M_JacketDark", torso_w)
    hood_down(b, "M_Jacket")
    collar(b, "M_JacketDark", gap=0.02, h=0.045, flare=0.01, r0=0.008)
    for sx, side in SIDES:
        sleeve(b, sx, side, "M_Jacket", r=1.06, z_to=0.90)
        cuff(b, sx, side, 0.893, 0.054, "M_JacketDark", h=0.045)
        b.tube([(sx * 0.036, 0.098, 1.415, 0.0055), (sx * 0.042, 0.135, 1.36, 0.0055), (sx * 0.044, 0.152, 1.28, 0.0055), (sx * 0.044, 0.156, 1.245, 0.008)], "M_Shirt", "Chest", n=6, sub=2)


def build_head(part):
    b = part("Head", True)
    rings = [(z, rx, ry, 0, cy) for z, rx, ry, cy in HEAD]
    b.loft(rings[::2] + [rings[-1]] if len(rings) % 2 == 0 else rings[::2], "M_Skin", neck_w, n=20, sub=1, p=2.25)
    b.loft([(1.41, 0.062, 0.058, 0, -0.012), (1.46, 0.053, 0.053, 0, -0.008), (1.50, 0.050, 0.052, 0, -0.002), (1.55, 0.056, 0.060, 0, 0.0)], "M_Skin", neck_w, n=12, sub=2)
    # nas petit i orelles
    b.ball((0, 0.133, 1.629), (0.0125, 0.020, 0.0185), "M_Skin", "Head", segs=8, rings=6)
    for sx in (1, -1):
        rot = Matrix.Rotation(math.radians(sx * 18), 3, "Z") @ Matrix.Rotation(math.radians(-10), 3, "X")
        b.ball((sx * 0.123, -0.010, 1.640), (0.013, 0.027, 0.037), "M_Skin", "Head", segs=10, rings=8, rot=rot)

    e = part("Face_Eyes", True)
    for sx in (1, -1):
        c = head_pt(sx * 0.37, 1.660, -0.001)
        rot = Matrix.Rotation(-sx * 0.30, 3, "Z")
        e.ball(c, (0.0125, 0.005, 0.0155), "M_Eye", "Head", segs=12, rings=8, rot=rot)
        e.ball(c + Vector((0.004, 0.0040, 0.006)), (0.0036, 0.003, 0.0040), "M_EyeLight", "Head", segs=6, rings=4, rot=rot)

    b = part("Face_Brows", True)
    for sx in (1, -1):
        P = [head_pt(sx * a, z, 0.002) for a, z in ((0.18, 1.694), (0.38, 1.700), (0.60, 1.694))]
        b.ribbon(P, 0.0105, 0.005, "M_Hair", "Head", [(p - Vector((0, 0, p.z))).normalized() for p in P], sub=3)

    b = part("Face_Mouth", True)
    P = [head_pt(a, z, 0.0) for a, z in ((-0.17, 1.577), (0.0, 1.5755), (0.17, 1.577))]
    b.ribbon(P, 0.0045, 0.003, "M_Mouth", "Head", [Vector((0, 1, 0))] * 3, sub=3)
    b = part("Face_Smile", True)
    P = [head_pt(a, z, 0.0) for a, z in ((-0.29, 1.592), (-0.14, 1.580), (0.0, 1.576), (0.14, 1.580), (0.29, 1.592))]
    b.ribbon(P, 0.008, 0.004, "M_Mouth", "Head", [Vector((0, 1, 0))] * 5, sub=2)


def build_hands(part):
    b = part("Hands", True)
    for sx, side in SIDES:
        x = sx * SH_X
        w = arm_w(side)
        b.loft([(0.895, 0.030, 0.034, x, 0.010), (0.870, 0.029, 0.034, x, 0.011), (0.845, 0.026, 0.043, x, 0.013), (0.812, 0.023, 0.043, x, 0.016), (0.798, 0.018, 0.038, x, 0.017)], "M_Skin", w, n=10, sub=2)
        for i, (fy, l) in enumerate(((0.047, 0.050), (0.026, 0.058), (0.004, 0.056), (-0.016, 0.046))):
            b.tube([(x, fy, 0.812, 0.0115), (x - sx * 0.003, fy + 0.002, 0.812 - l * 0.55, 0.0110), (x - sx * 0.013, fy + 0.003, 0.812 - l, 0.0085), (x - sx * 0.016, fy + 0.003, 0.808 - l, 0.003)], "M_Skin", f"Hand.{side}", n=6, sub=1)
        b.tube([(x - sx * 0.006, 0.038, 0.862, 0.012), (x - sx * 0.014, 0.058, 0.838, 0.0135), (x - sx * 0.018, 0.064, 0.812, 0.011), (x - sx * 0.018, 0.064, 0.803, 0.004)], "M_Skin", f"Hand.{side}", n=6, sub=2)


def build_legs(part):
    def pelvis(b, mat="M_Pants"):
        b.loft([(0.835, 0.120, 0.090, 0, 0), (0.86, 0.156, 0.106, 0, 0), (0.92, 0.164, 0.106, 0, 0), (0.97, 0.150, 0.096, 0, 0)], mat, torso_w_solid, n=20, sub=2, p=2.4)

    def torso_w_solid(v):
        return "Hips" if v[2] < 0.98 else torso_w(v)

    def leg(b, rows, mat="M_Pants", n=12):
        for sx, side in SIDES:
            b.loft([(z, rx, ry, sx * cx, cy) for z, rx, ry, cx, cy in rows], mat, leg_w(side), n=n, sub=2, p=2.35)

    # Pantalons cargo: butxaques a les cuixes i vora girada sobre la bota
    b = part("Pants_Cargo", True)
    pelvis(b)
    leg(b, [(0.915, 0.080, 0.104, 0.088, 0), (0.84, 0.087, 0.106, 0.090, 0), (0.72, 0.083, 0.095, 0.097, 0), (0.60, 0.078, 0.087, 0.103, 0.002), (0.53, 0.077, 0.087, 0.105, 0.006), (0.47, 0.074, 0.083, 0.105, 0.004),
            (0.36, 0.072, 0.082, 0.105, -0.004), (0.27, 0.070, 0.077, 0.105, -0.004), (0.225, 0.071, 0.077, 0.105, -0.004)])
    for sx, side in SIDES:
        w = leg_w(side)
        x = sx * 0.105
        b.loft([(0.205, 0.074, 0.080, x, -0.004), (0.210, 0.079, 0.085, x, -0.004), (0.248, 0.080, 0.086, x, -0.004), (0.255, 0.074, 0.080, x, -0.004)], "M_PantsDark", w, n=12, sub=1, p=2.35)
        rot = Matrix.Rotation(-sx * 0.05, 3, "Y")
        b.rbox((sx * 0.182, 0.004, 0.690), (0.034, 0.108, 0.135), "M_Pants", w, bevel=0.012, rot=rot)
        b.rbox((sx * 0.186, 0.004, 0.745), (0.040, 0.116, 0.042), "M_PantsDark", w, bevel=0.009, rot=rot)
        # costura del genoll
        b.loft([(0.548, 0.0785, 0.0885, x, 0.005), (0.543, 0.081, 0.091, x, 0.005), (0.538, 0.0785, 0.0885, x, 0.005)], "M_PantsDark", w, n=12, sub=1, p=2.35, caps=False)

    # Pantalons llargs rectes
    b = part("Pants_Llargs", True)
    pelvis(b)
    leg(b, [(0.915, 0.078, 0.102, 0.088, 0), (0.84, 0.084, 0.103, 0.090, 0), (0.72, 0.078, 0.090, 0.097, 0), (0.60, 0.071, 0.080, 0.103, 0.002), (0.53, 0.068, 0.077, 0.105, 0.006), (0.47, 0.066, 0.075, 0.105, 0.004),
            (0.30, 0.064, 0.073, 0.105, -0.006), (0.14, 0.064, 0.073, 0.105, -0.004), (0.095, 0.066, 0.078, 0.105, 0.0)])

    # Pantalons curts amb cames i mitjons
    b = part("Pants_Curts", True)
    pelvis(b)
    leg(b, [(0.915, 0.080, 0.104, 0.088, 0), (0.84, 0.088, 0.107, 0.091, 0), (0.72, 0.088, 0.099, 0.098, 0), (0.60, 0.086, 0.095, 0.104, 0.002)])
    for sx, side in SIDES:
        x = sx * 0.104
        b.loft([(0.578, 0.085, 0.094, x, 0.002), (0.583, 0.090, 0.099, x, 0.002), (0.612, 0.090, 0.099, x, 0.002), (0.618, 0.085, 0.094, x, 0.002)], "M_PantsDark", leg_w(side), n=12, sub=1, p=2.35)
    leg(b, [(0.66, 0.062, 0.070, 0.104, 0.0), (0.56, 0.054, 0.061, 0.105, 0.004), (0.50, 0.052, 0.060, 0.105, 0.006), (0.45, 0.049, 0.056, 0.105, 0.0), (0.36, 0.053, 0.062, 0.105, -0.010), (0.26, 0.045, 0.050, 0.105, -0.008), (0.20, 0.040, 0.044, 0.105, -0.006)], "M_Skin")
    leg(b, [(0.285, 0.049, 0.055, 0.105, -0.009), (0.275, 0.051, 0.057, 0.105, -0.009), (0.24, 0.046, 0.051, 0.105, -0.008), (0.12, 0.043, 0.050, 0.105, -0.006)], "M_Sock")

    def sole(b, side, x, h, mat, grow=0.0):
        b.loft([(0.0, 0.046 + grow, 0.128 + grow, x, 0.043), (0.004, 0.050 + grow, 0.133 + grow, x, 0.043), (h, 0.052 + grow, 0.135 + grow, x, 0.043)], mat, f"Foot.{side}", n=18, sub=1, p=2.5)

    # Botes de muntanya
    b = part("Shoes_Botes")
    for sx, side in SIDES:
        x = sx * LEG_X
        w = leg_w(side)
        sole(b, side, x, 0.030, "M_Sole", 0.003)
        b.rbox((x, -0.052, 0.012), (0.092, 0.07, 0.024), "M_Sole", f"Foot.{side}", bevel=0.006)
        b.loft([(0.028, 0.050, 0.131, x, 0.043), (0.050, 0.051, 0.130, x, 0.042), (0.078, 0.050, 0.114, x, 0.030), (0.105, 0.048, 0.086, x, 0.008), (0.140, 0.047, 0.066, x, -0.008), (0.200, 0.050, 0.060, x, -0.010), (0.235, 0.055, 0.064, x, -0.010)], "M_Shoe", w, n=16, sub=2, p=2.3)
        b.loft([(0.222, 0.056, 0.065, x, -0.010), (0.230, 0.060, 0.069, x, -0.010), (0.245, 0.060, 0.069, x, -0.010), (0.250, 0.055, 0.064, x, -0.010)], "M_Sole", w, n=14, sub=1)
        for i, (z, y) in enumerate(((0.092, 0.098), (0.112, 0.079), (0.134, 0.063), (0.160, 0.055), (0.186, 0.052), (0.210, 0.052))):
            s = 1 if i % 2 else -1
            b.ribbon([(x - 0.022, y - 0.004, z - s * 0.007), (x, y + 0.002, z), (x + 0.022, y - 0.004, z + s * 0.007)], 0.007, 0.006, "M_Sole", w, [Vector((0, 0.8, 0.5))] * 3, sub=1)

    # Vambes
    b = part("Shoes_Vambes")
    for sx, side in SIDES:
        x = sx * LEG_X
        w = leg_w(side)
        sole(b, side, x, 0.034, "M_SoleLight", 0.002)
        b.loft([(0.030, 0.050, 0.130, x, 0.043), (0.052, 0.050, 0.126, x, 0.040), (0.076, 0.048, 0.106, x, 0.024), (0.098, 0.046, 0.076, x, 0.000), (0.120, 0.047, 0.062, x, -0.010)], "M_Shoe", w, n=16, sub=2, p=2.3)
        b.ball((x, 0.140, 0.040), (0.040, 0.034, 0.024), "M_SoleLight", f"Foot.{side}", segs=12, rings=6)
        for z, y in ((0.079, 0.108), (0.092, 0.090), (0.104, 0.070)):
            b.ribbon([(x - 0.022, y - 0.004, z), (x, y + 0.002, z + 0.003), (x + 0.022, y - 0.004, z)], 0.008, 0.006, "M_SoleLight", w, [Vector((0, 0.6, 0.7))] * 3, sub=1)


def build_hair(part):
    # Cada pentinat té la part que cap sota un barret i, si cal, el volum de sobre (_Top)
    b = part("Hair_Rapat")
    head_cap(b, hairline, lambda a, t: 0.005, "M_Hair", rows=7)

    def scalp(name):
        b = part(name)
        head_cap(b, hairline, lambda a, t: 0.010 + 0.004 * smooth(0, 0.3, t), "M_Hair", rows=7)
        return b

    def volume(name, amount=1.0, sweep=1.0):
        """Volum de sobre: serrell pentinat de costat, amb blens a la vora."""
        b = part(name)

        def off(a, t):
            lock = 0.5 + 0.5 * math.sin(a * 7 + 0.6)
            f = front(a)
            return 0.012 + amount * (0.020 * math.sin(math.pi * min(1, t * 1.15)) + 0.010 * t + 0.016 * f ** 3 * (1 - t) + 0.006 * lock * (1 - t))

        def low(a):
            d = (a + math.pi) % math.tau - math.pi
            fringe = -9 * sweep * smooth(0.7, 0.1, abs(d + 0.35)) if abs(d + 0.35) < 0.7 else 0
            return max(hairline(a), 4) + fringe + 2.5 * math.sin(a * 7)

        head_cap(b, low, off, "M_Hair", n=28, rows=8)
        return b

    scalp("Hair_Curt")
    volume("Hair_Curt_Top")

    b = scalp("Hair_Llarg")
    volume("Hair_Llarg_Top", 0.7, 0.4)
    outer, inner = [], []
    for z, off in ((1.66, 0.012), (1.60, 0.022), (1.54, 0.034), (1.48, 0.044), (1.43, 0.046), (1.395, 0.034)):
        ro, ri = [], []
        for k in range(15):
            a = lerp(1.50, math.tau - 1.50, k / 14)
            zz = z - (0.012 * math.sin(k * 2.2) if z < 1.42 else 0)
            hz = max(z, 1.60)
            shrink = smooth(1.60, 1.38, z) if z < 1.60 else 0
            p, i_ = head_pt(a, hz, off - 0.03 * shrink), head_pt(a, hz, off - 0.03 * shrink - 0.022)
            ro.append(Vector((p.x, p.y, zz)))
            ri.append(Vector((i_.x, i_.y, zz)))
        outer.append(ro)
        inner.append(ri)
    b.sheet(outer, inner, "M_Hair", back_w)

    b = scalp("Hair_Recollit")
    volume("Hair_Recollit_Top", 0.35, 0.3)
    b.ball((0, -0.172, 1.622), (0.052, 0.044, 0.050), "M_Hair", "Head", segs=12, rings=8)
    b.loft([(1.605, 0.030, 0.012, 0, -0.142), (1.640, 0.030, 0.012, 0, -0.142)], "M_Strap", "Head", n=10, sub=1)

    b = scalp("Hair_Cua")
    volume("Hair_Cua_Top", 0.35, 0.3)
    b.tube([(0, -0.130, 1.668, 0.024), (0, -0.168, 1.672, 0.028), (0, -0.200, 1.640, 0.038), (0, -0.212, 1.580, 0.040), (0.004, -0.205, 1.520, 0.031), (0.008, -0.192, 1.470, 0.016), (0.010, -0.186, 1.450, 0.003)], "M_Hair", back_w, n=10, sub=2)
    b.tube([(0, -0.146, 1.670, 0.029), (0, -0.162, 1.671, 0.030)], "M_Hat", "Head", n=10, sub=1)

    b = scalp("Hair_Trena")
    volume("Hair_Trena_Top", 0.35, 0.6)
    path = densify([(-0.050, -0.120, 1.580, 0.032), (-0.095, -0.090, 1.520, 0.033), (-0.122, -0.010, 1.472, 0.031), (-0.122, 0.082, 1.432, 0.029), (-0.112, 0.146, 1.370, 0.027), (-0.106, 0.170, 1.300, 0.023), (-0.104, 0.176, 1.250, 0.016)], 8)
    beads, acc = [path[0]], 0.0
    for p0, p1 in zip(path, path[1:]):  # blens a distància constant
        acc += (Vector(p1[:3]) - Vector(p0[:3])).length
        if acc >= 0.021:
            beads.append(p1)
            acc = 0.0
    for i, (x, y, z, r) in enumerate(beads):
        s = 1 if i % 2 else -1
        b.ball((x + s * r * 0.34, y, z), (r * 0.80, r * 0.78, r * 1.12), "M_Hair", back_w, segs=8, rings=6, rot=Matrix.Rotation(s * 0.75, 3, "Y"))
    b.ball((-0.104, 0.176, 1.236), (0.014, 0.014, 0.009), "M_Hat", back_w, segs=8, rings=5)
    b.ball((-0.103, 0.177, 1.212), (0.014, 0.013, 0.024), "M_Hair", back_w, segs=8, rings=6)


def build_hats(part):
    def hat_rim(a, f=27.0, bk=0.0):
        return lerp(bk, f, front(a) ** 0.8)

    rim = hat_rim

    def visor(b, mat, spin=0.0, length=0.105, half=1.05, base=27.0, off=0.020, droop=0.030, thick=0.009, bow=0.020):
        R = Matrix.Rotation(spin, 3, "Z")
        top, bot = [], []
        for r in range(5):
            t = r / 4
            ro, ri = [], []
            for k in range(13):
                u = lerp(-1, 1, k / 12)
                a = u * half
                p = head_dir(a, hat_rim(a, base), off - 0.012) if not spin else head_dir(a, lerp(24, 6, front(a)) + 1, off - 0.012)
                out = Vector((math.sin(a) * 0.70, math.cos(a) * 0.8 + 0.25, 0)).normalized()
                L = length * max(0.0, 1 - u * u) ** 0.7
                q_ = p + out * L * t + Vector((0, 0, -droop * t * t - bow * u * u * t * L / length))
                ro.append(R @ (q_ + Vector((0, 0, thick / 2))))
                ri.append(R @ (q_ - Vector((0, 0, thick / 2))))
            top.append(ro)
            bot.append(ri)
        b.sheet(top, bot, mat, "Head")

    def cap(name, spin=0.0, two_tone=False):
        b = part(name)
        off = lambda a, t: 0.022 + 0.012 * math.sin(math.pi * min(1, t * 1.1)) + 0.004 * front(a)
        rim = (lambda a: lerp(24, 6, front(a))) if spin else hat_rim  # girada: la vora de darrere fa de front
        head_cap(b, rim, off, "M_Hat", spin=spin, rows=7)
        if two_tone:
            outer, inner = [], []
            for r in range(6):
                ro, ri = [], []
                for k in range(11):
                    a = lerp(-0.92, 0.92, k / 10)
                    ph = lerp(rim(a) + 1, 84, r / 5)
                    ro.append(head_dir(a, ph, off(a, r / 5) + 0.004))
                    ri.append(head_dir(a, ph, off(a, r / 5) - 0.006))
                outer.append(ro)
                inner.append(ri)
            b.sheet(outer, inner, "M_HatFront", "Head")
        else:
            # costures dels plafons
            for a in (0.0, math.pi / 3, -math.pi / 3, math.pi * 2 / 3, -math.pi * 2 / 3, math.pi):
                R = Matrix.Rotation(spin, 3, "Z")
                P = [R @ head_dir(a, ph, off(a, (ph - rim(a)) / (90 - rim(a))) + 0.0005) for ph in (rim(a) + 3, 45, 62, 76, 87)]
                b.ribbon(P, 0.005, 0.004, "M_HatDark", "Head", [(p - HEAD_C) for p in P], sub=2)
        top = head_dir(0, 89, 0.024)
        b.ball(top, (0.011, 0.011, 0.007), "M_HatDark", "Head", segs=8, rings=5)
        visor(b, "M_Hat" if two_tone else "M_HatDark", spin=spin)

    cap("Hat_Gorra")
    cap("Hat_GorraGirada", spin=math.pi)
    cap("Hat_GorraBicolor", two_tone=True)

    # Gorra plana: copa ampla que cau cap endavant sobre una visera curta
    b = part("Hat_GorraPlana")
    offp = lambda a, t: 0.018 + (0.042 + 0.012 * front(a)) * math.sin(math.pi * min(1, 0.12 + t * 0.88)) ** 0.8 - 0.006 * t
    post = lambda p: Vector((p.x, p.y + 0.012 * smooth(1.70, 1.80, p.z), p.z - 0.010 * smooth(1.76, 1.84, p.z)))
    head_cap(b, lambda a: rim(a, 25, -2), offp, "M_Hat", rows=8, n=28, post=post)
    for a in (0.0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, math.pi):
        lo = rim(a, 25, -2)
        P = [post(head_dir(a, lerp(lo, 90, t), offp(a, t) + 0.0005)) for t in (0.04, 0.25, 0.45, 0.65, 0.82, 0.97)]
        b.ribbon(P, 0.005, 0.004, "M_HatDark", "Head", [(p - HEAD_C) for p in P], sub=2)
    b.ball((0, 0.006, 1.862), (0.013, 0.013, 0.008), "M_HatDark", "Head", segs=8, rings=5)
    visor(b, "M_HatDark", length=0.072, half=0.98, base=23, off=0.030, droop=0.018, bow=0.014)

    # Gorro de punt
    b = part("Hat_Beanie")
    low = lambda a: rim(a, 25, -10)
    head_cap(b, low, lambda a, t: 0.022 + 0.028 * t ** 2 + 0.010 * math.sin(math.pi * t), "M_Hat", rows=8)
    head_cap(b, low, lambda a, t: 0.036 + 0.0012 * math.cos(a * 24) + 0.004 * math.sin(math.pi * t), "M_HatDark", high=52, rows=4, n=48, inner=0.012)

    # Barret de sol d'ala ampla
    b = part("Hat_BarretSol")
    head_cap(b, lambda a: rim(a, 26, 6), lambda a, t: 0.022 + 0.016 * math.sin(math.pi * t) + 0.012 * t, "M_Hat", rows=7)
    head_cap(b, lambda a: rim(a, 27, 7), lambda a, t: 0.030, "M_Strap", high=44, rows=2, inner=0.012)
    top, bot = [], []
    for r in range(5):
        t = r / 4
        ro, ri = [], []
        for k in range(28):
            a = k / 28 * math.tau
            p = head_dir(a, rim(a, 26, 6), 0.012)
            d = Vector((p.x, p.y, 0)).normalized()
            q_ = p + d * 0.140 * t + Vector((0, 0, -0.030 * t ** 1.5 + 0.010 * t * math.sin(2 * a + 0.6)))
            ro.append(q_ + Vector((0, 0, 0.005)))
            ri.append(q_ - Vector((0, 0, 0.005)))
        top.append(ro)
        bot.append(ri)
    b.sheet(top, bot, "M_Hat", "Head", wrap=True)

    # Boina, tombada cap a un costat
    b = part("Hat_Boina")
    tilt = Matrix.Rotation(math.radians(9), 3, "Y")
    c = Vector((0.018, -0.004, 1.800))
    b.ball(c, (0.186, 0.182, 0.056), "M_Hat", "Head", segs=20, rings=8, rot=tilt)
    head_cap(b, lambda a: rim(a, 30, 12), lambda a, t: 0.020, "M_HatDark", high=52, rows=2, inner=0.004)
    b.tube([(c.x + 0.008, c.y, 1.852, 0.007), (c.x + 0.012, c.y, 1.872, 0.005)], "M_HatDark", "Head", n=6, sub=1)

    # Caputxa posada (color de la peça superior)
    b = part("Hat_Caputxa")
    low = lambda a: lerp(-52, 40, smooth(1.35, 0.55, abs((a + math.pi) % math.tau - math.pi)) if abs((a + math.pi) % math.tau - math.pi) < 1.35 else 0)
    head_cap(b, low, lambda a, t: 0.036 + 0.018 * (1 - front(a)) * math.sin(math.pi * t) + 0.010 * t, "M_Jacket", rows=9, n=30, inner=0.016)
    b.loft([(1.42, 0.125, 0.110, 0, -0.03), (1.47, 0.120, 0.108, 0, -0.026), (1.52, 0.118, 0.110, 0, -0.030)], "M_JacketDark", "Neck", n=18, sub=2, caps=False)


def build_glasses(part):
    for name, lens in (("Glasses_Vista", "M_LensClear"), ("Glasses_Sol", "M_LensSun")):
        b = part(name)
        for sx in (1, -1):
            c = Vector((sx * 0.052, 0.158, 1.662))
            rot = Matrix.Rotation(-sx * 0.22, 3, "Z")
            b.rbox(c, (0.062, 0.005, 0.044), lens, "Head", bevel=0.012, rot=rot)
            for k in range(12):
                a0, a1 = k / 12 * math.tau, (k + 1) / 12 * math.tau
                p0, p1 = (c + rot @ Vector((sup(a, 0.034, 0.025, 3.2)[0], 0.002, sup(a, 0.034, 0.025, 3.2)[1])) for a in (a0, a1))
                b.tube([(*p0, 0.0032), (*p1, 0.0032)], "M_Frame", "Head", n=5, sub=1)
            b.tube([(sx * 0.085, 0.149, 1.670, 0.0035), (sx * 0.134, 0.080, 1.668, 0.0035), (sx * 0.146, 0.000, 1.664, 0.0035)], "M_Frame", "Head", n=5, sub=2)
        b.tube([(-0.020, 0.164, 1.666, 0.003), (0, 0.168, 1.670, 0.003), (0.020, 0.164, 1.666, 0.003)], "M_Frame", "Head", n=5, sub=2)


def pack_straps(b, mat, bot_z=0.98, width=0.042, y_back=-0.15):
    """Tirants: de la motxilla, per sobre l'espatlla, pel pit i cap a l'aixella."""
    for sx in (1, -1):
        P = [Vector((sx * 0.082, y_back, 1.372)), Vector((sx * 0.092, -0.092, 1.436)), Vector((sx * 0.104, -0.010, 1.462)), Vector((sx * 0.112, 0.068, 1.438))]
        N = [Vector((0, -0.7, 0.7)), Vector((0, -0.3, 1)), Vector((0, 0.05, 1)), Vector((0, 0.6, 0.8))]
        for a, z in ((0.80, 1.375), (0.82, 1.30), (0.88, 1.20), (1.02, 1.10), (1.35, 1.02), (1.85, bot_z)):
            P.append(torso_pt(sx * a, z, 0.044))
            N.append(torso_n(sx * a, z))
        b.ribbon(P, width, 0.013, mat, torso_w, N, sub=2)
        on_torso(b, sx * 0.86, 1.215, (width * 1.15, 0.016, 0.020), "M_Metal", 0.044, bevel=0.005)


def build_bags(part):
    # Motxilla de trekking amb tapa enrotllada
    b = part("Bag_Trekking", True)
    b.rbox((0, -0.232, 1.165), (0.290, 0.165, 0.430), "M_Backpack", "Chest", bevel=0.045, taper=(0.94, 0.92), seg=3)
    b.rbox((0, -0.236, 1.385), (0.300, 0.185, 0.100), "M_BackpackDark", "Chest", bevel=0.042, seg=3)
    b.rbox((0, -0.322, 1.065), (0.215, 0.055, 0.170), "M_BackpackDark", "Chest", bevel=0.020)
    b.rbox((0, -0.330, 1.140), (0.225, 0.052, 0.045), "M_Backpack", "Chest", bevel=0.014)
    for sx in (1, -1):
        b.rbox((sx * 0.158, -0.225, 1.070), (0.050, 0.120, 0.190), "M_BackpackDark", "Chest", bevel=0.020)
        P = [(sx * 0.075, -0.322, 1.420), (sx * 0.075, -0.334, 1.360), (sx * 0.075, -0.326, 1.280), (sx * 0.075, -0.330, 1.190)]
        b.ribbon(P, 0.024, 0.009, "M_Strap", "Chest", [Vector((0, -1, 0))] * 4, sub=2)
        b.rbox((sx * 0.075, -0.336, 1.262), (0.034, 0.012, 0.026), "M_Metal", "Chest", bevel=0.005)
    b.tube([(-0.035, -0.165, 1.425, 0.007), (-0.02, -0.160, 1.462, 0.007), (0.02, -0.160, 1.462, 0.007), (0.035, -0.165, 1.425, 0.007)], "M_Strap", "Chest", n=6)
    pack_straps(b, "M_Strap")

    # Bossa bandolera: penja darrere el maluc esquerre, amb la corretja creuada
    b = part("Bag_Bandolera", True)
    c = torso_pt(math.radians(-128), 0.90, 0.085)
    nrm = torso_n(math.radians(-128), 0.90)
    rot = Matrix((Vector((0, 0, 1)).cross(nrm) * -1, nrm, Vector((0, 0, 1)))).transposed()
    b.rbox(c, (0.250, 0.085, 0.190), "M_Backpack", "Hips", bevel=0.022, rot=rot)
    b.rbox(c + nrm * 0.012 + Vector((0, 0, 0.034)), (0.262, 0.086, 0.135), "M_BackpackDark", "Hips", bevel=0.020, rot=rot)
    side = rot.col[0]
    for s in (1, -1):
        b.rbox(c + nrm * 0.056 + side * s * 0.065 + Vector((0, 0, -0.026)), (0.022, 0.010, 0.050), "M_Strap", "Hips", bevel=0.004, rot=rot)
        b.rbox(c + nrm * 0.060 + side * s * 0.065 + Vector((0, 0, -0.030)), (0.028, 0.010, 0.018), "M_Metal", "Hips", bevel=0.004, rot=rot)
    # davant: de l'espatlla dreta cap al maluc esquerre; darrere: torna a pujar
    for pts in (((0.62, 1.385), (0.38, 1.31), (0.08, 1.20), (-0.30, 1.10), (-0.78, 1.02), (-1.45, 0.965)),
                ((2.52, 1.385), (2.75, 1.31), (3.05, 1.20), (3.40, 1.11), (3.75, 1.03), (4.10, 0.975))):
        P = [torso_pt(a, z, 0.043) for a, z in pts]
        N = [torso_n(a, z) for a, z in pts]
        over = Vector((0.104, -0.010, 1.462))
        mid = Vector((0.112, 0.062 if pts[0][0] < 1 else -0.080, 1.440))
        b.ribbon([over, mid] + P, 0.034, 0.011, "M_Strap", torso_w, [Vector((0, 0, 1)), Vector((0, mid.y * 6, 0.8))] + N, sub=2)

    # Sac lleuger de cordó
    b = part("Bag_Sac", True)
    b.loft([(0.985, 0.070, 0.040, 0, -0.195), (1.000, 0.105, 0.062, 0, -0.200), (1.060, 0.132, 0.078, 0, -0.205), (1.180, 0.130, 0.076, 0, -0.203), (1.290, 0.108, 0.062, 0, -0.193), (1.335, 0.070, 0.038, 0, -0.180), (1.350, 0.052, 0.028, 0, -0.176), (1.385, 0.076, 0.042, 0, -0.178)], "M_Backpack", "Chest", n=16, sub=2, p=2.6)
    b.loft([(1.340, 0.058, 0.034, 0, -0.176), (1.350, 0.060, 0.036, 0, -0.176), (1.360, 0.058, 0.034, 0, -0.176)], "M_Strap", "Chest", n=14, sub=1)
    b.rbox((0, -0.272, 1.110), (0.130, 0.024, 0.110), "M_BackpackDark", "Chest", bevel=0.010)
    pack_straps(b, "M_Strap", bot_z=1.02, width=0.020, y_back=-0.165)

    b = part("Tripod")
    b.tube([(0.200, -0.250, 0.960, 0.020), (0.200, -0.250, 1.300, 0.022), (0.200, -0.250, 1.420, 0.022)], "M_Tripod", "Chest", n=8, sub=1)
    b.tube([(0.200, -0.250, 1.420, 0.030), (0.200, -0.250, 1.465, 0.030)], "M_Frame", "Chest", n=8, sub=1)
    for z in (0.975, 1.20):
        b.tube([(0.200, -0.250, z, 0.026), (0.200, -0.250, z + 0.03, 0.026)], "M_Frame", "Chest", n=8, sub=1)


def build_strap(part):
    # Corretja de la càmera: volta el coll i baixa fins a l'os Camera
    b = part("Strap")

    def w(v):
        return mix("Camera", "Neck", smooth(1.215, 1.44, v[2]))

    for sx in (1, -1):
        P = [(0, -0.100, 1.468), (sx * 0.070, -0.075, 1.474), (sx * 0.106, -0.008, 1.480), (sx * 0.104, 0.070, 1.450), (sx * 0.098, 0.150, 1.370), (sx * 0.094, 0.205, 1.290), (sx * 0.092, 0.246, 1.205)]
        N = [Vector((0, -1, 0.5)), Vector((sx * 0.5, -0.6, 0.7)), Vector((sx * 0.7, 0, 0.8)), Vector((sx * 0.3, 0.6, 0.7)), Vector((0, 1, 0.5)), Vector((0, 1, 0.4)), Vector((0, 1, 0.4))]
        b.ribbon(P, 0.020, 0.007, "M_Strap", w, N, sub=3)


# ---------------------------------------------------------------------------
# Variants de cos: el mateix patró deformat per a noi, noia i neutre
# ---------------------------------------------------------------------------

BODY_SHAPES = {
    # torso: (z, escala x, escala y); arm/leg: escala del gruix; sh: desplaçament de l'espatlla
    "m": dict(torso=[(0.80, 1.00, 1.00), (0.95, 1.00, 1.00), (1.10, 1.03, 1.02), (1.28, 1.08, 1.05), (1.42, 1.09, 1.04)], arm=1.08, leg=1.03, sh=0.014, bust=0.0, jaw=1.07, chin=1.0, neck=1.12, eye=0.94, brow=1.25),
    "f": dict(torso=[(0.74, 1.03, 1.02), (0.90, 1.05, 1.04), (1.08, 0.89, 0.92), (1.26, 0.92, 0.95), (1.42, 0.90, 0.95)], arm=0.86, leg=0.97, sh=-0.021, bust=0.034, jaw=0.94, chin=0.98, neck=0.86, eye=1.14, brow=0.72),
    "n": dict(torso=[(0.80, 1.00, 1.00), (1.10, 0.97, 0.98), (1.42, 0.99, 1.0)], arm=0.97, leg=1.0, sh=-0.003, bust=0.0, jaw=0.98, chin=1.0, neck=0.98, eye=1.0, brow=1.0),
}


def warp(v, w, shape, name):
    S = BODY_SHAPES[shape]
    x, y, z = v
    arm = sum(k for b_, k in w.items() if "Arm" in b_ or "Hand" in b_)
    leg = sum(k for b_, k in w.items() if "Leg" in b_ or "Foot" in b_)
    if name in ("Head", "Face_Eyes", "Face_Brows", "Face_Mouth", "Face_Smile"):
        if name == "Face_Eyes":
            c = Vector((math.copysign(0.046, x), y, 1.660))
            k = S["eye"]
            return (c.x + (x - c.x) * k, y, c.z + (z - c.z) * k)
        if name == "Face_Brows":
            zc = 1.697 + (0.003 if shape == "f" else -0.003 if shape == "m" else 0)
            return (x, y, zc + (z - 1.697) * S["brow"])
        if z < 1.495 and math.hypot(x, y) < 0.075:
            return (x * S["neck"], y * S["neck"], z)
        t = smooth(1.66, 1.53, z) if z < 1.66 else 0
        kx = lerp(1, S["jaw"], t)
        return (x * kx, y, z)
    if arm > 0.4 and abs(x) > 0.09:
        c = math.copysign(SH_X, x)
        k = S["arm"] if name != "Hands" else lerp(1, S["arm"], 0.7)
        t = smooth(1.45, 1.36, z) if z < 1.45 else 0  # l'espatlla manté l'empalme amb el tors
        return (c + (x - c) * lerp(1, k, t) + math.copysign(S["sh"], x), y * lerp(1, k, t), z)
    kx, ky = table(S["torso"], z)
    if leg > 0.4 and name.startswith("Pants"):
        t = smooth(0.92, 0.70, z) if z < 0.92 else 0
        c = math.copysign(LEG_X, x)
        x2 = c + (x - c) * lerp(1, S["leg"], t)
        return (x2 * lerp(kx, 1, t), y * lerp(ky, S["leg"], t), z)
    if name.startswith("Bag") and y < -0.16:
        return (x * lerp(1, kx, 0.5), y + (0.008 if shape == "f" else -0.006 if shape == "m" else 0), z)
    if S["bust"] and y > 0.03:
        g = math.exp(-(((abs(x) - 0.072) / 0.055) ** 2) - ((z - 1.255) / 0.062) ** 2)
        y += S["bust"] * g
    return (x * kx, y * ky, z)


def build_parts():
    """Retorna {nom: Builder}; les peces amb variant surten amb sufix _m, _f i _n."""
    base: dict[str, tuple[Builder, bool]] = {}

    def part(name, shaped=False):
        base[name] = (Builder(name), shaped)
        return base[name][0]

    for fn in (build_head, build_hands, build_tops, build_legs, build_hair, build_hats, build_glasses, build_bags, build_strap):
        fn(part)

    out: dict[str, Builder] = {}
    for name, (b, shaped) in base.items():
        if not shaped:
            out[name] = b
            continue
        for shape in BODY_SHAPES:
            c = Builder(f"{name}_{shape}")
            c.faces, c.fmat, c.weights = b.faces, b.fmat, b.weights
            c.verts = [warp(v, w, shape, name) for v, w in zip(b.verts, b.weights)]
            out[c.name] = c
    return out


def make_objects(parts, mats, arm):
    objs = []
    for name, b in parts.items():
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(b.verts, [], b.faces)
        mat_names = sorted(set(b.fmat))
        for mn in mat_names:
            mesh.materials.append(mats[mn])
        mesh.polygons.foreach_set("material_index", [mat_names.index(m) for m in b.fmat])
        mesh.polygons.foreach_set("use_smooth", [True] * len(b.faces))
        mesh.update()
        mesh.set_sharp_from_angle(angle=math.radians(48))
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        groups: dict[str, object] = {}
        for i, w in enumerate(b.weights):
            for bn, k in w.items():
                if k <= 0.002:
                    continue
                if bn not in groups:
                    groups[bn] = obj.vertex_groups.new(name=bn)
                groups[bn].add([i], k, "REPLACE")
        obj.parent = arm
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        objs.append(obj)
    return objs


# ---------------------------------------------------------------------------
# Animacions
# ---------------------------------------------------------------------------

def q(rx=0.0, ry=0.0, rz=0.0):
    return Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_quaternion()


A_POSE = {"UpperArm.R": q(0, 0, -7), "UpperArm.L": q(0, 0, 7), "LowerArm.R": q(8), "LowerArm.L": q(8)}


def base_pose():
    return {k: v.copy() for k, v in A_POSE.items()}


def aim_quat(arm, bone_name, target_head, target_tail, pose_matrices):
    """Quaternió local perquè l'os vagi de target_head cap a target_tail (espai armadura)."""
    bone = arm.data.bones[bone_name]
    rest = bone.matrix_local.to_3x3()
    rest_dir = rest.col[1].normalized()
    want = (Vector(target_tail) - Vector(target_head)).normalized()
    # Rotació mínima en espai armadura que porta la direcció de repòs a la desitjada
    world_rot = rest_dir.rotation_difference(want)
    desired = world_rot.to_matrix() @ rest
    parent_m = pose_matrices.get(bone.parent.name) if bone.parent else None
    if parent_m is None and bone.parent is not None:
        parent_m = bone.parent.matrix_local.to_3x3()
    parent_rest = bone.parent.matrix_local.to_3x3() if bone.parent else Matrix.Identity(3)
    # pose_local = rest^-1 * parent_rest * parent_pose^-1 * desired
    local = rest.inverted() @ parent_rest @ parent_m.inverted() @ desired if bone.parent else rest.inverted() @ desired
    pose_matrices[bone_name] = desired
    return local.to_quaternion()


def two_bone_ik(shoulder, hand, pole, l1, l2):
    """Posició del colze perquè la mà arribi a `hand` (IK analítica de dos ossos)."""
    S, H, P = Vector(shoulder), Vector(hand), Vector(pole)
    d = H - S
    dist = min(d.length, l1 + l2 - 1e-4)
    dn = d.normalized()
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, l1 * l1 - a * a))
    perp = (P - S) - dn * (P - S).dot(dn)
    perp = perp.normalized() if perp.length > 1e-6 else Vector((0, 0, -1))
    return S + dn * a + perp * h, S + dn * dist


def chain_pose(arm, side, shoulder, elbow_pole, hand, hand_tip, chest_rot=Matrix.Identity(3)):
    """Calcula quaternions per UpperArm/LowerArm/Hand perquè la mà arribi a `hand`."""
    l1 = Z_SHOULDER - Z_ELBOW
    l2 = Z_ELBOW - Z_WRIST
    elbow, hand = two_bone_ik(shoulder, hand, elbow_pole, l1, l2)
    mats = {"Chest": chest_rot @ arm.data.bones["Chest"].matrix_local.to_3x3()}
    out = {}
    out[f"UpperArm.{side}"] = aim_quat(arm, f"UpperArm.{side}", shoulder, elbow, mats)
    out[f"LowerArm.{side}"] = aim_quat(arm, f"LowerArm.{side}", elbow, hand, mats)
    out[f"Hand.{side}"] = aim_quat(arm, f"Hand.{side}", hand, hand_tip, mats)
    return out


def set_key(arm, frame, pose, hips=(0, 0, 0), cam=(0, 0, 0)):
    for pb in arm.pose.bones:
        pb.rotation_quaternion = pose.get(pb.name, Quaternion())
        pb.location = (0, 0, 0)
    # Hips: espai local (x=+X, y=amunt, z=enrere)
    arm.pose.bones["Hips"].location = (hips[0], hips[2], -hips[1])
    arm.pose.bones["Camera"].location = cam
    for pb in arm.pose.bones:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        pb.keyframe_insert("location", frame=frame)


def new_action(arm, name):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    return act


def finish_action(arm, act, end):
    act.frame_range = (0, end)
    act.use_frame_range = True
    track = arm.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, 0, act)
    strip.name = act.name
    arm.animation_data.action = None


def legs(rU_R, rL_R, rF_R, rU_L, rL_L, rF_L):
    return {
        "UpperLeg.R": q(rU_R), "LowerLeg.R": q(rL_R), "Foot.R": q(rF_R),
        "UpperLeg.L": q(rU_L), "LowerLeg.L": q(rL_L), "Foot.L": q(rF_L),
    }


def build_animations(arm):
    # Idle: respiració suau i balanceig de braços (2 s)
    act = new_action(arm, "Idle")
    for f, br in ((0, 0), (30, 1), (60, 0)):
        p = base_pose()
        p["Chest"] = q(1.5 * br)
        p["Head"] = q(-1.5 * br, 2 * br)
        p["UpperArm.R"] = q(1.5 * br, 0, -7 - 1.5 * br)
        p["UpperArm.L"] = q(-1 * br, 0, 7 + 1.5 * br)
        set_key(arm, f, p, hips=(0, 0, -0.005 * br))
    finish_action(arm, act, 60)

    # Walk: cicle d'1 s (dos passos). Pas natural ≈ 1,5 m/s
    act = new_action(arm, "Walk")
    keys = [
        (0, 28, -8, -8, -22, -18, 12, 0),
        (8, 5, -30, 5, -5, -55, 15, 1),
        (15, -22, -18, 12, 28, -8, -8, 0),
        (23, -5, -55, 15, 5, -30, 5, 1),
        (30, 28, -8, -8, -22, -18, 12, 0),
    ]
    for f, uR, lR, fR, uL, lL, fL, up in keys:
        p = base_pose()
        p.update(legs(uR, lR, fR, uL, lL, fL))
        swing = (uR - uL) / 50.0  # -1..1
        p["UpperArm.R"] = q(-22 * swing, 0, -7)
        p["UpperArm.L"] = q(22 * swing, 0, 7)
        p["LowerArm.R"] = q(18 - 8 * swing)
        p["LowerArm.L"] = q(18 + 8 * swing)
        p["Spine"] = q(-3, 5 * swing)
        p["Chest"] = q(0, -8 * swing)
        p["Hips"] = q(0, 6 * swing)
        set_key(arm, f, p, hips=(0, 0, 0.025 * up - 0.015))
    finish_action(arm, act, 30)

    # Run: cicle de 0,66 s. Pas natural ≈ 4 m/s
    act = new_action(arm, "Run")
    keys = [
        (0, 50, -25, -10, -35, -70, 30, 0),
        (5, 15, -95, 10, -10, -40, 10, 1),
        (10, -35, -70, 30, 50, -25, -10, 0),
        (15, -10, -40, 10, 15, -95, 10, 1),
        (20, 50, -25, -10, -35, -70, 30, 0),
    ]
    for f, uR, lR, fR, uL, lL, fL, up in keys:
        p = base_pose()
        p.update(legs(uR, lR, fR, uL, lL, fL))
        swing = (uR - uL) / 85.0
        p["UpperArm.R"] = q(-45 * swing, 0, -10)
        p["UpperArm.L"] = q(45 * swing, 0, 10)
        p["LowerArm.R"] = q(75)
        p["LowerArm.L"] = q(75)
        p["Spine"] = q(-12, 8 * swing)
        p["Chest"] = q(-2, -12 * swing)
        p["Neck"] = q(8)
        p["Hips"] = q(0, 10 * swing)
        set_key(arm, f, p, hips=(0, 0, 0.06 * up - 0.04))
    finish_action(arm, act, 20)

    # Crouch: ajupit per a contrapicats (respiració, 2 s)
    def crouch_pose(br=0.0, step=0.0):
        p = base_pose()
        p.update(legs(88 + 12 * step, -135 + 10 * step, 48 - 20 * step, 88 - 12 * step, -135 - 10 * step, 48 + 20 * step))
        p["Hips"] = q(-10)
        p["Spine"] = q(-14 - 1.5 * br)
        p["Chest"] = q(-6)
        p["Neck"] = q(12)
        p["Head"] = q(10)
        p["UpperArm.R"] = q(35, 0, -12)
        p["UpperArm.L"] = q(35, 0, 12)
        p["LowerArm.R"] = q(55)
        p["LowerArm.L"] = q(55)
        return p

    act = new_action(arm, "Crouch")
    for f, br in ((0, 0), (30, 1), (60, 0)):
        set_key(arm, f, crouch_pose(br), hips=(0, 0.02, -0.45 - 0.008 * br))
    finish_action(arm, act, 60)

    act = new_action(arm, "CrouchWalk")
    for f, st in ((0, 1), (10, 0), (20, -1), (30, 0), (40, 1)):
        set_key(arm, f, crouch_pose(0, st), hips=(0, 0.02, -0.44 + 0.01 * abs(st)))
    finish_action(arm, act, 40)

    # Jump: posat a l'aire (cames recollides, braços amunt)
    act = new_action(arm, "Jump")
    for f in (0, 10):
        p = base_pose()
        p.update(legs(45, -70, 15, 15, -40, 10))
        p["UpperArm.R"] = q(25, 0, -40)
        p["UpperArm.L"] = q(15, 0, 40)
        p["LowerArm.R"] = q(30)
        p["LowerArm.L"] = q(30)
        p["Spine"] = q(-6)
        set_key(arm, f, p, hips=(0, 0, 0.02))
    finish_action(arm, act, 10)

    # Photo: alça la càmera a l'ull (0,4 s) i la manté
    act = new_action(arm, "Photo")
    cam_target = Vector((0.0, 0.27, 1.665))
    cam_off = cam_target - CAM_REST
    sh_R = Vector((SH_X, 0, Z_SHOULDER))
    sh_L = Vector((-SH_X, 0, Z_SHOULDER))
    hold = base_pose()
    hold["Head"] = q(-4)
    hold["Neck"] = q(-3)
    hold.update(chain_pose(arm, "R", sh_R, (0.3, 0.12, 1.22), (0.11, 0.27, 1.6), (0.085, 0.3, 1.68)))
    hold.update(chain_pose(arm, "L", sh_L, (-0.24, 0.2, 1.24), (-0.03, 0.36, 1.56), (0.0, 0.39, 1.63)))
    half = {k: Quaternion().slerp(v, 0.5) for k, v in hold.items()}
    for k, v in base_pose().items():
        half[k] = v.slerp(hold[k], 0.5)
    set_key(arm, 0, base_pose(), cam=(0, 0, 0))
    set_key(arm, 6, half, cam=tuple(cam_off * 0.45))
    set_key(arm, 12, hold, cam=tuple(cam_off))
    p2 = {k: v.copy() for k, v in hold.items()}
    p2["Chest"] = q(1)
    set_key(arm, 36, p2, cam=tuple(cam_off + Vector((0, 0, 0.004))))
    set_key(arm, 60, hold, cam=tuple(cam_off))
    finish_action(arm, act, 60)

    # Hold (posat «càmera a punt»): les dues mans aguanten la càmera al pit
    act = new_action(arm, "Hold")
    grip = base_pose()
    grip.update(chain_pose(arm, "R", sh_R, (0.42, -0.10, 1.10), (0.135, 0.205, 1.135), (0.070, 0.270, 1.150)))
    grip.update(chain_pose(arm, "L", sh_L, (-0.42, -0.10, 1.10), (-0.135, 0.215, 1.115), (-0.060, 0.285, 1.125)))
    for f, br in ((0, 0), (35, 1), (70, 0)):
        p = {k: v.copy() for k, v in grip.items()}
        p["Head"] = q(-1.5 * br, 3 * br)
        set_key(arm, f, p, cam=(0, 0, 0.002 * br))
    finish_action(arm, act, 70)

    # Wave (posat «salutació»)
    act = new_action(arm, "Wave")
    for f, s in ((0, -1), (10, 1), (20, -1), (30, 1), (40, -1)):
        p = base_pose()
        p["UpperArm.R"] = q(15, 0, -150)
        p["LowerArm.R"] = q(0, 0, -25 + 20 * s)
        p["Hand.R"] = q(0, 0, 10 * s)
        p["Head"] = q(0, -6, -4)
        p["Chest"] = q(0, -4)
        set_key(arm, f, p)
    finish_action(arm, act, 40)

    # Think (posat «pensatiu»): mà a la barbeta
    act = new_action(arm, "Think")
    think = base_pose()
    think.update(chain_pose(arm, "R", Vector((SH_X, 0, Z_SHOULDER)), (0.22, 0.17, 1.2), (0.06, 0.2, 1.48), (0.03, 0.2, 1.56)))
    think.update(chain_pose(arm, "L", Vector((-SH_X, 0, Z_SHOULDER)), (-0.3, 0.12, 1.16), (-0.05, 0.22, 1.13), (0.12, 0.2, 1.15)))
    for f, t in ((0, 0), (40, 1), (80, 0)):
        p = {k: v.copy() for k, v in think.items()}
        p["Head"] = q(4 + 3 * t, 0, 8 - 4 * t)
        p["Neck"] = q(3)
        set_key(arm, f, p)
    finish_action(arm, act, 80)


# ---------------------------------------------------------------------------
# Execució
# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    mats = make_materials()
    arm = build_armature()
    parts = build_parts()
    objs = make_objects(parts, mats, arm)
    build_animations(arm)
    scene.frame_set(0)

    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips_merged_animation_name="Idle",
        export_force_sampling=True,
        export_frame_step=1,
        export_def_bones=False,
        export_morph=False,
        export_normals=True,
        export_texcoords=False,
        export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in objs)
    print(f"[photographer] {len(objs)} malles, {tris} cares, {len(bpy.data.actions)} animacions -> {OUT_GLB}")


if __name__ == "__main__" or "bpy" in sys.modules:
    main()
