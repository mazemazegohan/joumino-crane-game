// 距離関数(SDF)から継ぎ目のない有機的なメッシュを起こす（Surface Nets）
import * as THREE from 'three';

const smin = (a, b, k) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** 楕円体。rz は z 軸まわりの傾き */
export const E = (x, y, z, rx, ry, rz, k = 0.08, tilt = 0) => {
  const c = Math.cos(-tilt), s = Math.sin(-tilt);
  return { k, lo: [x - Math.max(rx, ry), y - Math.max(rx, ry), z - rz], hi: [x + Math.max(rx, ry), y + Math.max(rx, ry), z + rz],
    d(px, py, pz) {
      let dx = px - x, dy = py - y; const dz = pz - z;
      if (tilt) { const t = dx * c - dy * s; dy = dx * s + dy * c; dx = t; }
      const ax = dx / rx, ay = dy / ry, az = dz / rz;
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      if (k0 < 1e-4) return -Math.min(rx, ry, rz);
      const bx = ax / rx, by = ay / ry, bz = az / rz;
      return k0 * (k0 - 1) / Math.sqrt(bx * bx + by * by + bz * bz);
    } };
};
/** 先細りカプセル */
export const C = (a, b, ra, rb = ra, k = 0.08) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], bb = bx * bx + by * by + bz * bz, r = Math.max(ra, rb);
  return { k, lo: [0, 1, 2].map(i => Math.min(a[i], b[i]) - r), hi: [0, 1, 2].map(i => Math.max(a[i], b[i]) + r),
    d(px, py, pz) {
      const x = px - a[0], y = py - a[1], z = pz - a[2];
      const h = Math.min(1, Math.max(0, (x * bx + y * by + z * bz) / bb));
      const ex = x - bx * h, ey = y - by * h, ez = z - bz * h;
      return Math.sqrt(ex * ex + ey * ey + ez * ez) - (ra + (rb - ra) * h);
    } };
};
/** 直前までの形から滑らかに引き算 */
export const CUT = p => ({ ...p, cut: true });

export function sdfGeometry(prims, color, cell = 0.036) {
  const pad = cell * 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) if (!p.cut) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.lo[i] - pad); hi[i] = Math.max(hi[i], p.hi[i] + pad); }
  const f = (x, y, z) => {
    let d = 1e9;
    for (const p of prims) { const e = p.d(x, y, z); d = p.cut ? -smin(-d, e, p.k) : (d > 1e8 ? e : smin(d, e, p.k)); }
    return d;
  };
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n;
  const g = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k);
  const B = 4, br = B * cell * 0.87;
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    const h = (B - 1) / 2, c = f(lo[0] + (I + h) * cell, lo[1] + (J + h) * cell, lo[2] + (K + h) * cell);
    const far = Math.abs(c) > br * 2.2;
    for (let k = K; k < Math.min(nz, K + B); k++) for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++)
      g[at(i, j, k)] = far ? c : f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  }
  const pos = [], idx = [], vid = new Int32Array(nx * ny * nz).fill(-1);
  const corner = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let q = 0; q < 8; q++) { v[q] = g[at(i + corner[q][0], j + corner[q][1], k + corner[q][2])]; if (v[q] < 0) m++; }
    if (m === 0 || m === 8) continue;
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (const [a, b] of edges) if ((v[a] < 0) !== (v[b] < 0)) {
      const t = v[a] / (v[a] - v[b]), A = corner[a], Bc = corner[b];
      sx += A[0] + (Bc[0] - A[0]) * t; sy += A[1] + (Bc[1] - A[1]) * t; sz += A[2] + (Bc[2] - A[2]) * t; c++;
    }
    vid[at(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / c) * cell, lo[1] + (j + sy / c) * cell, lo[2] + (k + sz / c) * cell);
  }
  const quad = (a, b, c, d, flip) => flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[at(i, j, k)] < 0;
    if (s !== g[at(i + 1, j, k)] < 0) quad(vid[at(i, j-1, k-1)], vid[at(i, j, k-1)], vid[at(i, j, k)], vid[at(i, j-1, k)], !s);
    if (s !== g[at(i, j + 1, k)] < 0) quad(vid[at(i-1, j, k-1)], vid[at(i-1, j, k)], vid[at(i, j, k)], vid[at(i, j, k-1)], !s);
    if (s !== g[at(i, j, k + 1)] < 0) quad(vid[at(i-1, j-1, k)], vid[at(i, j-1, k)], vid[at(i, j, k)], vid[at(i-1, j, k)], !s);
  }
  const N = new Float32Array(pos.length), col = new Float32Array(pos.length), e = cell * 0.5, tc = new THREE.Color();
  for (let q = 0; q < pos.length; q += 3) {
    for (let it = 0; it < 2; it++) {
      const x = pos[q], y = pos[q+1], z = pos[q+2];
      let gx = f(x+e,y,z) - f(x-e,y,z), gy = f(x,y+e,z) - f(x,y-e,z), gz = f(x,y,z+e) - f(x,y,z-e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (it === 0) { const d = Math.max(-cell, Math.min(cell, f(x, y, z))) * 0.9; pos[q] -= gx*d; pos[q+1] -= gy*d; pos[q+2] -= gz*d; }
      else { N[q] = gx; N[q+1] = gy; N[q+2] = gz; }
    }
    tc.set(typeof color === 'function' ? color(pos[q], pos[q+1], pos[q+2]) : color);
    col[q] = tc.r; col[q+1] = tc.g; col[q+2] = tc.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

/** 単色化＋属性を position/normal/color にそろえて 1 メッシュへ結合 */
export function mergeColored(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), K = new Float32Array(nv * 3), I = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    P.set(g.attributes.position.array, vo * 3); N.set(g.attributes.normal.array, vo * 3); K.set(g.attributes.color.array, vo * 3);
    const n = g.index ? g.index.count : c;
    for (let i = 0; i < n; i++) I[io + i] = (g.index ? g.index.array[i] : i) + vo;
    vo += c; io += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(K, 3));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  return out;
}
export function tint(geo, color) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(color);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
