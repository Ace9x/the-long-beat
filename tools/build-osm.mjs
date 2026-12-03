// OpenStreetMap -> compact game map (local metres). Data © OpenStreetMap contributors, ODbL.
// Fetch (Overpass): see tools/fetch-osm.sh. usage: node tools/build-osm.mjs <osm.json> <out.json> <name> <south,west,north,east>
import fs from 'fs';
const [src, out, name = 'map', bboxS] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(src, 'utf8'));
const [S, W, N, E] = bboxS.split(',').map(Number);
const lat0 = (S + N) / 2, lon0 = (W + E) / 2, kx = 111320 * Math.cos(lat0 * Math.PI / 180), kz = 110540;
const P = (n) => [+((n.lon - lon0) * kx).toFixed(2), +(-(n.lat - lat0) * kz).toFixed(2)]; // x east, z south
const nodes = new Map(); for (const e of d.elements) if (e.type === 'node') nodes.set(e.id, e);
const HALF = [(E - W) / 2 * kx, (N - S) / 2 * kz];
const inside = ([x, z], m = 0) => Math.abs(x) <= HALF[0] + m && Math.abs(z) <= HALF[1] + m;
const ROADW = { motorway: 22, trunk: 20, primary: 14, primary_link: 8, secondary: 12, tertiary: 11, unclassified: 9, residential: 9, living_street: 7, service: 5.5 };
const roads = [], buildings = [], parks = [], el = [], shops = [];
// period reskins: the real shop *type* at the real spot, with a generic 70s-90s sign (no real business names)
const SHOPCELL = { convenience: 14, deli: 0, supermarket: 0, greengrocer: 0, alcohol: 2, pawnbroker: 3, money_lender: 4, bank: 4, bar: 5, pub: 5, shoes: 6, shoe_repair: 6,
  restaurant: 10, cafe: 10, fast_food: 7, pizza: 1, music: 8, electronics: 13, electrical: 13, mobile_phone: 13, hardware: 11, trade: 11, doityourself: 11, laundry: 15, dry_cleaning: 15 };
const simplify = (pts, tol = 0.35) => { // drop nearly-collinear points
  if (pts.length < 4) return pts; const o = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const a = o[o.length - 1], b = pts[i], c = pts[i + 1]; const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (Math.hypot(c[0] - a[0], c[1] - a[1]) || 1); if (area > tol) o.push(b); }
  o.push(pts[pts.length - 1]); return o;
};
for (const e of d.elements) {
  if (e.type !== 'way' || !e.tags) continue;
  const t = e.tags, pts = e.nodes.map(id => nodes.get(id)).filter(Boolean).map(P);
  if (pts.length < 2) continue;
  if (t.highway && ROADW[t.highway] && t.area !== 'yes') {
    const lanes = +t.lanes || 0, w = lanes ? Math.max(ROADW[t.highway] * 0.6, lanes * 3.3 + 1.5) : ROADW[t.highway];
    if (!pts.some(p => inside(p, 60))) continue;
    roads.push({ n: t.name || '', c: t.highway, w: +w.toFixed(1), o: t.oneway === 'yes' ? 1 : 0, p: pts, id: e.id, a: e.nodes[0], b: e.nodes[e.nodes.length - 1] });
  } else if (t.building && t.building !== 'roof' && pts.length >= 4) {
    const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
    if (!inside(c)) continue;
    const ring = simplify(pts.slice(0, -1).concat([pts[0]])).slice(0, -1);
    if (ring.length < 3) continue;
    const h = +(t.height || 0) || (+t['building:levels'] || 0) * 3.2 || 8;
    buildings.push({ h: +Math.max(3, h).toFixed(1), k: t.building, p: ring });
  } else if ((t.leisure === 'park' || t.leisure === 'playground' || t.landuse === 'grass') && pts.length >= 4) {
    parks.push({ n: t.name || '', p: pts.slice(0, -1) });
  } else if (['subway', 'rail', 'light_rail'].includes(t.railway) && (t.bridge === 'yes' || t.bridge === 'viaduct' || +t.layer > 0) && t.service !== 'yard' && t.service !== 'siding' && pts.some(p => inside(p))) {
    el.push({ n: t.name || '', p: pts });
  }
}
for (const e of d.elements) {
  if (e.type !== 'node' || !e.tags) continue; const t = e.tags, k = t.shop || t.amenity || t.craft;
  if (!k || !(t.shop || ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'bank'].includes(t.amenity))) continue;
  const p = P(e); if (!inside(p)) continue;
  shops.push({ x: p[0], z: p[1], t: k, cell: SHOPCELL[k] ?? [8, 14, 3, 10, 2, 11, 13, 4][Math.abs(e.id) % 8] });
}
const res = { name, attribution: '© OpenStreetMap contributors (ODbL)', bbox: [S, W, N, E], origin: [lat0, lon0], half: HALF.map(v => +v.toFixed(1)), roads, buildings, parks, el, shops };
fs.writeFileSync(out, JSON.stringify(res));
console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + 'KB', 'roads', roads.length, 'buildings', buildings.length, 'parks', parks.length, 'el', el.length, 'shops', shops.length, 'half', HALF.map(Math.round));
