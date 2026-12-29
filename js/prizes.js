import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { sdfGeometry, mergeColored, tint, E, C, CUT } from './sdf.js';
import { figBox, snack, basket, eyeTex, tagTex, memo } from './textures.js';

const std = o => new THREE.MeshStandardMaterial(o);
const phy = o => new THREE.MeshPhysicalMaterial(o);
export const mats = {
  eye: phy({ color: 0x0d0a0a, roughness: 0.08, clearcoat: 1 }),
  thread: std({ color: 0x3a2622, roughness: 0.75 }),
  vinyl: phy({ vertexColors: true, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35 }),
  clear: phy({ color: 0xffffff, transparent: true, opacity: 0.16, roughness: 0.04, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }),
};
// 透明樹脂: 縁ほど白く濃く見えるフレネル
mats.clear.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float fr = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.2);
  diffuseColor.a = clamp(.07 + fr*.7 , 0., .85); outgoingLight += fr*.25;
  #include <opaque_fragment>`); };
const mesh = (g, m, x = 0, y = 0, z = 0, cast = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; };

// ---------- 毛足（シェル法のボア生地） ----------
export const furMeshes = new Set();
export const furQuality = { shells: 10 };
const furUniforms = { uDensity: { value: 40 } };
function furMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = s => {
    s.uniforms.uDensity = furUniforms.uDensity;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float shell; attribute float pile; varying float vPile; varying float vShell; varying vec3 vBase; varying float vRim;`)
      .replace('#include <begin_vertex>', `vShell = shell; vPile = pile; vBase = position;
      vec3 comb = normalize(vec3(sin(position.y*7.+position.z*5.), -1.1, sin(position.x*8.)))*shell*shell*.026*pile;
      vec3 transformed = position + normal*shell*.062*pile + comb;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      vRim = 1. - abs(dot(normalize(normalMatrix*normal), normalize(-mvPosition.xyz)));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uDensity; varying float vPile; varying float vShell; varying vec3 vBase; varying float vRim;
      float h31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 q = vBase*uDensity + sin(vBase.yzx*19.)*.45; vec3 id = floor(q); float r = h31(id);
      vec3 c = fract(q)-.5; float len = .35+.65*r;
      if (vPile < .12 || vShell > len || length(c) > .82*(1.-vShell/len*.72)) discard;
      float clump = .5+.5*sin(vBase.x*17.+sin(vBase.y*13.)*2.)*sin(vBase.y*15.+vBase.z*16.);
      diffuseColor.rgb *= mix(.76, 1.06, vShell)*(.96+.07*r)*(.95+.08*clump);
      diffuseColor.rgb += diffuseColor.rgb*pow(clamp(vRim, 0., 1.), 3.)*.3;
      totalEmissiveRadiance += diffuseColor.rgb*vec3(.25, .235, .225);`);
  };
  return m;
}
const furMat = memo(furMaterial);
const furCore = memo(() => std({ vertexColors: true, roughness: 1 }));
const furGeo = new WeakMap();
/** 目・肉球・首輪の周りだけ毛を刈る。shave: [x,y,z,半径] または (x,y,z)=>距離 */
function furry(g, shave = []) {
  if (!g.attributes.pile) { const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { let d = 1; const x = p.getX(i), y = p.getY(i), z = p.getZ(i); for (const s of shave) d = Math.min(d, typeof s === 'function' ? s(x, y, z) : Math.hypot(x - s[0], y - s[1], z - s[2]) - s[3]); a[i] = THREE.MathUtils.clamp(d / 0.05, 0, 1); } g.setAttribute('pile', new THREE.BufferAttribute(a, 1)); }
  const group = new THREE.Group(), core = mesh(g, furCore());
  let ig = furGeo.get(g);
  if (!ig) {
    ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; for (const k in g.attributes) ig.setAttribute(k, g.attributes[k]);
    const N = furQuality.shells; ig.setAttribute('shell', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: N }, (_, i) => (i + 1) / N)), 1));
    ig.instanceCount = N; furGeo.set(g, ig);
  }
  const f = new THREE.Mesh(ig, furMat()); f.receiveShadow = true; f.frustumCulled = false; furMeshes.add(ig);
  group.add(core, f); return group;
}
const tube = (pts, r, m) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 20, r, 6), m, 0, 0, 0, false);
const ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = mesh(new THREE.SphereGeometry(r, 24, 16), m, x, y, z); o.scale.set(sx, sy, sz); return o; };

function ribbon(color, y, z, s = 1) {
  const g = new THREE.Group(), m = phy({ color, roughness: 0.8, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xffffff) });
  const geo = ribbon.geo ??= mergeColored([
    sdfGeometry([E(0.17, 0.02, 0, 0.14, 0.1, 0.05, 0.03, 0.3), E(-0.17, 0.02, 0, 0.14, 0.1, 0.05, 0.03, -0.3), CUT(E(0.19, 0.03, 0.06, 0.07, 0.05, 0.035, 0.03, 0.3)), CUT(E(-0.19, 0.03, 0.06, 0.07, 0.05, 0.035, 0.03, -0.3)), E(0, 0.01, 0.02, 0.055, 0.065, 0.055, 0.02), C([0.03, -0.02, 0], [0.11, -0.2, 0.03], 0.025, 0.042, 0.02), C([-0.03, -0.02, 0], [-0.1, -0.21, 0.03], 0.025, 0.042, 0.02)], 0xffffff, 0.018)]);
  const b = mesh(geo, m); b.scale.setScalar(s); g.add(b); g.position.set(0, y, z); return g;
}
function tag(x, y, z, ry) { const t = mesh(new THREE.PlaneGeometry(0.17, 0.21), tag.m ??= std({ map: tagTex(), side: THREE.DoubleSide, roughness: 0.5 }), x, y, z); t.rotation.set(0.25, ry, 0.2); return t; }

// ---------- ぬいぐるみ ----------
const FC = 0.045; // 毛足で隠れる本体は粗めのメッシュで十分
// 白い部分の周囲は下地の毛色も白にして、境目で色が混ざらないようにする
const near = (ps, base, pale, m = 0.045) => (x, y, z) => ps.some(p => p.d(x, y, z) < m) ? pale : (typeof base === 'function' ? base(x, y, z) : base);
const bearGeo = memo(() => ({
  body: sdfGeometry([
    E(0, 0.6, 0, 0.49, 0.56, 0.43), E(0, 1.33, 0.04, 0.5, 0.43, 0.43, 0.07), E(-0.37, 1.69, 0, 0.17, 0.17, 0.1, 0.05), E(0.37, 1.69, 0, 0.17, 0.17, 0.1, 0.05),
    CUT(E(-0.37, 1.69, 0.12, 0.09, 0.09, 0.06, 0.05)), CUT(E(0.37, 1.69, 0.12, 0.09, 0.09, 0.06, 0.05)),
    C([-0.4, 0.92, 0.04], [-0.6, 0.47, 0.24], 0.13, 0.165, 0.07), C([0.4, 0.92, 0.04], [0.6, 0.47, 0.24], 0.13, 0.165, 0.07),
    C([-0.27, 0.24, 0.12], [-0.42, 0.2, 0.56], 0.2, 0.18, 0.08), C([0.27, 0.24, 0.12], [0.42, 0.2, 0.56], 0.2, 0.18, 0.08), E(-0.44, 0.25, 0.66, 0.19, 0.24, 0.13, 0.07), E(0.44, 0.25, 0.66, 0.19, 0.24, 0.13, 0.07), E(0, 0.35, -0.45, 0.13, 0.13, 0.12, 0.05)], near([E(0, 1.2, 0.4, 0.215, 0.16, 0.14), E(0, 0.62, 0.21, 0.33, 0.4, 0.255)], 0xffffff, 0x000000), FC),
  pale: mergeColored([sdfGeometry([E(0, 1.2, 0.4, 0.215, 0.16, 0.14)], 0xffffff, 0.026), sdfGeometry([E(0, 0.62, 0.21, 0.33, 0.4, 0.255)], 0xffffff, 0.03)]),
  pads: mergeColored([-1, 1].map(s => sdfGeometry([E(s * 0.445, 0.23, 0.765, 0.1, 0.095, 0.05), E(s * 0.445 - 0.085, 0.37, 0.75, 0.04, 0.04, 0.045, 0), E(s * 0.445, 0.4, 0.745, 0.04, 0.04, 0.045, 0), E(s * 0.445 + 0.085, 0.37, 0.75, 0.04, 0.04, 0.045, 0)], 0xffffff, 0.018))),
}));
function recolor(g, c, pale) { const n = g.clone(), src = g.attributes.color.array.slice(); tint(n, c); if (pale) { const a = n.attributes.color.array, p = new THREE.Color(pale); for (let i = 0; i < a.length; i += 3) if (src[i] < 0.5) p.toArray(a, i); } return n; }
function makeBear(c, rib) {
  const key = 'k' + c, b = bearGeo(); makeBear.cache ??= {};
  const G = makeBear.cache[key] ??= { body: recolor(b.body, c, 0xf8ecdc), pale: recolor(b.pale, 0xf8ecdc) };
  const g = new THREE.Group(); g.add(furry(G.body, [...[-1, 1].flatMap(s => [[s * 0.19, 1.37, 0.44, 0.05], [s * 0.445, 0.23, 0.79, 0.105], [s * 0.445 - 0.085, 0.37, 0.78, 0.04], [s * 0.445, 0.4, 0.78, 0.04], [s * 0.445 + 0.085, 0.37, 0.78, 0.04]])]), furry(G.pale, [[0, 1.265, 0.53, 0.07], [0, 1.18, 0.54, 0.055]]), mesh(b.pads, std({ color: 0xe9b8a6, roughness: 0.9 })));
  for (const s of [-1, 1]) g.add(ball(0.066, mats.eye, s * 0.19, 1.37, 0.436, 1, 1.1, 0.7));
  g.add(ball(0.075, mats.thread, 0, 1.275, 0.535, 1.15, 0.75, 0.6), tube([[0, 1.24, 0.56], [0, 1.19, 0.575], [-0.07, 1.145, 0.56]], 0.011, mats.thread), tube([[0, 1.19, 0.575], [0.07, 1.145, 0.56]], 0.011, mats.thread));
  g.add(ribbon(rib, 0.95, 0.47), tag(-0.62, 0.3, -0.12, -1.1)); return g;
}
const catGeo = memo(() => {
  const base = new THREE.Color(0x8fbfe0), dark = new THREE.Color(0x4f86b5), t = new THREE.Color();
  const stripe = (x, y, z) => { t.copy(base);
    if (y > 1.36 && z > -0.1 && y < 1.75) { const a = Math.abs(x); if (a < 0.035 || (a > 0.1 && a < 0.165)) t.copy(dark); }
    if (y < 1.0 && y > 0.3 && Math.abs(z) < 0.3 && Math.abs(x) > 0.36 && Math.sin(y * 24) > 0.45) t.copy(dark);
    if (z < -0.42 && Math.sin((x + y) * 17) > 0.3) t.copy(dark); return t; };
  return { body: sdfGeometry([
      E(0, 0.56, 0, 0.45, 0.55, 0.42), E(0, 1.25, 0.05, 0.53, 0.41, 0.42, 0.06), C([-0.3, 1.48, 0.02], [-0.42, 1.82, 0], 0.17, 0.03, 0.05), C([0.3, 1.48, 0.02], [0.42, 1.82, 0], 0.17, 0.03, 0.05),
      C([-0.22, 0.7, 0.3], [-0.2, 0.16, 0.5], 0.13, 0.14, 0.07), C([0.22, 0.7, 0.3], [0.2, 0.16, 0.5], 0.13, 0.14, 0.07), E(-0.4, 0.2, 0.2, 0.2, 0.2, 0.32), E(0.4, 0.2, 0.2, 0.2, 0.2, 0.32),
      C([0.1, 0.18, -0.38], [0.55, 0.2, -0.48], 0.1, 0.1, 0.05), C([0.55, 0.2, -0.48], [0.76, 0.5, -0.36], 0.1, 0.1, 0.1), C([0.76, 0.5, -0.36], [0.7, 0.78, -0.3], 0.1, 0.09, 0.1)], near([E(-0.085, 1.12, 0.42, 0.125, 0.1, 0.1), E(0.085, 1.12, 0.42, 0.125, 0.1, 0.1), E(0, 0.62, 0.23, 0.24, 0.34, 0.225), E(-0.2, 0.13, 0.55, 0.13, 0.1, 0.125), E(0.2, 0.13, 0.55, 0.13, 0.1, 0.125)], stripe, 0xfffaf0), 0.04),
    pale: mergeColored([sdfGeometry([E(-0.085, 1.12, 0.42, 0.125, 0.1, 0.1, 0.03), E(0.085, 1.12, 0.42, 0.125, 0.1, 0.1, 0.03), E(0, 1.05, 0.38, 0.1, 0.07, 0.1, 0.04)], 0xfffaf0, 0.024), sdfGeometry([E(0, 0.62, 0.23, 0.24, 0.34, 0.225)], 0xfffaf0, 0.03), sdfGeometry([E(-0.2, 0.13, 0.55, 0.13, 0.1, 0.125)], 0xfffaf0, 0.026), sdfGeometry([E(0.2, 0.13, 0.55, 0.13, 0.1, 0.125)], 0xfffaf0, 0.026)]),
    ear: mergeColored([-1, 1].map(s => sdfGeometry([C([s * 0.31, 1.52, 0.125], [s * 0.4, 1.73, 0.055], 0.085, 0.02)], 0xf0b3b3, 0.02))) };
});
function makeCat() {
  const b = catGeo(), g = new THREE.Group(); g.add(furry(b.body, [...[-1, 1].flatMap(s => [[s * 0.225, 1.26, 0.44, 0.06], (x, y, z) => z > 0.02 ? Math.hypot(x - s * 0.355, (y - 1.63) * 0.55, z - 0.11) - 0.085 : 1]), (x, y) => y > 0.6 && y < 1.2 ? Math.abs(y - 0.9) - 0.05 : 1]), furry(b.pale, [[0, 1.18, 0.5, 0.045], [0, 1.1, 0.52, 0.05]]), mesh(b.ear, std({ vertexColors: true, roughness: 0.95 })));
  for (const s of [-1, 1]) { g.add(ball(0.078, mats.eye, s * 0.225, 1.26, 0.432, 0.9, 1.25, 0.6));
    for (const k of [-1, 0, 1]) g.add(tube([[s * 0.15, 1.12 + k * 0.025, 0.5], [s * 0.36, 1.13 + k * 0.05, 0.49], [s * 0.55, 1.11 + k * 0.09, 0.42]], 0.006, mats.thread)); }
  g.add(ball(0.045, std({ color: 0xe58a8a, roughness: 0.6 }), 0, 1.185, 0.512, 1.2, 0.75, 0.6), tube([[-0.08, 1.11, 0.53], [-0.04, 1.095, 0.535], [0, 1.13, 0.53], [0.04, 1.095, 0.535], [0.08, 1.11, 0.53]], 0.01, mats.thread));
  const col = mesh(new THREE.TorusGeometry(0.33, 0.035, 10, 40), std({ color: 0xd9382c, roughness: 0.5 }), 0, 0.9, 0.05); col.rotation.x = Math.PI / 2 - 0.12;
  g.add(col, ball(0.075, std({ color: 0xe8b23c, metalness: 0.9, roughness: 0.25 }), 0, 0.84, 0.42), tag(0.5, 0.25, -0.15, 1.2)); return g;
}
const penGeo = memo(() => {
  const n = 0x33486b, w = 0xfaf6ee;
  return { body: sdfGeometry([E(0, 0.72, 0, 0.55, 0.72, 0.5), E(0, 1.2, 0.02, 0.44, 0.4, 0.41, 0.2), C([-0.5, 0.92, 0], [-0.72, 0.42, 0.12], 0.1, 0.075, 0.08), C([0.5, 0.92, 0], [0.72, 0.42, 0.12], 0.1, 0.075, 0.08), E(0, 0.18, -0.46, 0.14, 0.08, 0.16), C([0, 1.55, 0.02], [0.05, 1.7, -0.06], 0.05, 0.02, 0.06)], near([E(0, 0.62, 0.16, 0.42, 0.56, 0.385), E(-0.15, 1.24, 0.21, 0.205, 0.22, 0.225), E(0.15, 1.24, 0.21, 0.205, 0.22, 0.225)], n, w), FC),
    pale: mergeColored([sdfGeometry([E(0, 0.62, 0.16, 0.42, 0.56, 0.385)], w, 0.032), sdfGeometry([E(-0.15, 1.24, 0.21, 0.205, 0.22, 0.225, 0.05), E(0.15, 1.24, 0.21, 0.205, 0.22, 0.225, 0.05)], w, 0.028)]),
    felt: mergeColored([sdfGeometry([E(-0.24, 0.07, 0.42, 0.19, 0.075, 0.23), E(-0.34, 0.06, 0.58, 0.07, 0.06, 0.1), E(-0.23, 0.06, 0.62, 0.07, 0.06, 0.1), E(-0.12, 0.06, 0.58, 0.07, 0.06, 0.1)], 0xf0a02e, 0.022), sdfGeometry([E(0.24, 0.07, 0.42, 0.19, 0.075, 0.23), E(0.34, 0.06, 0.58, 0.07, 0.06, 0.1), E(0.23, 0.06, 0.62, 0.07, 0.06, 0.1), E(0.12, 0.06, 0.58, 0.07, 0.06, 0.1)], 0xf0a02e, 0.022), sdfGeometry([E(0, 1.17, 0.46, 0.115, 0.06, 0.13, 0.02)], 0xf0a02e, 0.018)]) };
});
function makePenguin() {
  const b = penGeo(), g = new THREE.Group(); const neck = (x, y) => Math.abs(y - 0.94) - 0.075; g.add(furry(b.body, [neck, [0, 1.17, 0.42, 0.1]]), furry(b.pale, [neck, [0, 1.17, 0.42, 0.1], [-0.17, 1.28, 0.44, 0.05], [0.17, 1.28, 0.44, 0.05], [0.28, 1.16, 0.4, 0.045], [-0.28, 1.16, 0.4, 0.045]]), mesh(b.felt, std({ vertexColors: true, roughness: 0.95 })));
  for (const s of [-1, 1]) g.add(ball(0.055, mats.eye, s * 0.17, 1.28, 0.445, 1, 1.15, 0.6), ball(0.055, std({ color: 0xf2aaa2, roughness: 1 }), s * 0.28, 1.16, 0.4, 1, 0.65, 0.35));
  const m = std({ color: 0xd8433a, roughness: 0.95 }), sc = mesh(new THREE.TorusGeometry(0.44, 0.085, 12, 44), m, 0, 0.94, 0.02); sc.rotation.x = Math.PI / 2; sc.scale.set(1.03, 0.95, 1);
  g.add(sc, mesh(sdfGeometry([C([0.22, 0.92, 0.46], [0.3, 0.56, 0.55], 0.07, 0.085, 0.03)], 0xffffff, 0.024), m), tag(-0.45, 0.3, -0.3, -1.6)); return g;
}

// ---------- フィギュア ----------
const lathe = (pts, c, seg = 48, bend) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); if (bend) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = bend(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, ...v); } g.computeVertexNormals(); } return tint(g, c); };
const mageGeo = memo(() => {
  const skin = 0xffdcc6, hair = 0xc97a3e, navy = 0x3d3882, gold = 0xe9ae33, cream = 0xf7eedd, boot = 0x6b3f2a;
  const fold = (n, a, y0, y1) => (x, y, z) => { const t = THREE.MathUtils.clamp((y1 - y) / (y1 - y0), 0, 1), k = 1 + a * t * Math.sin(Math.atan2(z, x) * n); return [x * k, y, z * k]; };
  const hatBend = (x, y, z) => { const t = Math.max(0, y - 1.32); return [x + t * t * 0.75, y - t * t * 0.32, z - t * 0.18]; };
  const L = [
    tint(new THREE.CylinderGeometry(0.5, 0.53, 0.07, 48).translate(0, 0.035, 0).toNonIndexed(), 0x2b2857),
    ...[-1, 1].flatMap(s => [sdfGeometry([C([s * 0.13, 0.16, 0], [s * 0.13, 0.32, 0], 0.085, 0.095), E(s * 0.135, 0.135, 0.06, 0.095, 0.075, 0.14, 0.05)], boot, 0.022), sdfGeometry([C([s * 0.12, 0.3, 0], [s * 0.1, 0.5, 0], 0.062, 0.07)], cream, 0.022),
      sdfGeometry([C([s * 0.17, 0.77, 0.02], [s * 0.36, 0.6, 0.17], 0.068, 0.115, 0.03)], navy, 0.022), sdfGeometry([E(s * 0.395, 0.565, 0.21, 0.058, 0.06, 0.058)], skin, 0.018)]),
    lathe([[0.02, 0.83], [0.13, 0.82], [0.17, 0.72], [0.21, 0.62], [0.33, 0.44], [0.36, 0.41], [0.34, 0.405], [0.1, 0.5]], navy, 72, fold(11, 0.07, 0.42, 0.75)),
    lathe([[0.352, 0.45], [0.375, 0.42], [0.37, 0.405], [0.345, 0.41]], gold, 72, fold(11, 0.07, 0.42, 0.75)),
    lathe([[0.15, 0.84], [0.25, 0.79], [0.31, 0.7], [0.3, 0.69], [0.2, 0.76]], cream, 40),
    sdfGeometry([E(0, 1.08, 0.03, 0.3, 0.27, 0.27)], skin, 0.026),
    sdfGeometry([E(0, 1.11, -0.03, 0.365, 0.34, 0.33), E(-0.3, 0.9, 0.02, 0.1, 0.16, 0.13, 0.08), E(0.3, 0.9, 0.02, 0.1, 0.16, 0.13, 0.08), E(0, 0.92, -0.2, 0.28, 0.17, 0.15, 0.1), CUT(E(0, 1.02, 0.36, 0.27, 0.23, 0.32, 0.05))], hair, 0.024),
    sdfGeometry([-0.24, -0.13, -0.01, 0.11, 0.23].map((x, i) => C([x * 0.8, 1.33, 0.21], [x + (i % 2 ? 0.03 : -0.02), 1.13 - (i === 2 ? 0.015 : Math.abs(x) * 0.18), 0.32 - Math.abs(x) * 0.32], 0.075, 0.018, 0.02)), hair, 0.018),
    lathe([[0.02, 1.86], [0.05, 1.8], [0.12, 1.62], [0.22, 1.42], [0.3, 1.3], [0.42, 1.27], [0.55, 1.23], [0.56, 1.215], [0.4, 1.24], [0.2, 1.27]], navy, 56, hatBend),
    lathe([[0.315, 1.36], [0.33, 1.34], [0.335, 1.29], [0.3, 1.285]], gold, 56, (x, y, z) => { const v = hatBend(x, y, z); return [v[0], v[1], v[2]]; }),
    tint(new THREE.CylinderGeometry(0.022, 0.026, 1.02, 14).rotateZ(-0.06).translate(0.44, 0.58, 0.25).toNonIndexed(), boot),
  ];
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.055 : 0.125, a = i * Math.PI / 5 + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  L.push(tint(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelSize: 0.018, bevelThickness: 0.02, bevelSegments: 3 }).translate(0.48, 1.16, 0.23), gold));
  return mergeColored(L);
});
const faceGeo = memo(() => new THREE.SphereGeometry(1, 28, 18, Math.PI / 2 - 0.92, 1.84, Math.PI / 2 - 0.42, 0.98).scale(0.304, 0.274, 0.276));
function makeFigure() {
  const g = new THREE.Group(); g.add(mesh(mageGeo(), mats.vinyl), mesh(faceGeo(), makeFigure.fm ??= std({ map: eyeTex(), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 1.08, 0.03, false)); return g;
}

// ---------- 箱 ----------
function makeFigureBox(w = 1.15, h = 1.62, d = 0.95) {
  const g = new THREE.Group(), T = 0.03, card = t => phy({ map: t, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const M = makeFigureBox.m ??= { side: card(figBox.side()), back: card(figBox.back()), top: card(figBox.top()), front: card(figBox.front()), inner: std({ color: 0x8a7fd0, roughness: 0.7 }), film: phy({ color: 0xffffff, transparent: true, opacity: 0.13, roughness: 0.06, clearcoat: 1, depthWrite: false }) };
  const panel = (pw, ph, out, x, y, z, rx, ry) => { const o = mesh(new THREE.BoxGeometry(pw, ph, T), [M.inner, M.inner, M.inner, M.inner, out, M.inner], x, y, z); o.rotation.set(rx, ry, 0); g.add(o); };
  panel(d, h, M.side, w / 2 - T / 2, h / 2, 0, 0, Math.PI / 2); panel(d, h, M.side, -w / 2 + T / 2, h / 2, 0, 0, -Math.PI / 2);
  panel(w, h, M.back, 0, h / 2, -d / 2 + T / 2, 0, Math.PI); panel(w, d, M.top, 0, h - T / 2, 0, -Math.PI / 2, 0); panel(w, d, M.top, 0, T / 2, 0, Math.PI / 2, 0);
  const s = new THREE.Shape([[-w/2,0],[w/2,0],[w/2,h],[-w/2,h]].map(p => new THREE.Vector2(...p)));
  const x0 = -w * 0.4, x1 = w * 0.4, y0 = h * 0.21, y1 = h * 0.91, r = 0.12, q = new THREE.Path();
  q.moveTo(x0 + r, y0); q.lineTo(x1 - r, y0); q.quadraticCurveTo(x1, y0, x1, y0 + r); q.lineTo(x1, y1 - r); q.quadraticCurveTo(x1, y1, x1 - r, y1); q.lineTo(x0 + r, y1); q.quadraticCurveTo(x0, y1, x0, y1 - r); q.lineTo(x0, y0 + r); q.quadraticCurveTo(x0, y0, x0 + r, y0); s.holes.push(q);
  const fg = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false }), uv = fg.attributes.uv, p = fg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h);
  g.add(mesh(fg, [M.front, M.inner], 0, 0, d / 2 - T), mesh(new THREE.PlaneGeometry(w * 0.84, h * 0.74), M.film, 0, h * 0.56, d / 2 - T * 1.4, false));
  const f = makeFigure(); f.scale.setScalar(Math.min(h * 0.66 / 1.75, w * 0.78 / 1.1)); f.position.set(-0.02, h * 0.2, 0); g.add(f, mesh(new THREE.BoxGeometry(w - T * 2, 0.04, d - T * 2), M.inner, 0, h * 0.19, 0)); return g;
}
function makeSnack() {
  const m = t => phy({ map: t, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }), M = makeSnack.m ??= [m(snack.side()), m(snack.side()), m(snack.top()), m(snack.top()), m(snack.front()), m(snack.front())];
  const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(1.4, 1.1, 0.78, 3, 0.03), M, 0, 0.55, 0));
  const tape = mesh(new THREE.BoxGeometry(1.402, 0.004, 0.12), phy({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.1 }), 0, 1.101, 0, false); g.add(tape); return g;
}
// ---------- カプセル・ボール ----------
const duckGeo = memo(() => mergeColored([sdfGeometry([E(0, 0, 0, 0.2, 0.14, 0.24), E(0, 0.2, 0.1, 0.14, 0.14, 0.14, 0.04), C([0, 0.02, -0.18], [0, 0.13, -0.29], 0.07, 0.02), E(-0.18, 0.03, -0.02, 0.05, 0.08, 0.14, 0.03), E(0.18, 0.03, -0.02, 0.05, 0.08, 0.14, 0.03)], 0xffd43a, 0.022), sdfGeometry([E(0, 0.18, 0.25, 0.065, 0.03, 0.07)], 0xf0782a, 0.014), sdfGeometry([E(-0.065, 0.24, 0.215, 0.018, 0.024, 0.018)], 0x15100e, 0.008), sdfGeometry([E(0.065, 0.24, 0.215, 0.018, 0.024, 0.018)], 0x15100e, 0.008)]));
function makeCapsule() {
  const g = new THREE.Group(), R = 0.6, cy = 0.6, shell = phy({ color: 0xf2b21f, roughness: 0.2, clearcoat: 1, side: THREE.DoubleSide });
  g.add(mesh(new THREE.SphereGeometry(R, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shell, 0, cy, 0));
  g.add(mesh(new THREE.SphereGeometry(R * 0.995, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), mats.clear, 0, cy, 0, false));
  const rim = mesh(new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.09, 48, 1, true), shell, 0, cy, 0); g.add(rim);
  for (const y of [-0.045, 0.045]) { const t = mesh(new THREE.TorusGeometry(R + 0.018, 0.014, 8, 48), shell, 0, cy + y, 0); t.rotation.x = Math.PI / 2; g.add(t); }
  const paper = mesh(new THREE.CylinderGeometry(R * 0.93, R * 0.7, 0.12, 32), std({ color: 0xf5f0e6, roughness: 0.95 }), 0, cy - 0.1, 0, false);
  const d = mesh(duckGeo(), phy({ vertexColors: true, roughness: 0.3, clearcoat: 0.6 }), 0, cy + 0.12, 0); g.add(paper, d); return g;
}
function makeBasket() { const g = new THREE.Group(), b = mesh(new THREE.SphereGeometry(0.62, 48, 32), makeBasket.m ??= std({ map: basket.map(), bumpMap: basket.bump(), bumpScale: 1.2, roughness: 0.62 }), 0, 0.62, 0); b.rotation.set(0.5, 0.7, 0.3); g.add(b); return g; }

// price: 想定販売価格 / g: 実重量(グラム) / slip: 形と表面の掴みにくさ(1=掴みやすい布) / com: 見た目の中心からの重心のずれ
// 重さの根拠は docs/research2.md。カプセル・菓子箱・小型バスケットボールは資料がなく仮の値。
export const PRIZES = [
  { name: 'ピンクくまぬいぐるみ', price: 1800, g: 320, slip: 1.0, com: [0, 0.08], size: 0.95, shape: 'hull', soft: 1, make: () => makeBear(0xe9a0b2, 0xc22f3a) },
  { name: '水色ねこぬいぐるみ', price: 1500, g: 260, slip: 1.0, com: [0.06, 0], size: 0.9, shape: 'hull', soft: 1, make: makeCat },
  { name: 'フィギュアBOX', price: 3200, g: 480, slip: 1.3, com: [-0.1, -0.05], size: 1.0, shape: 'box', dim: [1.15, 1.62, 0.95], make: () => makeFigureBox() },
  { name: 'でかカプセル', price: 900, g: 120, slip: 2.0, com: [0, 0], size: 0.85, shape: 'ball', r: 0.62, make: makeCapsule },
  { name: 'ミントくまぬいぐるみ', price: 2000, g: 350, slip: 1.0, com: [0, 0.08], size: 0.95, shape: 'hull', soft: 1, make: () => makeBear(0x8fcdb4, 0xf0b63a) },
  { name: '見習い魔法使いフィギュア', price: 2800, g: 290, slip: 1.4, com: [0.08, 0.05], size: 0.9, shape: 'hull', make: makeFigure },
  { name: 'マフラーペンギンぬいぐるみ', price: 1700, g: 300, slip: 1.0, com: [0, 0.05], size: 0.95, shape: 'hull', soft: 1, make: makePenguin },
  { name: 'ザクチップBIGパック', price: 1200, g: 280, slip: 1.3, com: [0.05, 0], size: 0.95, shape: 'box', dim: [1.4, 1.1, 0.78], make: makeSnack },
  { name: 'ミニバスケットボール', price: 1000, g: 320, slip: 1.3, com: [0, 0], size: 0.85, shape: 'ball', r: 0.62, make: makeBasket },
];
/** フック台用: 景品の上に立つ D リング。穴は左右(x)方向を向く */
export const RING = { r: 0.26, wire: 0.034, lift: 0.3 };
export function makeRing(top) {
  const g = new THREE.Group(), red = phy({ color: 0xe8362a, roughness: 0.3, clearcoat: 1 }), strap = std({ color: 0xf4ead8, roughness: 0.8 }); g.userData.noHull = true; g.position.y = top;
  const t = mesh(new THREE.TorusGeometry(RING.r, RING.wire, 12, 36), red, 0, RING.lift, 0); t.rotation.y = Math.PI / 2; const w = mesh(new THREE.BoxGeometry(0.2, 0.05, 0.34), strap, 0, 0.0, 0); g.add(t, w, mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 14).rotateX(Math.PI / 2), strap, 0, 0.045, 0)); return g;
}
export const BRIDGE_DIM = [1.25, 2.5, 0.95];
export const makeBridgeBox = () => makeFigureBox(...BRIDGE_DIM);

/** 衝突形状用: 64 方向の最遠点だけを残した軽い凸包（全頂点を渡すと物理計算が極端に重くなる） */
export function hullPoints(obj) {
  obj.updateMatrixWorld(true); const inv = obj.matrixWorld.clone().invert(), v = new THREE.Vector3(), all = [];
  obj.traverse(o => { if (!o.isMesh || o.parent.userData.noHull || o.geometry.isInstancedBufferGeometry || o.geometry.type === 'PlaneGeometry') return; const p = o.geometry.attributes.position, m = inv.clone().multiply(o.matrixWorld); for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(m); all.push(v.x, v.y, v.z); } });
  const pick = new Set(), N = 64;
  for (let k = 0; k < N; k++) { const y = 1 - 2 * k / (N - 1), r = Math.sqrt(1 - y * y), a = k * 2.39996, dx = Math.cos(a) * r, dz = Math.sin(a) * r; let best = -1e9, bi = 0; for (let i = 0; i < all.length; i += 3) { const d = all[i] * dx + all[i + 1] * y + all[i + 2] * dz; if (d > best) { best = d; bi = i; } } pick.add(bi); }
  return new Float32Array([...pick].flatMap(i => [all[i], all[i + 1], all[i + 2]]));
}
