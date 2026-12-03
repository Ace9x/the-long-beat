// Pure data description of the Manhattan-style grid + spatial queries.
// Axes: +x = east, -z = north. Avenues run N-S (along z), streets run E-W (along x).
import { hash2 } from '../core/util.js';

export const NBX = 12;   // blocks east-west
export const NBZ = 30;   // blocks north-south
export const BW = 84;    // block width (x) incl. sidewalks
export const BD = 34;    // block depth (z) incl. sidewalks
export const AW = 20;    // avenue width
export const SWD = 12;   // street width
export const SIDE = 4;   // sidewalk width
export const PX = BW + AW; // 104
export const PZ = BD + SWD; // 46
export const MARGIN = 26; // land beyond outer roads (promenade) before water
export const CURB_H = 0.16;

// Real-map mode (src/world/osmworld.js): when set, spatial queries come from the OpenStreetMap world instead of the grid.
export let MAP = null;
export function setMap(m) { MAP = m; }

export const aveX = (i) => i * PX;
export const stZ = (j) => j * PZ;
export const CITY_MIN_X = -AW / 2 - MARGIN, CITY_MAX_X = aveX(NBX) + AW / 2 + MARGIN;
export const CITY_MIN_Z = -SWD / 2 - MARGIN, CITY_MAX_Z = stZ(NBZ) + SWD / 2 + MARGIN;

// Avenue names from west (i=0) to east (i=12)
export const AVE_NAMES = ['11th Ave', '10th Ave', '9th Ave', '8th Ave', '7th Ave', '6th Ave', '5th Ave',
  'Madison Ave', 'Park Ave', 'Lexington Ave', '3rd Ave', '2nd Ave', '1st Ave'];
export const streetNum = (j) => 60 - j;
export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
export function streetName(j, x = 0) {
  const ew = x < aveX(6) ? 'W' : 'E';
  return `${ew} ${ordinal(streetNum(j))} St`;
}
export const EL_AVE = 10; // elevated train runs over 3rd Ave

// One-way directions. Perimeter forms a CCW loop so every dead end has a legal turn.
export function aveDir(i) { if (i === NBX) return -1; return i % 2 === 0 ? 1 : -1; } // +1 = southbound (+z)
export function stDir(j) { if (j === 0) return -1; if (j === NBZ) return 1; return streetNum(j) % 2 === 0 ? 1 : -1; } // +1 = eastbound
export const AVE_LANES = [-6, -2, 2, 6];
export const ST_LANES = [-2, 2];

// ---- block classification -------------------------------------------------
const parkSet = new Set();
for (let bx = 4; bx <= 7; bx++) for (let bz = 0; bz <= 1; bz++) parkSet.add(bx + ',' + bz);
parkSet.add('5,18'); // "Bryant"-style pocket park
parkSet.add('2,26');
export const isParkBlock = (bx, bz) => parkSet.has(bx + ',' + bz);

// District identity: display name + baseline crime pressure (0-100) that the sim drifts back to (design doc §9)
export const DISTRICTS = {
  deuce: { label: 'THE DEUCE', base: 74 }, kitchen: { label: "HELL'S KITCHEN", base: 62 }, docks: { label: 'WEST SIDE PIERS', base: 58 },
  garment: { label: 'GARMENT DISTRICT', base: 44 }, midtown: { label: 'MIDTOWN', base: 40 }, prewar: { label: 'MIDTOWN WEST', base: 48 },
  eastside: { label: 'EAST SIDE', base: 34 }, park: { label: 'THE PARK', base: 55 },
  eny: { label: 'CALLOWAY FLATS', base: 66 }, // East New York (real map); in-fiction nickname
};
// District for building style
export function district(bx, bz) {
  if (isParkBlock(bx, bz)) return 'park';
  if (bx >= 3 && bx <= 4 && bz >= 13 && bz <= 17) return 'deuce';       // seedy Times Sq. strip
  if (bx === 0 && bz >= 18) return 'docks';                               // west side warehouses
  if (bx >= 3 && bx <= 5 && bz >= 20) return 'garment';                   // loft buildings
  const cx = 6.5, cz = 14;
  const d = Math.hypot((bx - cx) * 1.4, (bz - cz) * 0.55);
  if (d < 4.2 && bx >= 5) return 'midtown';
  if (bx <= 2) return 'kitchen';                                          // tenements
  if (bx >= 9) return 'eastside';
  return hash2(bx, bz) < 0.5 ? 'kitchen' : 'prewar';
}

export function blockRect(bx, bz) {
  const x0 = aveX(bx) + AW / 2, x1 = aveX(bx + 1) - AW / 2;
  const z0 = stZ(bz) + SWD / 2, z1 = stZ(bz + 1) - SWD / 2;
  return { x0, x1, z0, z1 };
}

// Is (x,z) inside a solid building footprint?
export function isSolid(x, z) {
  if (MAP) return MAP.isSolid(x, z);
  const bx = Math.floor(x / PX), bz = Math.floor(z / PZ);
  if (bx < 0 || bz < 0 || bx >= NBX || bz >= NBZ) return false;
  const lx = x - aveX(bx), lz = z - stZ(bz);
  const inX = lx > AW / 2 + SIDE && lx < PX - AW / 2 - SIDE;
  const inZ = lz > SWD / 2 + SIDE && lz < PZ - SWD / 2 - SIDE;
  if (!(inX && inZ)) return false;
  return !isParkBlock(bx, bz);
}
export function isWater(x, z) {
  if (MAP) return MAP.isWater(x, z);
  return x < CITY_MIN_X || x > CITY_MAX_X || z < CITY_MIN_Z || z > CITY_MAX_Z;
}
// If the point is in a building, return the AABB of that footprint.
export function solidRectAt(x, z) {
  if (MAP) return MAP.solidRectAt(x, z);
  const bx = Math.floor(x / PX), bz = Math.floor(z / PZ);
  return {
    x0: aveX(bx) + AW / 2 + SIDE, x1: aveX(bx + 1) - AW / 2 - SIDE,
    z0: stZ(bz) + SWD / 2 + SIDE, z1: stZ(bz + 1) - SWD / 2 - SIDE,
  };
}
// 'road' | 'sidewalk' | 'building' | 'park' | 'water' | 'promenade'
export function surfaceAt(x, z) {
  if (MAP) return MAP.surfaceAt(x, z);
  if (isWater(x, z)) return 'water';
  const bx = Math.floor(x / PX), bz = Math.floor(z / PZ);
  const lx = x - aveX(bx), lz = z - stZ(bz);
  const onAve = lx < AW / 2 || lx > PX - AW / 2;
  const onSt = lz < SWD / 2 || lz > PZ - SWD / 2;
  if (x < -AW / 2 || x > aveX(NBX) + AW / 2 || z < -SWD / 2 || z > stZ(NBZ) + SWD / 2) return 'promenade';
  if (onAve || onSt) return 'road';
  if (isParkBlock(bx, bz)) return 'park';
  const inX = lx > AW / 2 + SIDE && lx < PX - AW / 2 - SIDE;
  const inZ = lz > SWD / 2 + SIDE && lz < PZ - SWD / 2 - SIDE;
  return inX && inZ ? 'building' : 'sidewalk';
}

// Line of sight test (2D, buildings are all taller than people/cars).
export function hasLOS(ax, az, bx, bz, step = 1.5) {
  const dx = bx - ax, dz = bz - az;
  const L = Math.hypot(dx, dz);
  const n = Math.ceil(L / step);
  for (let k = 1; k < n; k++) {
    const t = k / n;
    if (isSolid(ax + dx * t, az + dz * t)) return false;
  }
  return true;
}

// Push a circle out of building footprints / water. Returns {x,z,hit,nx,nz}
const _res = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
export function resolveCircle(x, z, r) {
  if (MAP) return MAP.resolveCircle(x, z, r);
  _res.hit = false; _res.nx = 0; _res.nz = 0;
  for (let iter = 0; iter < 2; iter++) {
    const bx = Math.floor(x / PX), bz = Math.floor(z / PZ);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const cx = bx + ox, cz = bz + oz;
      if (cx < 0 || cz < 0 || cx >= NBX || cz >= NBZ || isParkBlock(cx, cz)) continue;
      const x0 = aveX(cx) + AW / 2 + SIDE, x1 = aveX(cx + 1) - AW / 2 - SIDE;
      const z0 = stZ(cz) + SWD / 2 + SIDE, z1 = stZ(cz + 1) - SWD / 2 - SIDE;
      const px = Math.max(x0, Math.min(x, x1)), pz = Math.max(z0, Math.min(z, z1));
      let dx = x - px, dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          x = px + (dx / d) * r; z = pz + (dz / d) * r;
          _res.nx = dx / d; _res.nz = dz / d;
        } else { // center inside: push out along min axis
          const l = x - x0, rr = x1 - x, t = z - z0, b = z1 - z;
          const m = Math.min(l, rr, t, b);
          if (m === l) { x = x0 - r; _res.nx = -1; _res.nz = 0; }
          else if (m === rr) { x = x1 + r; _res.nx = 1; _res.nz = 0; }
          else if (m === t) { z = z0 - r; _res.nx = 0; _res.nz = -1; }
          else { z = z1 + r; _res.nx = 0; _res.nz = 1; }
        }
        _res.hit = true;
      }
    }
  }
  // water edges
  if (x < CITY_MIN_X + r) { x = CITY_MIN_X + r; _res.hit = true; _res.nx = 1; }
  if (x > CITY_MAX_X - r) { x = CITY_MAX_X - r; _res.hit = true; _res.nx = -1; }
  if (z < CITY_MIN_Z + r) { z = CITY_MIN_Z + r; _res.hit = true; _res.nz = 1; }
  if (z > CITY_MAX_Z - r) { z = CITY_MAX_Z - r; _res.hit = true; _res.nz = -1; }
  _res.x = x; _res.z = z;
  return _res;
}

// Traffic light state. Green-wave offsets along each avenue's travel direction.
export const LIGHT_CYCLE = 32;
export function lightPhase(i, j, t) {
  const off = (aveDir(i) > 0 ? j : NBZ - j) * 3.6 + i * 1.3;
  return ((t + off) % LIGHT_CYCLE + LIGHT_CYCLE) % LIGHT_CYCLE;
}
// axis: 'ave' (N-S traffic) or 'st' (E-W traffic). returns 'G' | 'Y' | 'R'
export function lightState(i, j, axis, t) {
  const p = lightPhase(i, j, t);
  if (axis === 'ave') return p < 15 ? 'G' : p < 18 ? 'Y' : 'R';
  return p >= 19 && p < 29 ? 'G' : p >= 29 && p < 31 ? 'Y' : 'R';
}
// pedestrians crossing a street (walking along z) go with avenue traffic, and vice versa
export function walkSignal(i, j, crossingAxisMovingAlong, t) {
  const p = lightPhase(i, j, t);
  if (crossingAxisMovingAlong === 'z') return p < 12;
  return p >= 19 && p < 26;
}

export function nearestIntersection(x, z) {
  const i = Math.max(0, Math.min(NBX, Math.round(x / PX)));
  const j = Math.max(0, Math.min(NBZ, Math.round(z / PZ)));
  return { i, j };
}
export function locationName(x, z) {
  if (MAP) return MAP.locationName(x, z);
  const { i, j } = nearestIntersection(x, z);
  return `${AVE_NAMES[i]} & ${streetName(j, x)}`;
}
