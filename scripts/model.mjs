#!/usr/bin/env node
// The body model's two tiers from the Z-Anatomy export in src/ (see scripts/lib/merge.mjs):
// build/body-{full,lite}.glb and build/parts.json (part id, name, kind, box). Writes a file only when its bytes change.
// Usage: npm install, then node scripts/model.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { boxOf, compress, io, mergeParts, readParts, simplifyParts, triangles } from './lib/merge.mjs';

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

const list = {
    source: `${source.source}. Merged into muscles and bones with a part id per vertex by scripts/model.mjs.`,
    parts: parts.map((p) => ({ pid: p.pid, name: p.name, kind: p.kind, box: boxOf(p.position) })),
};
console.log('parts.json', write(at('build/parts.json'), JSON.stringify(list, null, 1) + '\n'));

for (const [tier, tierParts] of [
    ['full', parts],
    ['lite', simplifyParts(parts)],
]) {
    const doc = await compress(mergeParts(tierParts));
    const glb = await reader.writeBinary(doc);
    const state = write(at(`build/body-${tier}.glb`), glb);
    console.log(`${tier}: ${triangles(tierParts)} triangles, ${(glb.byteLength / 1e6).toFixed(2)} MB GLB (${state})`);
}
