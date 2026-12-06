// The skin over the body: Z-Anatomy's regions of the body and its eyeballs (model/src/skin.glb, from
// model/blender/export_skin.py), which the viewer draws see-through over the muscles. One mesh: every patch
// faces outwards, the patches are welded at their seams, so the light runs on over them, and the groin is a
// plain cap. The lite tier gets a simplified copy.
import { MeshoptSimplifier } from 'meshoptimizer';
import { ShapeUtils, Vector2 } from 'three';

import { readNodes, turn } from './merge.mjs';

/**
 * Triangles of the lite tier's skin, within the lite model's 260,000 (its muscles and bones take about
 * 252,000); the full tier keeps the export's (about 51,000). The see-through skin shows mostly its outline.
 */
export const SKIN_LITE = 7_500;

/**
 * The export's patches as plain arrays in world space, each facing outwards. `rows` is its list
 * (`{ id, name }`); a mesh node is named by its row's id. Z-Anatomy's left patches (`.l`) are mirrored copies
 * of the right ones with their faces still turned inwards, like its left muscles; the skin is open, so the
 * name says which, not the volume. The genitals' patches are marked `groin` (see capGroin), the orbital
 * regions' `orbit`: their inner edge is the eye's opening, which the eyeball fills (see closeHoles).
 */
export async function readSkin(doc, rows) {
    const byId = await readNodes(doc);
    return rows.map((row) => {
        const geo = byId.get(row.id);
        if (!geo) throw new Error(`skin ${row.id} (${row.name}) is not in the export`);
        const groin = /Urogenital region/.test(row.name);
        const orbit = /Orbital region/.test(row.name);
        return { name: row.name, groin, orbit, ...(row.name.endsWith('.l') ? turn(geo) : geo) };
    });
}

/**
 * All patches as one mesh whose seams are welded: points closer than `step` (0.01 mm) become one vertex,
 * and each vertex's normal is the area-weighted mean of its triangles', so light and the see-through edge
 * run on over a seam. Triangles that the weld collapses, and second copies of a triangle (the nails lie on
 * the fingers' own skin; see `once`), are dropped; the groin is capped (capGroin) and the holes between
 * regions closed (closeHoles).
 */
export function weld(patches, step = 1e-5) {
    const all = [];
    const tris = [];
    const groinOf = [];
    const orbitOf = [];
    for (const p of patches) {
        const base = all.length / 3;
        all.push(...p.position);
        for (let v = 0; v < p.position.length / 3; v++) orbitOf.push(p.orbit ? 1 : 0);
        for (let i = 0; i < p.index.length; i += 3) {
            tris.push(base + p.index[i], base + p.index[i + 1], base + p.index[i + 2]);
            groinOf.push(p.groin ? 1 : 0);
        }
    }
    const ids = places(all, step);
    const map = new Map();
    const position = [];
    const orbit = [];
    for (let v = 0; v < ids.length; v++) {
        if (!map.has(ids[v])) {
            map.set(ids[v], position.length / 3);
            position.push(all[ids[v] * 3], all[ids[v] * 3 + 1], all[ids[v] * 3 + 2]);
            orbit.push(0);
        }
        if (orbitOf[v]) orbit[map.get(ids[v])] = 1;
    }
    const index = [];
    const groin = [];
    for (let t = 0; t < groinOf.length; t++) {
        const [a, b, c] = [0, 1, 2].map((k) => map.get(ids[tris[t * 3 + k]]));
        if (a === b || b === c || a === c) continue;
        index.push(a, b, c);
        groin.push(groinOf[t]);
    }
    const pos = Float32Array.from(position);
    const capped = capGroin(pos, Uint32Array.from(index), Uint8Array.from(groin));
    let closed = capped.index;
    for (let more = closeHoles(pos, closed, Uint8Array.from(orbit)); more.length > closed.length;) {
        closed = more;
        more = closeHoles(pos, closed, Uint8Array.from(orbit));
    }
    // Last, as a fill can lie on a triangle that is already there.
    closed = Uint32Array.from(once(pos, closed).flatMap((t) => [closed[t * 3], closed[t * 3 + 1], closed[t * 3 + 2]]));
    return { position: pos, normal: vertexNormals(pos, closed), index: closed };
}

/**
 * The genitals' triangles (`groin`, one flag per triangle) out, and in their place a plain cap that meets
 * the thighs, the belly and the perineum on their own vertices; the see-through skin would otherwise outline
 * the genitals. Z-Anatomy's groin patch is a tube whose two ends join the skin around it in arcs, with gaps
 * the genitals covered between them: the arcs, in turn around their middle, make one outline, which is
 * triangulated as seen from where the genitals faced, so no two of the cap's triangles cross.
 */
export function capGroin(position, index, groin) {
    const kept = new Set();
    const out = [];
    let normal = [0, 0, 0];
    for (let t = 0; t < groin.length; t++) {
        const tri = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
        if (!groin[t]) {
            out.push(...tri);
            for (let k = 0; k < 3; k++) kept.add(`${tri[k]},${tri[(k + 1) % 3]}`);
            continue;
        }
        normal = normal.map((v, k) => v + triangleNormal(position, ...tri)[k]);
    }
    // The cap's rim: a groin triangle's edge whose reverse a kept triangle has, wound as the triangle was.
    const next = new Map();
    for (let t = 0; t < groin.length; t++) {
        if (!groin[t]) continue;
        for (let k = 0; k < 3; k++) {
            const [a, b] = [index[t * 3 + k], index[t * 3 + ((k + 1) % 3)]];
            if (kept.has(`${b},${a}`)) next.set(a, b);
        }
    }
    if (!next.size) return { position, index: Uint32Array.from(out) };
    // The rim's arcs, each walked from a vertex no rim edge ends at (a closed ring from any of its vertices).
    const ends = new Set(next.values());
    const starts = [...next.keys()].filter((v) => !ends.has(v));
    const arcs = [];
    const walked = new Set();
    for (const first of [...starts, ...next.keys()]) {
        if (walked.has(first)) continue;
        const arc = [first];
        walked.add(first);
        for (let v = next.get(first); v !== undefined; v = next.get(v)) {
            arc.push(v);
            if (walked.has(v)) break;
            walked.add(v);
        }
        arcs.push(arc);
    }
    const verts = [...new Set(arcs.flat())];
    const middle = [0, 1, 2].map((k) => verts.reduce((s, v) => s + position[v * 3 + k], 0) / verts.length);
    // The arcs in turn around the middle, seen from where the genitals faced (the rim winds that way).
    const n = normalize(normal);
    const [u, w] = basis(n);
    const angle = (v) => {
        const d = [0, 1, 2].map((k) => position[v * 3 + k] - middle[k]);
        return Math.atan2(d[0] * w[0] + d[1] * w[1] + d[2] * w[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2]);
    };
    arcs.sort((a, b) => angle(a[0]) - angle(b[0]));
    const outline = arcs.flat().filter((v, i, all) => v !== all[(i + 1) % all.length]);
    out.push(...fillOutline(position, outline, n));
    return { position, index: Uint32Array.from(out) };
}

/**
 * The holes Z-Anatomy leaves between its regions (the crown, the front of the shoulders, the armpits, under
 * the toes) closed: the see-through skin shows each as a bite out of its outline. A hole is a ring of open
 * edges, filled flat as seen from outside. A ring whose edges mostly run within `near` (5 mm) of another
 * ring's stays: there two regions' edges merely miss each other by a millimetre or two (the ears' roots, the
 * fingers' sides), and a fill would span the ear or the finger instead. So does an eye's opening (its ring
 * all `orbit` vertices, one flag per vertex): the eyeball fills it. A ring that is not flat can look
 * crossed from outside, and ear clipping then leaves bits of it open: `weld` closes again until none is left.
 */
export function closeHoles(position, index, orbit, near = 0.005) {
    const rings = openRings(index);
    const owner = new Map();
    rings.forEach((ring, i) => ring.forEach((v) => owner.set(v, i)));
    const cell = (v) => [0, 1, 2].map((k) => Math.floor(position[v * 3 + k] / near));
    const grid = new Map();
    for (const v of owner.keys()) {
        const key = cell(v).join();
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(v);
    }
    const besideAnother = (v) => {
        const [x, y, z] = cell(v);
        for (let i = -1; i <= 1; i++) {
            for (let j = -1; j <= 1; j++) {
                for (let k = -1; k <= 1; k++) {
                    for (const q of grid.get(`${x + i},${y + j},${z + k}`) ?? []) {
                        if (owner.get(q) === owner.get(v)) continue;
                        const d = [0, 1, 2].map((c) => position[q * 3 + c] - position[v * 3 + c]);
                        if (Math.hypot(...d) <= near) return true;
                    }
                }
            }
        }
        return false;
    };
    const out = Array.from(index);
    for (const ring of rings) {
        if (ring.every((v) => orbit[v]) || ring.filter(besideAnother).length * 2 > ring.length) continue;
        // The ring runs clockwise as seen from outside (the skin on its left), so its Newell normal points in.
        const n = [0, 0, 0];
        ring.forEach((a, i) => {
            const b = ring[(i + 1) % ring.length];
            const [p, q] = [a * 3, b * 3];
            n[0] -= (position[p + 1] - position[q + 1]) * (position[p + 2] + position[q + 2]);
            n[1] -= (position[p + 2] - position[q + 2]) * (position[p] + position[q]);
            n[2] -= (position[p] - position[q]) * (position[p + 1] + position[q + 1]);
        });
        out.push(...fillOutline(position, ring, normalize(n)));
    }
    return Uint32Array.from(out);
}

/**
 * The mesh's open edges (those whose reverse no triangle has, so the surface ends there) as rings of
 * vertices, each in its triangles' direction, so the skin lies on its left. Where two holes touch at a
 * vertex, each is a ring of its own.
 */
export function openRings(index) {
    const edges = new Set();
    for (let t = 0; t < index.length; t += 3) {
        for (let k = 0; k < 3; k++) edges.add(`${index[t + k]},${index[t + ((k + 1) % 3)]}`);
    }
    const out = new Map();
    for (const edge of edges) {
        const [a, b] = edge.split(',').map(Number);
        if (edges.has(`${b},${a}`)) continue;
        if (!out.has(a)) out.set(a, []);
        out.get(a).push(b);
    }
    // Walk open edges from each start; a walk that comes back to a vertex on its path closes a ring there.
    const rings = [];
    for (const start of out.keys()) {
        while (out.get(start).length) {
            const path = [start];
            const at = new Map([[start, 0]]);
            for (let v = start; out.get(v)?.length;) {
                v = out.get(v).pop();
                if (!at.has(v)) {
                    at.set(v, path.length);
                    path.push(v);
                    continue;
                }
                const ring = [v, ...path.splice(at.get(v) + 1)];
                ring.slice(1).forEach((x) => at.delete(x));
                if (ring.length >= 3) rings.push(ring);
            }
        }
    }
    return rings;
}

/**
 * Triangles over an outline of vertices as seen along `n` (a unit vector), by ear clipping, so no two
 * cross; each is wound anticlockwise as seen from there, so it faces along `n`.
 */
function fillOutline(position, outline, n) {
    const [u, w] = basis(n);
    const middle = [0, 1, 2].map((k) => outline.reduce((s, v) => s + position[v * 3 + k], 0) / outline.length);
    const flat = outline.map((v) => {
        const d = [0, 1, 2].map((k) => position[v * 3 + k] - middle[k]);
        return new Vector2(d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * w[0] + d[1] * w[1] + d[2] * w[2]);
    });
    const out = [];
    for (const [i, j, k] of ShapeUtils.triangulateShape(flat, [])) {
        const [p, q, r] = [flat[i], flat[j], flat[k]];
        const turn = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
        out.push(...(turn >= 0 ? [outline[i], outline[j], outline[k]] : [outline[i], outline[k], outline[j]]));
    }
    return out;
}

/** Two unit vectors square to `n` and to each other, `u` x `w` = `n`. */
function basis(n) {
    const u = normalize(Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]]);
    return [u, [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]];
}

function triangleNormal(position, a, b, c) {
    const e1 = [0, 1, 2].map((k) => position[b * 3 + k] - position[a * 3 + k]);
    const e2 = [0, 1, 2].map((k) => position[c * 3 + k] - position[a * 3 + k]);
    return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
}

function normalize(v) {
    const len = Math.hypot(...v) || 1;
    return v.map((x) => x / len);
}

/** Each vertex's normal: the sum of its triangles' (area-weighted by their length), normalised. */
export function vertexNormals(position, index) {
    const normal = new Float32Array(position.length);
    for (let i = 0; i < index.length; i += 3) {
        const n = triangleNormal(position, index[i], index[i + 1], index[i + 2]);
        for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) normal[index[i + j] * 3 + k] += n[k];
    }
    for (let v = 0; v < normal.length; v += 3) {
        const len = Math.hypot(normal[v], normal[v + 1], normal[v + 2]) || 1;
        for (let k = 0; k < 3; k++) normal[v + k] /= len;
    }
    return normal;
}

/**
 * The lite tier's skin: the welded mesh simplified towards SKIN_LITE triangles, its outline kept. Its open
 * edges stay where they are: the two sides of a seam the weld could not join (the ears' roots) would
 * otherwise move apart on their own and open a gap. The simplifier can fold two triangles onto the same
 * three vertices; one goes, as in `weld`.
 */
export function simplifySkin(skin) {
    const [simple] = MeshoptSimplifier.simplify(skin.index, skin.position, 3, SKIN_LITE * 3, 0.01, ['LockBorder']);
    const index = once(skin.position, simple).flatMap((t) => [simple[t * 3], simple[t * 3 + 1], simple[t * 3 + 2]]);
    return { ...skin, index: Uint32Array.from(index) };
}

/**
 * The triangles to keep, by number, so each surface is drawn once. Of two wound the same way on the same
 * three places (corners within `near`, 0.2 mm: the GLB keeps positions to about 0.11 mm, 14 bits over the
 * body's height, so nearer corners become one there), the second goes. Of two on the same three vertices
 * wound both ways (a nail's underside lies on the finger's skin), the one facing like the skin around it
 * stays: the two would cancel each other in the vertex normals.
 */
export function once(position, index, near = 2e-4) {
    const at = places(position, near);
    const corners = (t) => [0, 1, 2].map((k) => index[t * 3 + k]);
    const drop = new Set();
    const seen = new Set();
    for (let t = 0; t < index.length / 3; t++) {
        const c = corners(t).map((v) => at[v]);
        const key = c[0] === c[1] || c[1] === c[2] || c[0] === c[2] ? triangleKey(...corners(t)) : triangleKey(...c);
        if (seen.has(key)) drop.add(t);
        else seen.add(key);
    }
    const byCorners = new Map();
    for (let t = 0; t < index.length / 3; t++) {
        if (drop.has(t)) continue;
        const key = corners(t)
            .sort((a, b) => a - b)
            .join();
        if (!byCorners.has(key)) byCorners.set(key, []);
        byCorners.get(key).push(t);
    }
    const twins = [...byCorners.values()].filter((list) => list.length > 1);
    if (!twins.length) return [...Array(index.length / 3).keys()].filter((t) => !drop.has(t));
    const paired = new Set(twins.flat());
    const rest = [];
    for (let t = 0; t < index.length / 3; t++) {
        if (!paired.has(t) && !drop.has(t)) rest.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
    }
    const around = vertexNormals(position, rest);
    const facing = (t) => {
        const n = triangleNormal(position, index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
        let sum = 0;
        for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) sum += n[k] * around[index[t * 3 + j] * 3 + k];
        return sum;
    };
    for (const [a, b] of twins) drop.add(facing(a) >= facing(b) ? b : a);
    return [...Array(index.length / 3).keys()].filter((t) => !drop.has(t));
}

/**
 * One id per place: points within `step` of each other, directly or through others between them, share the
 * id of the first of them. Two points this close may sit on either side of a grid cell's edge, so the cells
 * around count too.
 */
function places(position, step) {
    const cells = new Map();
    const up = Uint32Array.from({ length: position.length / 3 }, (_, v) => v);
    const root = (v) => {
        while (up[v] !== v) v = up[v] = up[up[v]];
        return v;
    };
    for (let v = 0; v < up.length; v++) {
        const [x, y, z] = [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]];
        const [cx, cy, cz] = [x, y, z].map((c) => Math.floor(c / step));
        for (let i = -1; i <= 1; i++) {
            for (let j = -1; j <= 1; j++) {
                for (let k = -1; k <= 1; k++) {
                    for (const q of cells.get(`${cx + i},${cy + j},${cz + k}`) ?? []) {
                        const d = Math.hypot(position[q * 3] - x, position[q * 3 + 1] - y, position[q * 3 + 2] - z);
                        if (d > step) continue;
                        const [a, b] = [root(q), root(v)];
                        if (a !== b) up[Math.max(a, b)] = Math.min(a, b);
                    }
                }
            }
        }
        const key = `${cx},${cy},${cz}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(v);
    }
    return up.map((_, v) => root(v));
}

/** The same triangle with the same winding has one key, whichever corner it starts at. */
export function triangleKey(a, b, c) {
    const first = Math.min(a, b, c);
    return first === a ? `${a},${b},${c}` : first === b ? `${b},${c},${a}` : `${c},${a},${b}`;
}

export const skinTriangles = (skin) => skin.index.length / 3;
