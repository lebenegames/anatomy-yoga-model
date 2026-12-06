# Spike export: Z-Anatomy muscles + skeleton -> one GLB for a three.js viewer.
# Run: blender -b Startup.blend --python export_body.py -- body.glb body.json
# The source file is never saved; every change stays in this background session.
import bpy, json, sys

args = sys.argv[sys.argv.index('--') + 1:]
OUT_GLB, OUT_JSON = args[0], args[1]
TARGET = {'m': 600_000, 'b': 150_000}  # triangles after decimation
MIN_TRIS = 300  # small parts keep at least this many triangles
SKIP = ('bursa', 'sheath', 'fascia', 'retinacul', 'aponeuros', 'tendinous arch',
        'ligament', 'septum', 'tendon', 'ossicle', 'incus', 'malleus', 'stapes')


def descendants(coll):
    out = {coll.name}
    for ch in coll.children:
        out |= descendants(ch)
    return out


GROUPS = {
    'm': descendants(bpy.data.collections['4: Muscular system']),
    'b': descendants(bpy.data.collections['1: Skeletal system']),
}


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
    if any(m.type == 'WIREFRAME' for m in o.modifiers):
        continue
    names = {c.name for c in o.users_collection}
    kind = next((k for k, g in GROUPS.items() if names & g), None)
    if kind is None or any(s in o.name.lower() for s in SKIP):
        continue
    if o.name.endswith('.g') or 'Fascia' in names:  # '.g' objects are 3D text labels
        continue
    o.hide_viewport = False
    o.hide_set(False)
    for m in o.modifiers:
        if m.type == 'SUBSURF':
            m.levels = 0
    picked.append((kind, o))

dg = bpy.context.evaluated_depsgraph_get()
dg.update()

target = bpy.data.collections.new('export')
bpy.context.scene.collection.children.link(target)
meshes = []
for kind, o in picked:
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=False, depsgraph=dg)
    me.transform(o.matrix_world)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris == 0:
        continue
    meshes.append((kind, o, me, tris))

total = {k: sum(t for kk, _, _, t in meshes if kk == k) for k in TARGET}
ratio = {k: min(1.0, TARGET[k] / max(1, total[k])) for k in TARGET}
print('TOTAL', total, 'RATIO', ratio)

rows = []
counter = {'m': 0, 'b': 0}
for kind, o, me, tris in meshes:
    counter[kind] += 1
    oid = f'{kind}{counter[kind]:04d}'
    me.name = oid
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(oid, me)
    target.objects.link(ob)
    r = max(ratio[kind], min(1.0, MIN_TRIS / tris))
    if r < 0.999:
        mod = ob.modifiers.new('dec', 'DECIMATE')
        mod.ratio = r
    rows.append({'id': oid, 'name': o.name, 'kind': kind,
                 'colls': sorted(c.name for c in o.users_collection),
                 'tris_src': tris, 'ratio': round(r, 4)})

for x in bpy.context.view_layer.objects:
    x.select_set(False)
for x in target.objects:
    x.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB, export_format='GLB', use_selection=True,
    export_apply=True, export_materials='NONE', export_normals=True,
    export_texcoords=False, export_yup=True)

json.dump({'source': 'Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D',
           'parts': rows}, open(OUT_JSON, 'w'), indent=1)
print('EXPORTED', len(rows), 'parts', counter)
