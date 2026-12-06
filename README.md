# Anatomic Yoga Nidra: the body model

The 3D body of the Anatomic Yoga Nidra app (Lebene, iOS and Android): the muscles and bones of Z-Anatomy, simplified and merged for a phone. Shared under the **Creative Commons Attribution-ShareAlike 4.0 International** licence (CC BY-SA 4.0, `LICENSE`), the licence of the model it comes from.

## Files

| File | What it is |
|---|---|
| `src/body-parts.glb` | The export from Z-Anatomy: one mesh per muscle or bone (471 muscles, 271 bones), decimated |
| `src/parts.json` | The list of those parts: name and kind (muscle or bone) |
| `build/body-full.glb` | Two meshes (muscles, bones) with a part id per vertex (`_PID`), about 790,000 triangles, meshopt-compressed |
| `build/body-lite.glb` | The same, simplified to about 250,000 triangles for slower phones |
| `build/parts.json` | Part id, name, kind and bounding box of every part |
| `blender/export_parts.py` | The Blender 4.5 script that made `src/` from Z-Anatomy's `Startup.blend` |
| `scripts/model.mjs`, `scripts/lib/merge.mjs` | The merge that makes `build/` from `src/` |

The `.glb` files use the `EXT_meshopt_compression` and `KHR_mesh_quantization` extensions: three.js reads them with `GLTFLoader` and its `MeshoptDecoder`.

## Attribution

- **Z-Anatomy**, the libre 3D atlas of anatomy, CC BY-SA 4.0 (https://www.z-anatomy.com/, https://github.com/Z-Anatomy/Models-of-human-anatomy). Authors: Gauthier Kervyn (design, 3D, anatomy), Marcin Zielinski (Blender add-on), Lluis Vinent, and Kousaku Okubo (the original BodyParts3D model).
- **BodyParts3D**, The Database Center for Life Science, CC BY-SA 2.1 Japan, as Z-Anatomy credits it (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html).

## What was changed

- Taken from Z-Anatomy's `Startup.blend` (in its `Z-Anatomy.zip`, read 2026-12-04): only the objects of the collections "4: Muscular system" and "1: Skeletal system", without bursae, sheaths, fasciae, retinacula, aponeuroses, ligaments, septa, tendons, ear ossicles and 3D text labels. Z-Anatomy's parts under other licences (the inner ear, CC BY-NC-SA 4.0; the kidney, CC BY-NC 4.0; cranial nerves, CC BY 4.0) are none of these and are not in this model.
- Decimated in Blender 4.5 to about 600,000 muscle and 150,000 bone triangles, small parts keeping at least 300.
- The left parts, which Z-Anatomy stores inside-out, turned outward (faces and normals).
- Merged into two meshes (muscles, bones) with a part id per vertex, a lite version simplified to about 250,000 triangles, compressed with meshopt.

## Rebuild

```bash
# src/ from Z-Anatomy (Blender 4.5 LTS):
blender -b Startup.blend --python blender/export_parts.py -- src/body-parts.glb src/parts.json
# build/ from src/ (Node 22 or later):
npm install
npm run build
```

`npm run build` writes a file only when its bytes change: on this repo's `src/` it prints `unchanged` for every file.

## Licence

CC BY-SA 4.0 (`LICENSE`): you may share and adapt this model, also commercially, if you credit Z-Anatomy, BodyParts3D and this adaptation, link the licence, say what you changed, and share your adaptation under the same licence.
