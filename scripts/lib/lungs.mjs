// The lungs of the session's opening: Z-Anatomy's five lobes (model/src/lungs.glb, from
// model/blender/export_lungs.py) as one mesh, which the viewer draws only while the opening's sighs run, see-through
// and filling with each breath. Each lobe stays its own closed shell, so the fissures between them still show.
import { MeshoptSimplifier } from 'meshoptimizer';

import { faceOutward, readNodes } from './merge.mjs';

/**
 * Triangles of the lungs in each tier, simplified from the export's 10,342: a smooth shape that the opening
 * shows see-through needs few, and the full and lite models were within 1,500 and 600 of their budgets.
 */
export const LUNGS_TRIS = { full: 6_000, lite: 2_500 };

/** The five lobes as plain arrays in world space, each facing outwards. `rows` is the export's list (`{ id, name }`). */
export async function readLobes(doc, rows) {
    const byId = await readNodes(doc);
    return rows.map((row) => {
        const geo = byId.get(row.id);
        if (!geo) throw new Error(`lobe ${row.id} (${row.name}) is not in the export`);
        return { name: row.name, ...faceOutward(geo) };
    });
}

/** The lobes as one mesh, each simplified towards its share of `tris` triangles. */
export function mergeLobes(lobes, tris) {
    const total = lobes.reduce((s, l) => s + l.index.length / 3, 0);
    const simple = lobes.map((l) => {
        const want = Math.round(((l.index.length / 3) * tris) / total);
        const [index] = MeshoptSimplifier.simplify(l.index, l.position, 3, want * 3, 0.05);
        return { ...l, index };
    });
    const vertices = simple.reduce((s, l) => s + l.position.length / 3, 0);
    const position = new Float32Array(vertices * 3);
    const normal = new Float32Array(vertices * 3);
    const index = new Uint32Array(simple.reduce((s, l) => s + l.index.length, 0));
    let v = 0;
    let k = 0;
    for (const l of simple) {
        position.set(l.position, v * 3);
        normal.set(l.normal, v * 3);
        for (let i = 0; i < l.index.length; i++) index[k + i] = l.index[i] + v;
        v += l.position.length / 3;
        k += l.index.length;
    }
    return { position, normal, index };
}

export const lungTriangles = (lungs) => lungs.index.length / 3;
