# Anatomic Yoga Nidra: the body model

The 3D body of the Anatomic Yoga Nidra app (Lebene, iOS and Android): the muscles, bones, skin and lungs of Z-Anatomy, simplified and merged for a phone. Shared under the **Creative Commons Attribution-ShareAlike 4.0 International** licence (CC BY-SA 4.0, `LICENSE`), the licence of the model it comes from.

## Files

| File | What it is |
|---|---|
| `src/body-parts.glb` | The export from Z-Anatomy: one mesh per muscle or bone (471 muscles, 271 bones), decimated |
| `src/parts.json` | The list of those parts: name and kind (muscle or bone) |
| `src/skin.glb`, `src/skin.json` | The export of Z-Anatomy's skin: one mesh per skin region and eyeball (250 regions, 6 eyeball parts), and their list |
| `src/lungs.glb`, `src/lungs.json` | The export of Z-Anatomy's lungs: one mesh per lobe (5), and their list |
| `build/body-full.glb` | Four meshes: muscles and bones with a part id per vertex (`_PID`), about 790,000 triangles, the skin, about 51,000, and the lungs, about 6,000; meshopt-compressed |
| `build/body-lite.glb` | The same, simplified to about 250,000 triangles, a skin of about 7,500 and lungs of about 2,500 for slower phones |
| `build/parts.json` | Part id, name, kind and bounding box of every part, and the lungs' bounding box |
| `blender/export_parts.py`, `blender/export_skin.py`, `blender/export_lungs.py` | The Blender 4.5 scripts that made `src/` from Z-Anatomy's `Startup.blend` |
| `scripts/model.mjs`, `scripts/lib/merge.mjs`, `scripts/lib/skin.mjs`, `scripts/lib/lungs.mjs` | The merge that makes `build/` from `src/` |

The `.glb` files use the `EXT_meshopt_compression` and `KHR_mesh_quantization` extensions: three.js reads them with `GLTFLoader` and its `MeshoptDecoder`.

## Attribution

- **Z-Anatomy**, the libre 3D atlas of anatomy, CC BY-SA 4.0 (https://www.z-anatomy.com/, https://github.com/Z-Anatomy/Models-of-human-anatomy). Authors: Gauthier Kervyn (design, 3D, anatomy), Marcin Zielinski (Blender add-on), Lluis Vinent, and Kousaku Okubo (the original BodyParts3D model).
- **BodyParts3D**, The Database Center for Life Science, CC BY-SA 2.1 Japan, as Z-Anatomy credits it (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html).

## What was changed

- Taken from Z-Anatomy's `Startup.blend` (in its `Z-Anatomy.zip`, read 2026-12-04): only the objects of the collections "4: Muscular system" and "1: Skeletal system", without bursae, sheaths, fasciae, retinacula, aponeuroses, ligaments, septa, tendons, ear ossicles and 3D text labels. Z-Anatomy's parts under other licences (the inner ear, CC BY-NC-SA 4.0; the kidney, CC BY-NC 4.0; cranial nerves, CC BY 4.0) are none of these and are not in this model.
- Decimated in Blender 4.5 to about 600,000 muscle and 150,000 bone triangles, small parts keeping at least 300.
- The left parts, which Z-Anatomy stores inside-out, turned outward (faces and normals).
- Merged into two meshes (muscles, bones) with a part id per vertex, a lite version simplified to about 250,000 triangles, compressed with meshopt.
- The lungs: the five lobes of the collection "Lungs" (in "8: Visceral systems"), their subdivision modifiers off, merged into one mesh simplified to about 6,000 triangles, 2,500 for the lite version (added 2026-12-08).
- The skin: the objects of the collection "9: Regions of human body" and the eyeballs (anterior and posterior segments, cornea), without hair, eyelashes and labels, their solidify, subdivision and boolean modifiers off. The left regions, which Z-Anatomy stores facing inwards, turned outward; all regions welded into one mesh with new normals, second copies of a triangle dropped, the genitals replaced by a plain cap and the holes between regions closed (the eye openings stay); a lite version simplified to about 7,500 triangles.

## Rebuild

```bash
# src/ from Z-Anatomy (Blender 4.5 LTS):
blender -b Startup.blend --python blender/export_parts.py -- src/body-parts.glb src/parts.json
blender -b Startup.blend --python blender/export_skin.py -- src/skin.glb src/skin.json
blender -b Startup.blend --python blender/export_lungs.py -- src/lungs.glb src/lungs.json
# build/ from src/ (Node 22 or later):
npm install
npm run build
```

`npm run build` writes a file only when its bytes change: on this repo's `src/` it prints `unchanged` for every file.

## Licence

CC BY-SA 4.0 (`LICENSE`): you may share and adapt this model, also commercially, if you credit Z-Anatomy, BodyParts3D and this adaptation, link the licence, say what you changed, and share your adaptation under the same licence.
