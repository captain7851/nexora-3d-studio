// helper for tests/depth-real-photos.py: reads raw RGBA (w*h*4 bytes) on stdin, prints NEXORA's side-photo measurement as JSON
import { analyseImage } from '../nx-image.js';
import { depthPlan } from '../nx-depth.js';
const [w, h, H] = process.argv.slice(2).map(Number); const chunks = []; for await (const c of process.stdin) chunks.push(c);
const data = new Uint8ClampedArray(Buffer.concat(chunks)); const an = analyseImage({ w, h, data });
const p = depthPlan({ size: [100, H, 100], side: an });
console.log(JSON.stringify({ ok: p.ok, msg: p.msg || '', target: p.target ?? null, ratio: p.ratio ?? null, confidence: an.confidence, notes: p.notes || an.notes || [] }));
