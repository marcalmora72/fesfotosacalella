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
    "M_Jacket": ("#1e3a5f", 0.78, 0.0),
    "M_JacketDark": ("#172e4b", 0.85, 0.0),
    "M_Shirt": ("#e7e5e4", 0.85, 0.0),
    "M_Pants": ("#1e293b", 0.88, 0.0),
    "M_Skin": ("#e0ac85", 0.65, 0.0),
    "M_Hair": ("#5b3a29", 0.85, 0.0),
    "M_Strap": ("#7c5a3a", 0.8, 0.0),
    "M_Backpack": ("#8b7d5c", 0.9, 0.0),
    "M_BackpackDark": ("#6b6047", 0.9, 0.0),
    # fixos
    "M_Shoe": ("#292524", 0.9, 0.0),
    "M_Sole": ("#d6d3d1", 0.9, 0.0),
    "M_Eye": ("#1c1917", 0.5, 0.0),
    "M_Mouth": ("#7f1d1d", 0.6, 0.0),
    "M_Metal": ("#a8a29e", 0.4, 0.5),
    "M_Frame": ("#292524", 0.5, 0.0),
    "M_LensClear": ("#bae6fd", 0.15, 0.4),
    "M_LensSun": ("#0c0a09", 0.15, 0.4),
    "M_Beret": ("#44403c", 0.9, 0.0),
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
# Primitives low-poly (retornen vèrtexs + cares en coordenades del món)
# ---------------------------------------------------------------------------

class Builder:
    """Acumula geometria d'una malla amb material i os per cara/vèrtex."""

    def __init__(self, name: str):
        self.name = name
        self.verts: list[tuple[float, float, float]] = []
        self.vbone: list[str] = []
        self.faces: list[tuple[int, ...]] = []
        self.fmat: list[str] = []

    def _add(self, verts, faces, mat, bone):
        base = len(self.verts)
        for i, v in enumerate(verts):
            self.verts.append(tuple(v))
            self.vbone.append(bone(v) if callable(bone) else bone[i] if isinstance(bone, list) else bone)
        for f in faces:
            self.faces.append(tuple(base + i for i in f))
            self.fmat.append(mat)

    # Secció lofted al llarg de Z: rings = [(z, rx, ry, cx, cy)], n costats
    def loft(self, rings, mat, bone, n=8, cap_bottom=True, cap_top=True, phase=0.5):
        verts, faces = [], []
        for (z, rx, ry, cx, cy) in rings:
            for k in range(n):
                a = (k + phase) / n * math.tau
                verts.append((cx + rx * math.cos(a), cy + ry * math.sin(a), z))
        for r in range(len(rings) - 1):
            for k in range(n):
                a, b = r * n + k, r * n + (k + 1) % n
                faces.append((a, b, b + n, a + n))
        if cap_bottom:
            faces.append(tuple(reversed(range(n))))
        if cap_top:
            last = (len(rings) - 1) * n
            faces.append(tuple(range(last, last + n)))
        self._add(verts, faces, mat, bone)

    def box(self, center, size, mat, bone, top_scale=(1.0, 1.0), top_shift=(0.0, 0.0)):
        cx, cy, cz = center
        sx, sy, sz = (s / 2 for s in size)
        tx, ty = top_scale
        verts = [
            (cx - sx, cy - sy, cz - sz), (cx + sx, cy - sy, cz - sz),
            (cx + sx, cy + sy, cz - sz), (cx - sx, cy + sy, cz - sz),
            (cx - sx * tx + top_shift[0], cy - sy * ty + top_shift[1], cz + sz),
            (cx + sx * tx + top_shift[0], cy - sy * ty + top_shift[1], cz + sz),
            (cx + sx * tx + top_shift[0], cy + sy * ty + top_shift[1], cz + sz),
            (cx - sx * tx + top_shift[0], cy + sy * ty + top_shift[1], cz + sz),
        ]
        faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self._add(verts, faces, mat, bone)

    def beam(self, p0, p1, width, thick, mat, bone, up=(0, 0, 1)):
        """Prisma rectangular entre dos punts (corretges, cremalleres, cordons)."""
        a, b = Vector(p0), Vector(p1)
        d = (b - a).normalized()
        u = Vector(up)
        if abs(d.dot(u)) > 0.95:
            u = Vector((0, 1, 0))
        side = d.cross(u).normalized() * (width / 2)
        nrm = side.cross(d).normalized() * (thick / 2)
        verts = [a - side - nrm, a + side - nrm, a + side + nrm, a - side + nrm,
                 b - side - nrm, b + side - nrm, b + side + nrm, b - side + nrm]
        faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        self._add([tuple(v) for v in verts], faces, mat, bone)

    def ellipsoid(self, center, radii, mat, bone, segs=8, rings=6, keep=None, rot_x=0.0):
        """Esfera facetada; `keep(centroide)` permet retallar casquets (cabell, caputxa)."""
        cx, cy, cz = center
        rx, ry, rz = radii
        rot = Matrix.Rotation(rot_x, 3, "X")
        verts = [(0, 0, -rz)]
        for r in range(1, rings):
            phi = -math.pi / 2 + r * math.pi / rings
            for s in range(segs):
                th = (s + 0.5) / segs * math.tau
                verts.append((rx * math.cos(phi) * math.cos(th), ry * math.cos(phi) * math.sin(th), rz * math.sin(phi)))
        verts.append((0, 0, rz))
        verts = [tuple(Vector((cx, cy, cz)) + rot @ Vector(v)) for v in verts]
        top = len(verts) - 1
        faces = []
        for s in range(segs):
            faces.append((0, 1 + (s + 1) % segs, 1 + s))
        for r in range(rings - 2):
            for s in range(segs):
                a = 1 + r * segs + s
                b = 1 + r * segs + (s + 1) % segs
                faces.append((a, b, b + segs, a + segs))
        last = 1 + (rings - 2) * segs
        for s in range(segs):
            faces.append((last + s, last + (s + 1) % segs, top))
        if keep is not None:
            def centroid(f):
                return Vector([sum(verts[i][k] for i in f) / len(f) for k in range(3)])
            faces = [f for f in faces if keep(centroid(f))]
            used = sorted({i for f in faces for i in f})
            remap = {old: new for new, old in enumerate(used)}
            verts = [verts[i] for i in used]
            faces = [tuple(remap[i] for i in f) for f in faces]
        self._add(verts, faces, mat, bone)


# ---------------------------------------------------------------------------
# Esquelet
# ---------------------------------------------------------------------------

SH_X = 0.27      # espatlles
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
    ("Camera", tuple(CAM_REST), tuple(CAM_REST + Vector((0, 0.1, 0))), "Root", "fwd"),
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
# Modelat de les peces
# ---------------------------------------------------------------------------

def torso_bone(v):
    z = v[2]
    if z < Z_SPINE - 0.02:
        return "Hips"
    if z < Z_CHEST:
        return "Spine"
    return "Chest"


def arm_bone(side):
    def f(v):
        z = v[2]
        if z > Z_ELBOW - 0.01:
            return f"UpperArm.{side}"
        if z > Z_WRIST:
            return f"LowerArm.{side}"
        return f"Hand.{side}"
    return f


def leg_bone(side):
    def f(v):
        z = v[2]
        if z > Z_KNEE:
            return f"UpperLeg.{side}"
        if z > Z_ANKLE + 0.01:
            return f"LowerLeg.{side}"
        return f"Foot.{side}"
    return f


def head_bone(v):
    return "Head" if v[2] > Z_HEAD - 0.01 else "Neck"


TORSO_RINGS = [  # z, rx, ry, cx, cy
    (0.86, 0.200, 0.135, 0, 0.0),
    (1.00, 0.205, 0.130, 0, 0.0),
    (1.18, 0.225, 0.140, 0, 0.005),
    (1.36, 0.240, 0.145, 0, 0.0),
    (1.44, 0.205, 0.125, 0, -0.005),
    (1.48, 0.090, 0.075, 0, -0.005),
]


def scaled_rings(rings, grow):
    return [(z, rx + grow, ry + grow, cx, cy) for (z, rx, ry, cx, cy) in rings]


def arm_rings(sx, r_top=0.072, r_elbow=0.062, r_wrist=0.05, z_from=Z_SHOULDER + 0.03, z_to=Z_WRIST + 0.01):
    x = sx * SH_X
    rings = [
        (z_from, r_top * 0.9, r_top * 0.9, x, 0),
        (Z_SHOULDER - 0.04, r_top, r_top, x, 0),
        (Z_ELBOW + 0.02, r_elbow, r_elbow, x, 0),
        (Z_ELBOW - 0.02, r_elbow, r_elbow, x, 0.005),
        (z_to, r_wrist, r_wrist, x, 0.01),
    ]
    return [r for r in rings if z_to <= r[0] <= z_from]


def build_parts():
    parts: dict[str, Builder] = {}

    def part(name):
        parts[name] = Builder(name)
        return parts[name]

    # --- Cos base: cap, coll, mans, orelles, nas -------------------------------
    body = part("Body")
    body.loft([(Z_NECK - 0.04, 0.062, 0.062, 0, 0), (Z_HEAD + 0.04, 0.058, 0.058, 0, 0.005)], "M_Skin", head_bone, n=6)
    body.ellipsoid((0, 0.008, 1.665), (0.142, 0.152, 0.17), "M_Skin", "Head", segs=10, rings=7)
    body.box((0, 0.17, 1.635), (0.045, 0.04, 0.07), "M_Skin", "Head", top_scale=(0.4, 0.3), top_shift=(0, -0.012))
    for sx in (1, -1):
        body.box((sx * 0.145, -0.005, 1.66), (0.03, 0.05, 0.07), "M_Skin", "Head")
        side = "R" if sx > 0 else "L"
        x = sx * SH_X
        # mà: palmell + polze
        body.loft([(Z_WRIST + 0.005, 0.045, 0.05, x, 0.012), (0.82, 0.048, 0.055, x, 0.015), (Z_HAND_END, 0.035, 0.045, x, 0.02)], "M_Skin", f"Hand.{side}", n=6)
        body.box((x - sx * 0.035, 0.045, 0.835), (0.03, 0.03, 0.06), "M_Skin", f"Hand.{side}")

    # Ulls, celles i boca
    eyes = part("Face_Eyes")
    for sx in (1, -1):
        eyes.box((sx * 0.055, 0.152, 1.675), (0.032, 0.02, 0.038), "M_Eye", "Head")
    brows = part("Face_Brows")
    for sx in (1, -1):
        brows.beam((sx * 0.025, 0.158, 1.718), (sx * 0.085, 0.152, 1.712), 0.018, 0.016, "M_Hair", "Head")
    mouth = part("Face_Mouth")
    mouth.box((0, 0.163, 1.585), (0.055, 0.014, 0.012), "M_Mouth", "Head")
    smile = part("Face_Smile")
    smile.beam((-0.04, 0.155, 1.6), (0, 0.168, 1.578), 0.016, 0.014, "M_Mouth", "Head", up=(0, 1, 0))
    smile.beam((0, 0.168, 1.578), (0.04, 0.155, 1.6), 0.016, 0.014, "M_Mouth", "Head", up=(0, 1, 0))

    # --- Pantalons i sabates -----------------------------------------------------
    pants = part("Pants")
    pants.loft([(0.82, 0.185, 0.122, 0, 0), (0.96, 0.188, 0.122, 0, 0), (1.0, 0.18, 0.118, 0, 0)], "M_Pants", "Hips", n=8)
    for sx, side in ((1, "R"), (-1, "L")):
        x = sx * LEG_X
        pants.loft([
            (0.9, 0.098, 0.105, x, 0.0),
            (Z_KNEE + 0.03, 0.078, 0.082, x, 0.005),
            (Z_KNEE - 0.03, 0.074, 0.078, x, 0.005),
            (0.16, 0.066, 0.07, x, 0.0),
            (0.11, 0.07, 0.074, x, 0.0),
        ], "M_Pants", leg_bone(side), n=7)
    shoes = part("Shoes")
    for sx, side in ((1, "R"), (-1, "L")):
        x = sx * LEG_X
        shoes.box((x, 0.04, 0.075), (0.115, 0.24, 0.07), "M_Shoe", f"Foot.{side}", top_scale=(0.9, 0.75), top_shift=(0, -0.02))
        shoes.box((x, 0.045, 0.02), (0.125, 0.26, 0.04), "M_Sole", f"Foot.{side}")
        shoes.box((x, -0.01, 0.13), (0.1, 0.1, 0.06), "M_Shoe", f"LowerLeg.{side}")

    # --- Peces superiors -------------------------------------------------------
    # Jaqueta (per defecte): tors, mànigues, coll alçat, cremallera i punys
    jac = part("Top_Jaqueta")
    jac.loft(scaled_rings(TORSO_RINGS, 0.0), "M_Jacket", torso_bone, n=8)
    jac.loft([(1.44, 0.1, 0.09, 0, -0.005), (1.52, 0.085, 0.08, 0, -0.01)], "M_Jacket", "Chest", n=8, cap_bottom=False, cap_top=False)
    jac.beam((0, 0.148, 0.88), (0, 0.152, 1.42), 0.018, 0.012, "M_Metal", torso_bone)
    jac.box((0, 0.0, 0.875), (0.42, 0.29, 0.04), "M_JacketDark", "Hips")
    for sx, side in ((1, "R"), (-1, "L")):
        jac.loft(arm_rings(sx), "M_Jacket", arm_bone(side), n=7)
        jac.loft([(Z_WRIST + 0.05, 0.056, 0.056, sx * SH_X, 0.01), (Z_WRIST + 0.005, 0.056, 0.056, sx * SH_X, 0.01)], "M_JacketDark", f"LowerArm.{side}", n=7)
        jac.box((sx * 0.1, 0.15, 0.97), (0.1, 0.02, 0.012), "M_JacketDark", "Hips")  # ribets de butxaca
        jac.box((sx * 0.14, 0.0, 1.42), (0.14, 0.24, 0.04), "M_Jacket", "Chest")  # espatlles

    # Armilla de fotògraf (com la portada): samarreta + armilla amb butxaques
    arm_v = part("Top_Armilla")
    arm_v.loft(scaled_rings(TORSO_RINGS, -0.004), "M_Shirt", torso_bone, n=8)
    arm_v.loft([(r[0], r[1] + 0.014, r[2] + 0.016, r[3], r[4]) for r in TORSO_RINGS[:4]] + [(1.45, 0.17, 0.12, 0, -0.01)], "M_Jacket", torso_bone, n=8, cap_top=False)
    for sx, side in ((1, "R"), (-1, "L")):
        arm_v.loft(arm_rings(sx, z_to=1.25, r_top=0.078, r_elbow=0.072), "M_Shirt", arm_bone(side), n=7)
        arm_v.loft(arm_rings(sx, z_from=1.255, r_top=0.06, r_elbow=0.055, r_wrist=0.045), "M_Skin", arm_bone(side), n=6)
        arm_v.box((sx * 0.1, 0.165, 0.97), (0.12, 0.04, 0.12), "M_JacketDark", torso_bone)
        arm_v.box((sx * 0.1, 0.165, 1.25), (0.1, 0.035, 0.09), "M_JacketDark", torso_bone)
    arm_v.beam((0, 0.17, 0.9), (0, 0.168, 1.36), 0.012, 0.01, "M_Metal", torso_bone)

    # Dessuadora: tors ample, mànigues, butxaca cangur i cordons
    hood_t = part("Top_Dessuadora")
    hood_t.loft(scaled_rings(TORSO_RINGS, 0.008), "M_Jacket", torso_bone, n=8)
    hood_t.box((0, 0.15, 0.95), (0.27, 0.035, 0.13), "M_JacketDark", torso_bone, top_scale=(0.8, 1))
    hood_t.loft([(0.84, 0.21, 0.145, 0, 0), (0.9, 0.21, 0.145, 0, 0)], "M_JacketDark", "Hips", n=8)
    for sx, side in ((1, "R"), (-1, "L")):
        hood_t.loft(arm_rings(sx, r_top=0.078, r_elbow=0.068, r_wrist=0.056), "M_Jacket", arm_bone(side), n=7)
        hood_t.beam((sx * 0.04, 0.15, 1.42), (sx * 0.05, 0.158, 1.25), 0.01, 0.01, "M_Shirt", "Chest")
    hood_t.loft([(1.42, 0.16, 0.13, 0, -0.03), (1.5, 0.15, 0.11, 0, -0.05)], "M_JacketDark", "Chest", n=8, cap_bottom=False)

    # --- Cabells ---------------------------------------------------------------
    hc = (0, 0.008, 1.665)

    def hair_cap(name, grow, front_z, side_z, back_z):
        b = part(name)
        b.ellipsoid(hc, (0.142 + grow, 0.152 + grow, 0.17 + grow), "M_Hair", "Head", segs=10, rings=7,
                    keep=lambda c: (c.y > 0.06 and c.z > front_z) or (-0.06 <= c.y <= 0.06 and c.z > side_z) or (c.y < -0.06 and c.z > back_z))
        return b

    curt = hair_cap("Hair_Curt", 0.018, 1.73, 1.66, 1.55)
    curt.box((0.03, 0.12, 1.75), (0.18, 0.07, 0.05), "M_Hair", "Head", top_scale=(0.8, 0.6))  # serrell
    llarg = hair_cap("Hair_Llarg", 0.02, 1.74, 1.62, 1.55)
    llarg.box((0, -0.11, 1.5), (0.27, 0.09, 0.3), "M_Hair", "Head", top_scale=(1.05, 1.2))
    for sx in (1, -1):
        llarg.box((sx * 0.135, -0.03, 1.56), (0.04, 0.12, 0.22), "M_Hair", "Head")
    rec = hair_cap("Hair_Recollit", 0.014, 1.74, 1.64, 1.58)
    rec.ellipsoid((0, -0.17, 1.74), (0.065, 0.06, 0.065), "M_Hair", "Head", segs=6, rings=4)
    hair_cap("Hair_Rapat", 0.006, 1.76, 1.7, 1.6)

    # --- Barrets ---------------------------------------------------------------
    gorra = part("Hat_Gorra")
    gorra.ellipsoid((0, 0.0, 1.69), (0.168, 0.178, 0.17), "M_Jacket", "Head", segs=10, rings=7, keep=lambda c: c.z > 1.72)
    gorra.box((0, 0.21, 1.735), (0.22, 0.16, 0.018), "M_JacketDark", "Head", top_scale=(0.95, 0.95))
    gorra.box((0, 0, 1.865), (0.03, 0.03, 0.02), "M_JacketDark", "Head")

    sol = part("Hat_BarretSol")
    sol.loft([(1.75, 0.32, 0.32, 0, 0), (1.77, 0.31, 0.31, 0, 0)], "M_Strap", "Head", n=12)
    sol.loft([(1.76, 0.17, 0.175, 0, 0), (1.86, 0.16, 0.165, 0, 0), (1.89, 0.13, 0.135, 0, 0)], "M_Strap", "Head", n=10)
    sol.loft([(1.765, 0.175, 0.18, 0, 0), (1.8, 0.172, 0.177, 0, 0)], "M_Hair", "Head", n=10, cap_bottom=False, cap_top=False)

    boina = part("Hat_Boina")
    boina.ellipsoid((0.02, -0.01, 1.79), (0.2, 0.19, 0.06), "M_Beret", "Head", segs=10, rings=5)
    boina.box((0.02, -0.01, 1.855), (0.02, 0.02, 0.03), "M_Beret", "Head")

    capu = part("Hat_Caputxa")
    capu.ellipsoid((0, -0.02, 1.67), (0.19, 0.2, 0.215), "M_Jacket", "Head", segs=10, rings=7,
                   keep=lambda c: not (c.y > 0.04 and 1.52 < c.z < 1.79))
    capu.loft([(1.43, 0.17, 0.15, 0, -0.04), (1.5, 0.15, 0.15, 0, -0.06)], "M_JacketDark", "Neck", n=8, cap_bottom=False)

    # --- Ulleres ---------------------------------------------------------------
    for name, lens in (("Glasses_Vista", "M_LensClear"), ("Glasses_Sol", "M_LensSun")):
        g = part(name)
        for sx in (1, -1):
            g.box((sx * 0.057, 0.172, 1.675), (0.07, 0.008, 0.048), lens, "Head")
            g.box((sx * 0.057, 0.174, 1.703), (0.078, 0.012, 0.01), "M_Frame", "Head")
            g.beam((sx * 0.095, 0.17, 1.69), (sx * 0.15, 0.03, 1.68), 0.008, 0.008, "M_Frame", "Head")
        g.box((0, 0.176, 1.685), (0.04, 0.01, 0.008), "M_Frame", "Head")

    # --- Motxilla fotogràfica ----------------------------------------------------
    bp = part("Backpack")
    bp.box((0, -0.27, 1.1), (0.36, 0.2, 0.48), "M_Backpack", "Chest", top_scale=(0.94, 0.9))
    bp.box((0, -0.275, 1.29), (0.355, 0.215, 0.14), "M_BackpackDark", "Chest", top_scale=(0.9, 0.85))
    bp.box((0, -0.39, 0.98), (0.26, 0.07, 0.2), "M_BackpackDark", "Chest", top_scale=(0.95, 0.8))
    for sx in (1, -1):
        bp.box((sx * 0.2, -0.27, 1.0), (0.05, 0.14, 0.22), "M_BackpackDark", "Chest")
        bp.box((sx * 0.08, -0.383, 1.2), (0.035, 0.012, 0.04), "M_Metal", "Chest")
        bp.beam((sx * 0.08, -0.38, 1.27), (sx * 0.08, -0.4, 1.06), 0.03, 0.01, "M_BackpackDark", "Chest")
        # tirants: per sobre l'espatlla i pel davant
        bp.beam((sx * 0.13, -0.17, 1.38), (sx * 0.13, 0.03, 1.47), 0.06, 0.025, "M_BackpackDark", "Chest")
        bp.beam((sx * 0.13, 0.03, 1.47), (sx * 0.135, 0.155, 1.33), 0.06, 0.025, "M_BackpackDark", "Chest", up=(0, 1, 0))
        bp.beam((sx * 0.135, 0.155, 1.33), (sx * 0.14, 0.15, 1.02), 0.055, 0.02, "M_BackpackDark", torso_bone, up=(0, 1, 0))
    bp.beam((-0.13, 0.165, 1.2), (0.13, 0.165, 1.2), 0.025, 0.015, "M_BackpackDark", "Chest", up=(0, 1, 0))
    bp.box((0, 0.17, 1.2), (0.04, 0.012, 0.035), "M_Metal", "Chest")

    trip = part("Tripod")
    trip.loft([(0.88, 0.025, 0.025, 0.23, -0.3), (1.42, 0.025, 0.025, 0.23, -0.3)], "M_Tripod", "Chest", n=6)
    trip.loft([(1.42, 0.035, 0.035, 0.23, -0.3), (1.47, 0.035, 0.035, 0.23, -0.3)], "M_Frame", "Chest", n=6)

    # --- Corretja de la càmera (enganxada al coll i a l'os Camera) ---------------
    strap = part("Strap")

    def strap_bone(v):
        return "Camera" if v[2] < 1.3 else "Neck"

    for sx in (1, -1):
        strap.beam((sx * 0.075, 0.03, 1.49), (sx * 0.085, 0.24, 1.2), 0.022, 0.008, "M_Strap", strap_bone, up=(0, 1, 0))
    strap.beam((-0.075, 0.03, 1.49), (0.075, 0.03, 1.49), 0.022, 0.008, "M_Strap", "Neck")
    strap.beam((-0.08, -0.02, 1.49), (0.08, -0.02, 1.49), 0.022, 0.008, "M_Strap", "Neck")

    return parts


def make_objects(parts, mats, arm):
    objs = []
    for name, b in parts.items():
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(b.verts, [], b.faces)
        mat_names = sorted(set(b.fmat))
        for mn in mat_names:
            mesh.materials.append(mats[mn])
        for poly, mn in zip(mesh.polygons, b.fmat):
            poly.material_index = mat_names.index(mn)
            poly.use_smooth = False
        mesh.validate()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        for bn in sorted(set(b.vbone)):
            vg = obj.vertex_groups.new(name=bn)
            vg.add([i for i, x in enumerate(b.vbone) if x == bn], 1.0, "REPLACE")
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
