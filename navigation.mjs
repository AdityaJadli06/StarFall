import {rayBox, occlusion} from './shared.js';

export const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
export {occlusion};

// Visibility graph shared by all matches on a map. Compute all corner-to-corner
// distances only once, then find a route to any moving destination in two scans.
export class Navigation {
  constructor(map, radius = .349) {
    this.solids = map.boxes.map(b => ({
      minX:b.x-b.w/2-radius, maxX:b.x+b.w/2+radius,
      minZ:b.z-b.d/2-radius, maxZ:b.z+b.d/2+radius
    }));
    this.boundary = map.size - radius;
    this.corners = [];
    for (const b of map.boxes) {
      for (const i of [-1,1]) for (const j of [-1,1]) {
        const c = {
          x:b.x + i * (b.w/2 + radius + .16),
          z:b.z + j * (b.d/2 + radius + .16)
        };
        if (this.clear(c,c)) this.corners.push(c);
      }
    }
    const n = this.corners.length;
    this.lengths = Array.from({length:n},()=>new Float64Array(n));
    // Ground connections are undirected. Check each pair once, then keep
    // each row contiguous for the all-pairs shortest path calculation.
    for(let i=0;i<n;i++) for(let j=0;j<i;j++){
      const a=this.corners[i],b=this.corners[j];
      this.lengths[i][j]=this.lengths[j][i]=this.clear(a,b)?distance(a,b):Infinity;
    }
    for (let k=0; k<n; k++) {
      const via=this.lengths[k];
      for(let i=0;i<n;i++) {
        const from=this.lengths[i],base=from[k];
        if(base===Infinity||i===k)continue;
        for(let j=0;j<n;j++)from[j]=Math.min(from[j],base+via[j]);
      }
    }
  }
  clear(a,b) {
    if (Math.abs(b.x) > this.boundary || Math.abs(b.z) > this.boundary) return false;
    // Ground navigation only. Precomputed bounds avoid allocating 3D boxes per probe.
    const dx = b.x-a.x, dz = b.z-a.z;
    for (const s of this.solids) {
      let lo = 0, hi = 1;
      if (dx===0) {
        if (a.x<s.minX || a.x>s.maxX) continue;
      } else {
        const left = (s.minX-a.x)/dx, right = (s.maxX-a.x)/dx;
        lo = Math.max(lo,Math.min(left,right));
        hi = Math.min(hi,Math.max(left,right));
        if (hi<lo) continue;
      }
      if (dz===0) {
        if (a.z<s.minZ || a.z>s.maxZ) continue;
      } else {
        const front = (s.minZ-a.z)/dz, back = (s.maxZ-a.z)/dz;
        lo = Math.max(lo,Math.min(front,back));
        hi = Math.min(hi,Math.max(front,back));
        if (hi<lo) continue;
      }
      return false;
    }
    return true;
  }
  next(a,b,previous=null) {
    if (this.clear(a,b)) return b;
    // Retain a valid intermediate corner until the next turn. A moving
    // destination invalidates this hint in the caller.
    if (previous && distance(a,previous)>1 && this.clear(a,previous))return previous;
    const starts = [], ends = [];
    this.corners.forEach((c,i) => {
      if (distance(c,a)>.1 && this.clear(a,c)) starts.push([i,distance(c,a)]);
      if (this.clear(b,c)) ends.push([i,distance(c,b)]);
    });
    let best = Infinity, result = b;
    for (const [i,link] of starts) {
      for (const [j,exit] of ends) {
        const len = link + this.lengths[i][j] + exit;
        if (len < best) {
          best = len;
          result = this.corners[i];
        }
      }
    }
    return result;
  }
}
