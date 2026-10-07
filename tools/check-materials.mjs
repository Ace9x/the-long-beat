// Guard: every material must come from the look's factory (src/render/). Fails if any other module constructs one.
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
const ALLOW = ['src/render/', 'src/world/sky.js' /* sky dome is part of the stylized look, owned by StylizedLook */];
const bad = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js') && !ALLOW.some(a => p.startsWith(a))) readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (/new THREE\.\w*Material\(|patchCityLight\(/.test(l) && !/^\s*\/\//.test(l)) bad.push(`${p}:${i + 1}: ${l.trim().slice(0, 100)}`); }); } };
walk('src');
console.log(bad.length ? 'FAIL\n' + bad.join('\n') : 'OK: all materials come from src/render/');
process.exit(bad.length ? 1 : 0);
