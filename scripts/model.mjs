#!/usr/bin/env node
// The body model's two tiers from the Z-Anatomy export in src/ (see scripts/lib/merge.mjs,
// scripts/lib/skin.mjs for the skin and scripts/lib/lungs.mjs for the lungs):
// build/body-{full,lite}.glb and build/parts.json (part id, name, kind, box; the lungs' box). Writes a file only
// when its bytes change.
// Usage: npm install, then node scripts/model.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { boxOf, compress, io, mergeParts, readParts, simplifyParts, triangles } from './lib/merge.mjs';
import { LUNGS_TRIS, lungTriangles, mergeLobes, readLobes } from './lib/lungs.mjs';
import { readSkin, simplifySkin, skinTriangles, weld } from './lib/skin.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const at = (p) => join(ROOT, p);

function write(path, bytes) {
    const buf = typeof bytes === 'string' ? Buffer.from(bytes) : Buffer.from(bytes);
    if (existsSync(path) && readFileSync(path).equals(buf)) return 'unchanged';
    writeFileSync(path, buf);
    return 'written';
}

const reader = await io();
const source = JSON.parse(readFileSync(at('src/parts.json'), 'utf8'));
const parts = await readParts(await reader.read(at('src/body-parts.glb')), source.parts);
const skinSource = JSON.parse(readFileSync(at('src/skin.json'), 'utf8'));
const skin = weld(await readSkin(await reader.read(at('src/skin.glb')), skinSource.parts));
const lungsSource = JSON.parse(readFileSync(at('src/lungs.json'), 'utf8'));
const lobes = await readLobes(await reader.read(at('src/lungs.glb')), lungsSource.parts);

const list = {
    source: `${source.source}. Merged into muscles and bones with a part id per vertex by scripts/model.mjs.`,
    parts: parts.map((p) => ({ pid: p.pid, name: p.name, kind: p.kind, box: boxOf(p.position) })),
    lungs: { box: boxOf(mergeLobes(lobes, LUNGS_TRIS.full).position) },
};
console.log('parts.json', write(at('build/parts.json'), JSON.stringify(list, null, 1) + '\n'));

for (const [tier, tierParts, tierSkin] of [
    ['full', parts, skin],
    ['lite', simplifyParts(parts), simplifySkin(skin)],
]) {
    const tierLungs = mergeLobes(lobes, LUNGS_TRIS[tier]);
    const doc = await compress(mergeParts(tierParts, tierSkin, tierLungs));
    const glb = await reader.writeBinary(doc);
    const state = write(at(`build/body-${tier}.glb`), glb);
    console.log(
        `${tier}: ${triangles(tierParts)} triangles, ${skinTriangles(tierSkin)} of skin and ` +
            `${lungTriangles(tierLungs)} of lungs, ` +
            `${(glb.byteLength / 1e6).toFixed(2)} MB GLB (${state})`,
    );
}
