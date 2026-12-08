// Builds the app's body model from the Z-Anatomy export: one mesh per part in, two meshes out (muscles and
// bones), every vertex tagged with its part id (`_PID`), so the phone draws the body in two calls and lights a
// band by changing a small texture, never the geometry; the skin over them is a third (skin.mjs), the opening's
// lungs a fourth (lungs.mjs). Two tiers: full as exported (about 750k triangles)
// and lite (about 250k) for weak GPUs such as the Galaxy A12's.
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dequantize, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

/** Triangles each tier aims at, per kind: the spike's export is the full tier. */
export const LITE_TARGET = { m: 190_000, b: 50_000 };
/** A small part keeps at least this many triangles in the lite tier, so a hand muscle still has a shape. */
export const LITE_MIN = 120;

export async function io() {
    await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
    return new NodeIO()
        .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
        .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

/** Every mesh node of an export as plain arrays in world space, by node name. */
export async function readNodes(doc) {
    await doc.transform(dequantize());
    const byName = new Map();
    for (const node of doc.getRoot().listNodes()) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const prims = mesh.listPrimitives();
        if (prims.length !== 1) throw new Error(`${node.getName()}: ${prims.length} primitives`);
        const prim = prims[0];
        const m = node.getWorldMatrix();
        const pos = prim.getAttribute('POSITION').getArray();
        const nor = prim.getAttribute('NORMAL').getArray();
        const n = pos.length / 3;
        const position = new Float32Array(n * 3);
        const normal = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
            position[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
            position[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
            position[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
            const [a, b, c] = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]];
            const nx = m[0] * a + m[4] * b + m[8] * c;
            const ny = m[1] * a + m[5] * b + m[9] * c;
            const nz = m[2] * a + m[6] * b + m[10] * c;
            const len = Math.hypot(nx, ny, nz) || 1;
            normal[i * 3] = nx / len;
            normal[i * 3 + 1] = ny / len;
            normal[i * 3 + 2] = nz / len;
        }
        byName.set(node.getName(), { position, normal, index: Uint32Array.from(prim.getIndices().getArray()) });
    }
    return byName;
}

/**
 * Every part of the export as plain arrays in world space, in the order of the export's part list, each
 * facing outwards. `rows` is that list (`{ id, name, kind }`); a mesh node is named by its row's id.
 */
export async function readParts(doc, rows) {
    const byId = await readNodes(doc);
    return rows.map((row, pid) => {
        const geo = byId.get(row.id);
        if (!geo) throw new Error(`part ${row.id} (${row.name}) is not in the model`);
        return { pid, name: row.name, kind: row.kind, ...faceOutward(geo) };
    });
}

/**
 * Each part's signed volume (by part id): positive when its faces wind outwards. Measured from the part's
 * first vertex, so far-away parts keep their precision.
 */
export function signedVolume(position, index, pid) {
    const origin = new Map();
    const volume = new Map();
    for (let i = 0; i < index.length; i += 3) {
        const p = pid[index[i]];
        if (!origin.has(p)) origin.set(p, index[i] * 3);
        const o = origin.get(p);
        const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3].map((v) =>
            [0, 1, 2].map((k) => position[v + k] - position[o + k]),
        );
        const v =
            a[0] * (b[1] * c[2] - b[2] * c[1]) -
            a[1] * (b[0] * c[2] - b[2] * c[0]) +
            a[2] * (b[0] * c[1] - b[1] * c[0]);
        volume.set(p, (volume.get(p) ?? 0) + v / 6);
    }
    return volume;
}

/**
 * Z-Anatomy's left parts are mirrored copies of the right ones with their faces and normals still pointing
 * inwards: such a part gets its triangles turned and its normals flipped. The part is changed in place.
 */
export function faceOutward(part) {
    const onePart = new Uint8Array(part.position.length / 3);
    if ((signedVolume(part.position, part.index, onePart).get(0) ?? 0) >= 0) return part;
    return turn(part);
}

/** Turns every triangle of a part and flips its normals, in place. */
export function turn(part) {
    for (let i = 0; i < part.index.length; i += 3) {
        [part.index[i + 1], part.index[i + 2]] = [part.index[i + 2], part.index[i + 1]];
    }
    for (let i = 0; i < part.normal.length; i++) part.normal[i] = -part.normal[i];
    return part;
}

/** The part's box in world space: [minX, minY, minZ, maxX, maxY, maxZ], to 0.1 mm. */
export function boxOf(position) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < position.length; i += 3) {
        for (let a = 0; a < 3; a++) {
            box[a] = Math.min(box[a], position[i + a]);
            box[a + 3] = Math.max(box[a + 3], position[i + a]);
        }
    }
    return box.map((v) => Math.round(v * 1e4) / 1e4);
}

/** The lite tier's parts: each simplified towards its kind's share of LITE_TARGET, never below LITE_MIN. */
export function simplifyParts(parts) {
    const total = { m: 0, b: 0 };
    for (const p of parts) total[p.kind] += p.index.length / 3;
    return parts.map((p) => {
        const tris = p.index.length / 3;
        const want = Math.max(LITE_MIN, Math.round(tris * Math.min(1, LITE_TARGET[p.kind] / total[p.kind])));
        if (want >= tris) return p;
        const [index] = MeshoptSimplifier.simplify(p.index, p.position, 3, want * 3, 0.05);
        return { ...p, index };
    });
}

/**
 * A document with the meshes `muscles` and `bones` (POSITION, NORMAL and `_PID`, unsigned short) and, given
 * them, `skin` and `lungs` (POSITION and NORMAL; see skin.mjs and lungs.mjs).
 */
export function mergeParts(parts, skin, lungs) {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const scene = doc.createScene('body');
    for (const [kind, name] of [
        ['m', 'muscles'],
        ['b', 'bones'],
    ]) {
        const mine = parts.filter((p) => p.kind === kind);
        const vertices = mine.reduce((s, p) => s + p.position.length / 3, 0);
        const indices = mine.reduce((s, p) => s + p.index.length, 0);
        const position = new Float32Array(vertices * 3);
        const normal = new Float32Array(vertices * 3);
        const pid = new Uint16Array(vertices);
        const index = new Uint32Array(indices);
        let v = 0;
        let k = 0;
        for (const p of mine) {
            position.set(p.position, v * 3);
            normal.set(p.normal, v * 3);
            pid.fill(p.pid, v, v + p.position.length / 3);
            for (let i = 0; i < p.index.length; i++) index[k + i] = p.index[i] + v;
            v += p.position.length / 3;
            k += p.index.length;
        }
        const prim = doc
            .createPrimitive()
            .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(position).setBuffer(buffer))
            .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normal).setBuffer(buffer))
            .setAttribute('_PID', doc.createAccessor().setType('SCALAR').setArray(pid).setBuffer(buffer))
            .setIndices(doc.createAccessor().setType('SCALAR').setArray(index).setBuffer(buffer));
        scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    }
    for (const [name, mesh] of [
        ['skin', skin],
        ['lungs', lungs],
    ]) {
        if (!mesh) continue;
        const prim = doc
            .createPrimitive()
            .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(mesh.position).setBuffer(buffer))
            .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(mesh.normal).setBuffer(buffer))
            .setIndices(doc.createAccessor().setType('SCALAR').setArray(mesh.index).setBuffer(buffer));
        scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    }
    return doc;
}

/** Reorders for the GPU's vertex cache and compresses with meshopt (positions quantized, `_PID` exact). */
export async function compress(doc) {
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
    return doc;
}

export function triangles(parts) {
    return parts.reduce((s, p) => s + p.index.length / 3, 0);
}
