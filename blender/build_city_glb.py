import bpy
from mathutils import Vector
from pathlib import Path

# --- CONFIGURACIÓ ---
OUT_DIR = Path(bpy.path.abspath("//export"))
OUT_DIR.mkdir(parents=True, exist_ok=True)
GLB_CITY_PATH = OUT_DIR / "calella_base.glb"
STL_CITY_PATH = OUT_DIR / "calella_maqueta.stl"

ROAD_EXTRUDE_Z = 0.15       # Gruix vertical (m) per als carrers convertits de corba a malla
BUILDING_SINK_Z = -1.5      # Enfonsament negatiu (m) per evitar edificis flotants en pendents (Far / Les Torretes)
EXPORT_STL = False          # Canvia a True per exportar també una maqueta .stl per a impressió 3D (Bambu Studio / Cura)


def set_viewport_clipping(end_dist: float = 5000.0) -> None:
    """Augmenta el límit de visió del Viewport a 5000 m per treballar amb ciutats senceres sense retalls."""
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            for space in area.spaces:
                if space.type == 'VIEW_3D':
                    space.clip_end = end_dist


def get_or_create_mat(name: str, base_color: tuple, roughness: float = 0.85, metallic: float = 0.0):
    mat = bpy.data.materials.get(name)
    if not mat:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def convert_curves_to_meshes_and_extrude() -> None:
    """Converteix les corbes (carrers/vies de Blosm/OSM) a malla i els dona un petit gruix vertical."""
    curve_objs = [o for o in bpy.context.scene.objects if o.type == 'CURVE']
    if not curve_objs:
        return

    print(f"Convertint {len(curve_objs)} objectes CURVE (carrers/vies) a MESH...")
    for obj in curve_objs:
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.convert(target='MESH')

        # Extruir lleugerament en Z perquè les vies tinguin volum visible i imprimible
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.extrude_region_move(TRANSFORM_OT_translate={"value": (0.0, 0.0, ROAD_EXTRUDE_Z)})
        bpy.ops.object.mode_set(mode='OBJECT')


def main() -> None:
    set_viewport_clipping(5000.0)
    convert_curves_to_meshes_and_extrude()

    mat_building = get_or_create_mat("Calella_Edificis_Nit", (0.14, 0.15, 0.19), roughness=0.80)
    mat_road = get_or_create_mat("Calella_Carrers", (0.05, 0.05, 0.06), roughness=0.60)
    mat_park = get_or_create_mat("Calella_Parcs", (0.04, 0.09, 0.05), roughness=0.95)
    mat_water = get_or_create_mat("Calella_Mar", (0.02, 0.06, 0.12), roughness=0.15, metallic=0.20)

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not mesh_objs:
        raise RuntimeError("No hi ha cap objecte MESH a l'escena per exportar.")

    # 1. Centrar la ciutat a l'origen (0, 0, 0) per evitar tremolors de precisió en WebGL / Three.js
    bbox_centers = [o.matrix_world @ Vector(o.bound_box[0]) for o in mesh_objs]
    avg_x = sum(v.x for v in bbox_centers) / len(bbox_centers)
    avg_y = sum(v.y for v in bbox_centers) / len(bbox_centers)

    for obj in mesh_objs:
        obj.location.x -= avg_x
        obj.location.y -= avg_y

        n = obj.name.lower()
        if any(k in n for k in ["building", "edific", "catastro"]):
            # Enfonsar lleugerament la base per evitar edificis flotants en pendents (Far / Les Torretes)
            obj.location.z += BUILDING_SINK_Z
            obj.data.materials.clear()
            obj.data.materials.append(mat_building)
        elif any(k in n for k in ["highway", "road", "street", "carrer", "way", "path"]):
            obj.data.materials.clear()
            obj.data.materials.append(mat_road)
        elif any(k in n for k in ["park", "leisure", "forest", "grass", "parc", "vegetation"]):
            obj.data.materials.clear()
            obj.data.materials.append(mat_park)
        elif any(k in n for k in ["water", "coast", "sea", "mar"]):
            obj.data.materials.clear()
            obj.data.materials.append(mat_water)

    # 2. Aplicar transformacions
    bpy.ops.object.select_all(action='DESELECT')
    for obj in mesh_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # 3. Exportar a .glb comprimit amb Draco per a Three.js
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_CITY_PATH),
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"Ciutat base exportada correctament a: {GLB_CITY_PATH}")

    # 4. Branca opcional: Exportar a .stl per a impressió 3D (Bambu Studio / Cura)
    if EXPORT_STL:
        bpy.ops.wm.stl_export(
            filepath=str(STL_CITY_PATH),
            export_selected_objects=True,
        )
        print(f"Maqueta STL exportada correctament a: {STL_CITY_PATH}")


if __name__ == "__main__":
    main()
