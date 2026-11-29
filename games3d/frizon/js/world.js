// Shared world-layout contract between the city builder and the NPC code.
// OWNED BY THE CITY FORK: keep these exports, change their contents freely.
import { CITY, xOff, vOff, hOff, inRiver } from './terrain.js';

// Pedestrian lattice corner c = { i, j, sx, sz }: the sidewalk corner next to street intersection (i, j),
// on the side sx/sz (-1/+1). False for corners that do not exist (outside the city, removed intersections
// inside merged super-blocks, in the canal).
export function cornerOK(c) {
  if (!(c.i >= 0 && c.i <= CITY.nx && c.j >= 0 && c.j <= CITY.nz) || (c.i === 0 && c.sx < 0) || (c.i === CITY.nx && c.sx > 0) || (c.j === 0 && c.sz < 0) || (c.j === CITY.nz && c.sz > 0)) return false;
  if (xOff(c.i, c.j)) return false;
  return !inRiver(CITY.x0 + 7 + c.i * CITY.pitch + c.sx * 9.5, CITY.z0 + 7 + c.j * CITY.pitch + c.sz * 9.5);
}
// May a pedestrian walk straight from corner a to the adjacent corner b? Not along removed street segments
// (that would cut through a park / arena / the canal) and not along the two narrow canal causeways.
export function edgeOK(a, b) {
  if (a.i !== b.i) return !hOff(Math.min(a.i, b.i), a.j);
  if (a.j !== b.j) { const lo = Math.min(a.j, b.j); return !vOff(a.i, lo) && !(lo === 6 && (a.i === 2 || a.i === 8)); }
  return true;
}

// Sidewalk / footpath points outside the grid (villages, boardwalks, port, plazas...): { x, z, links: [indices] }.
// Pedestrians away from the grid spawn on these and stroll along the links.
export const walkPoints = [];
