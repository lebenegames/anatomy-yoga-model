# The lungs for the session's opening: the five lobes of Z-Anatomy's "Lungs" collection (in "8: Visceral
# systems"), in the same space as the parts of export_parts.py (matrix_world applied, glTF Y-up), one node per
# lobe, their subdivision off (about 10,000 triangles in all); scripts/lib/lungs.mjs makes one mesh of them.
# Run: blender -b Startup.blend --python export_lungs.py -- lungs.glb lungs.json
# The source file is never saved; every change stays in this background session.
import bpy, json, sys
args = sys.argv[sys.argv.index('--') + 1:]
OUT_GLB, OUT_JSON = args[0], args[1]


def descendants(coll):
    out = {coll.name}
    for ch in coll.children:
        out |= descendants(ch)
    return out


LUNGS = descendants(bpy.data.collections['Lungs'])


def unhide(lc):
    lc.exclude = False
    lc.hide_viewport = False
    for ch in lc.children:
        unhide(ch)


unhide(bpy.context.view_layer.layer_collection)
for c in bpy.data.collections:
    c.hide_viewport = False
    c.hide_render = False

picked = []
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.data or len(o.data.polygons) == 0:
        continue
    if not ({c.name for c in o.users_collection} & LUNGS):
        continue
    # Only the lobes: not the labels (.g, .j, .t), segments, bronchi or vessels.
    if ' lobe of ' not in o.name or not o.name.endswith(' lung'):
        continue
    o.hide_viewport = False
    o.hide_set(False)
    for m in o.modifiers:
        if m.type in ('SOLIDIFY', 'SUBSURF', 'BOOLEAN'):
            m.show_viewport = False
            m.show_render = False
    picked.append(o)

dg = bpy.context.evaluated_depsgraph_get()
dg.update()
target = bpy.data.collections.new('export')
bpy.context.scene.collection.children.link(target)
rows = []
for o in sorted(picked, key=lambda x: x.name):
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
    me.transform(o.matrix_world)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris == 0:
        continue
    for p in me.polygons:
        p.use_smooth = True
    oid = f'l{len(rows):04d}'
    me.name = oid
    ob = bpy.data.objects.new(oid, me)
    target.objects.link(ob)
    rows.append({'id': oid, 'name': o.name, 'side': 'l' if ' left ' in o.name else 'r', 'tris': tris})

if len(rows) != 5:
    raise SystemExit(f'expected the five lobes, found {len(rows)}: {[r["name"] for r in rows]}')
for x in bpy.context.view_layer.objects:
    x.select_set(False)
for x in target.objects:
    x.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', use_selection=True, export_apply=True,
                          export_materials='NONE', export_normals=True, export_texcoords=False, export_yup=True)
json.dump({'source': 'Z-Anatomy (CC BY-SA 4.0): the lobes of the lungs (8: Visceral systems, Lungs)', 'parts': rows},
          open(OUT_JSON, 'w'), indent=1)
print('EXPORTED', len(rows), 'objects', sum(r['tris'] for r in rows), 'triangles')
