# The skin over the body: Z-Anatomy's "9: Regions of human body" and the eyeballs, in the same space as the
# parts of export_parts.py (matrix_world applied, glTF Y-up), one node per object, without the solidify
# thickness; scripts/lib/skin.mjs makes one mesh of them.
# Run: blender -b Startup.blend --python export_skin.py -- skin.glb skin.json
# The source file is never saved; every change stays in this background session.
import bpy, json, sys
args = sys.argv[sys.argv.index('--') + 1:]
OUT_GLB, OUT_JSON = args[0], args[1]
SKIP = ('hair', 'eyelash')
EYES = ('Anterior segment of eyeball.', 'Posterior segment of eyeball.', 'Cornea.')

def descendants(coll):
    out = {coll.name}
    for ch in coll.children:
        out |= descendants(ch)
    return out

R = descendants(bpy.data.collections['9: Regions of human body'])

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
    names = {c.name for c in o.users_collection}
    eye = o.name.startswith(EYES)
    if not (names & R or eye):
        continue
    if any(s in o.name.lower() for s in SKIP) or o.name[-2:] in ('.g', '.j', '.t'):
        continue
    if any(m.type == 'WIREFRAME' for m in o.modifiers):
        continue
    o.hide_viewport = False
    o.hide_set(False)
    for m in o.modifiers:
        if m.type in ('SOLIDIFY', 'SUBSURF', 'BOOLEAN'):
            m.show_viewport = False
            m.show_render = False
    picked.append(('e' if eye else 's', o))

dg = bpy.context.evaluated_depsgraph_get()
dg.update()
target = bpy.data.collections.new('export')
bpy.context.scene.collection.children.link(target)
rows = []
for kind, o in picked:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
    me.transform(o.matrix_world)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris == 0:
        continue
    for p in me.polygons:
        p.use_smooth = True
    oid = f'{kind}{len(rows):04d}'
    me.name = oid
    ob = bpy.data.objects.new(oid, me)
    target.objects.link(ob)
    rows.append({'id': oid, 'name': o.name, 'kind': kind, 'tris': tris,
                 'parent': o.parent.name if o.parent else ''})

for x in bpy.context.view_layer.objects:
    x.select_set(False)
for x in target.objects:
    x.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', use_selection=True, export_apply=True,
                          export_materials='NONE', export_normals=True, export_texcoords=False, export_yup=True)
json.dump({'source': 'Z-Anatomy (CC BY-SA 4.0): 9: Regions of human body, eyeballs', 'parts': rows},
          open(OUT_JSON, 'w'), indent=1)
print('EXPORTED', len(rows), 'objects', sum(r['tris'] for r in rows), 'triangles')
