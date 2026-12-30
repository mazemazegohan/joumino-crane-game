import * as THREE from 'three';
import { metal, mesh, rbox, cyl, HX, HZ } from './cabinet.js';

const RAIL_Y = 6.42, PIVOT_Y = 6.02;
export const REST_Y = 5.3, MIN_Y = 1.84;
const S = new THREE.Vector2(0.4, -0.2), UP = new THREE.Vector2(0.5, -0.62), LO = new THREE.Vector2(-0.8, -0.98); // 肩→肘→爪先（閉じた姿勢）
const rot = (v, a) => new THREE.Vector2(v.x * Math.cos(a) - v.y * Math.sin(a), v.x * Math.sin(a) + v.y * Math.cos(a));
// すくい型: 閉じると半円筒の器になる 2 枚の幅広シェル（右側の座標。左は鏡映）
export const SCOOP = { px: 0.14, py: -0.26, cy: -0.86, r: 0.57, len: 1.16, open: 0.86, thick: 0.05 };
// フック: 鎖の付け根からの距離。bowl=釣り針の底, tip=針先（+x 向きに口が開く）
export const HOOK = { top: -0.34, bowl: 1.15, tipX: 0.24, tipUp: 0.17 };
// 橋渡し用の2本爪: 左右に開き、箱(幅1.25)の両脇をまたげる。tip の開き幅は中心から 1.11（開）〜0.35（閉）
export const TWO = { up: new THREE.Vector2(0.55, -0.45), lo: new THREE.Vector2(-0.6, -1.05), a1: 0.4, a2: 0.14, wid: 0.34 };
const A1 = o => o * 0.52, A2 = o => o * 0.17;

export class Crane {
  constructor(scene) {
    this.pos = new THREE.Vector3(0, REST_Y, 0); this.open = [1, 1, 1]; this.sway = { x: 0, z: 0, vx: 0, vz: 0, tw: 0, vt: 0 }; this.prev = this.pos.clone(); this.vel = new THREE.Vector3(); this.speed = 0; this.vy = 0; this.arm = 'claw'; this.jaw = 1; this.chain = { x: 0, z: 0, vx: 0, vz: 0 };
    const g = this.root = new THREE.Group(); scene.add(g);
    // 前後レール（固定）
    for (const s of [-1, 1]) { const x = s * (HX - 0.2); g.add(rbox(0.16, 0.24, HZ * 2 - 0.1, metal.alu, x, RAIL_Y, 0, 0.03), rbox(0.05, 0.06, HZ * 2 - 0.1, metal.dark, x - s * 0.1, RAIL_Y, 0, 0.01)); for (const z of [-HZ + 0.25, HZ - 0.25]) g.add(cyl(0.11, 0.11, 0.1, metal.dark, x, RAIL_Y + 0.17, z)); }
    // 左右レール（前後に動く）
    const b = this.beam = new THREE.Group(); g.add(b);
    for (const z of [-0.2, 0.2]) { const r = cyl(0.05, 0.05, HX * 2 - 0.5, metal.chrome, 0, RAIL_Y, z); r.rotation.z = Math.PI / 2; b.add(r); }
    b.add(mesh(new THREE.BoxGeometry(HX * 2 - 0.6, 0.05, 0.03), metal.dark, 0, RAIL_Y + 0.11, 0));
    for (const s of [-1, 1]) { b.add(rbox(0.3, 0.32, 0.72, metal.dark, s * (HX - 0.24), RAIL_Y, 0, 0.05)); for (const z of [-0.25, 0.25]) { const w = cyl(0.09, 0.09, 0.08, metal.chrome, s * (HX - 0.24), RAIL_Y + 0.18, z); w.rotation.z = Math.PI / 2; b.add(w); } }
    // キャリッジ
    const c = this.car = new THREE.Group(); g.add(c); this.shell = new THREE.MeshPhysicalMaterial({ color: 0xf4efe6, roughness: 0.3, clearcoat: 1 });
    this.redM = new THREE.MeshPhysicalMaterial({ color: 0xe0392c, roughness: 0.28, clearcoat: 1 });
    c.add(rbox(0.86, 0.3, 0.74, this.shell, 0, RAIL_Y + 0.02, 0, 0.08), rbox(0.88, 0.07, 0.76, this.redM, 0, RAIL_Y - 0.08, 0, 0.03), rbox(0.5, 0.18, 0.5, metal.dark, 0, RAIL_Y - 0.24, 0, 0.04));
    const mot = cyl(0.13, 0.13, 0.34, metal.dark, 0.3, RAIL_Y + 0.26, 0.1); mot.rotation.z = Math.PI / 2; c.add(mot); const drum = cyl(0.12, 0.12, 0.3, metal.chrome, -0.12, RAIL_Y - 0.36, 0); drum.rotation.z = Math.PI / 2; this.drum = drum; c.add(drum);
    // ワイヤー＋カールコード
    this.wire = new THREE.Group(); g.add(this.wire); this.wire.add(cyl(0.022, 0.022, 1, metal.chrome, 0, -0.5, 0, 10));
    const pts = []; for (let i = 0; i <= 260; i++) { const a = i / 260 * Math.PI * 2 * 17; pts.push(new THREE.Vector3(Math.cos(a) * 0.085, -i / 260, Math.sin(a) * 0.085)); }
    this.wire.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 420, 0.014, 5), new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.6 })));
    // アームユニット
    const u = this.claw = new THREE.Group(); g.add(u);
    u.add(cyl(0.07, 0.1, 0.22, metal.chrome, 0, 0.42, 0));
    u.add(mesh(new THREE.LatheGeometry([[0, 0.36], [0.13, 0.35], [0.27, 0.28], [0.36, 0.17], [0.385, 0.05]].map(p => new THREE.Vector2(...p)), 40), this.shell), mesh(new THREE.LatheGeometry([[0.385, 0.05], [0.4, 0.03], [0.4, -0.08], [0.38, -0.1]].map(p => new THREE.Vector2(...p)), 40), this.redM));
    this.ledM = new THREE.MeshBasicMaterial({ color: 0xffd27a }); const led = mesh(new THREE.TorusGeometry(0.392, 0.018, 8, 48), this.ledM, 0, 0.055, 0, false); led.rotation.x = Math.PI / 2; u.add(led);
    u.add(cyl(0.38, 0.3, 0.09, metal.chrome, 0, -0.14, 0, 40), cyl(0.12, 0.12, 0.16, metal.alu, 0, -0.25, 0), cyl(0.17, 0.17, 0.05, new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.8 }), 0, -0.33, 0));
    // 中心線に幅を付けて板状の輪郭にする
    const claw3 = this.claw3 = new THREE.Group(); u.add(claw3);
    const ribbon = (line, wid) => { const cv = new THREE.CatmullRomCurve3(line.map(p => new THREE.Vector3(p[0], p[1], 0))), L = [], R = [], n = 22; for (let i = 0; i <= n; i++) { const t = i / n, p = cv.getPoint(t), d = cv.getTangent(t), w = wid(t) / 2; L.push(new THREE.Vector2(p.x - d.y * w, p.y + d.x * w)); R.unshift(new THREE.Vector2(p.x + d.y * w, p.y - d.x * w)); } const s = new THREE.Shape([...L, ...R]); return s; };
    const ex = (s, t) => new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 2 }).translate(0, 0, -t / 2);
    const upG = ex(ribbon([[0, 0], [0.3, -0.26], [UP.x, UP.y]], t => 0.15 - 0.03 * t), 0.05), loG = ex(ribbon([[0, 0], [0.03, -0.3], [-0.16, -0.66], [-0.48, -0.9], [LO.x, LO.y]], t => 0.15 - 0.075 * t), 0.12);
    const tipG = ex(ribbon([[-0.5, -0.905], [-0.66, -0.965], [LO.x - 0.01, LO.y]], t => 0.115 - 0.03 * t), 0.17), rub = new THREE.MeshStandardMaterial({ color: 0xd8443a, roughness: 0.6 });
    const pin = (r, l, m, x, y) => { const p = cyl(r, r, l, m, x, y, 0, 18); p.rotation.x = Math.PI / 2; return p; };
    this.fingers = [0, 1, 2].map(i => {
      const h = new THREE.Group(); h.rotation.y = -(i * Math.PI * 2 / 3 + Math.PI / 6); claw3.add(h);
      h.add(rbox(0.2, 0.15, 0.2, metal.alu, 0.33, -0.18, 0, 0.03));
      const a = new THREE.Group(); a.position.set(S.x, S.y, 0); h.add(a); const p1 = mesh(upG, metal.chrome, 0, 0, 0.095), p2 = mesh(upG, metal.chrome, 0, 0, -0.095); a.add(p1, p2, pin(0.055, 0.32, metal.dark, 0, 0));
      const e = new THREE.Group(); e.position.set(UP.x, UP.y, 0); a.add(e); e.add(mesh(loG, metal.chrome), mesh(tipG, rub), pin(0.075, 0.32, metal.gold, 0, 0), pin(0.035, 0.36, metal.dark, 0, 0));
      const rod = cyl(0.022, 0.022, 1, metal.alu, 0, 0, 0, 10); h.add(rod); // 開閉リンク
      return { h, a, e, rod, ang: i * Math.PI * 2 / 3 + Math.PI / 6 };
    });
    // 2本爪: 太い腕の先に、内向きの幅広い爪板
    const two = this.two = new THREE.Group(); u.add(two); two.add(rbox(1.0, 0.16, 0.34, metal.alu, 0, -0.2, 0, 0.04));
    const up2 = ex(ribbon([[0, 0], [0.32, -0.12], [TWO.up.x, TWO.up.y]], t => 0.17 - 0.03 * t), 0.06), lo2 = ex(ribbon([[0, 0], [0.05, -0.4], [-0.03, -0.78], [-0.24, -0.99], [TWO.lo.x + 0.03, TWO.lo.y]], t => 0.17 - 0.07 * t), 0.14), tip2 = ex(ribbon([[-0.2, -0.965], [-0.36, -1.02], [TWO.lo.x, TWO.lo.y]], t => 0.1 - 0.05 * t), TWO.wid);
    this.jaws2 = [0, Math.PI].map(ang => {
      const h = new THREE.Group(); h.rotation.y = -ang; two.add(h); const a = new THREE.Group(); a.position.set(S.x, S.y, 0); h.add(a); a.add(mesh(up2, metal.chrome, 0, 0, 0.11), mesh(up2, metal.chrome, 0, 0, -0.11), pin(0.06, 0.36, metal.dark, 0, 0));
      const e = new THREE.Group(); e.position.set(TWO.up.x, TWO.up.y, 0); a.add(e); e.add(mesh(lo2, metal.chrome), mesh(tip2, rub), pin(0.08, 0.36, metal.gold, 0, 0), pin(0.038, 0.4, metal.dark, 0, 0)); return { a, e, ang };
    });
    this.buildScoop(u); this.buildHook(u); this.setArm('claw');
  }
  buildScoop(u) {
    const S = SCOOP, g = this.scoop = new THREE.Group(); u.add(g); g.add(rbox(0.62, 0.14, 0.5, metal.alu, 0, S.py, 0, 0.04));
    const cup = new THREE.MeshPhysicalMaterial({ color: 0xbfe4f2, transparent: true, opacity: 0.34, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    this.jaws = [1, -1].map(s => {
      const j = new THREE.Group(); j.position.set(s * S.px, S.py, 0); g.add(j); const P = (x, y) => [s * (x - S.px), y - S.py];
      const N = 9, arc = Array.from({ length: N + 1 }, (_, i) => { const a = -i / N * Math.PI / 2; return P(Math.cos(a) * S.r, S.cy + Math.sin(a) * S.r); });
      const strip = (z0, z1, m) => { const v = [], ix = []; arc.forEach(([x, y], i) => { v.push(x, y, z0, x, y, z1); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); q.setIndex(ix); q.computeVertexNormals(); return mesh(q, m, 0, 0, 0, false); };
      j.add(strip(-S.len / 2, S.len / 2, cup));
      for (const z of [-S.len / 2, S.len / 2]) { // 側面: 透明の頬板 + 金属の縁
        const sh = new THREE.Shape([[...P(0, S.cy)], ...arc].map(p => new THREE.Vector2(...p))); j.add(mesh(new THREE.ShapeGeometry(sh), cup, 0, 0, z, false));
        j.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc.map(p => new THREE.Vector3(...p, z))), 24, 0.028, 8), metal.chrome));
        const [ax, ay] = arc[0], L = Math.hypot(ax, ay), b = rbox(0.09, L, 0.05, metal.chrome, ax / 2, ay / 2, z, 0.02); b.rotation.z = Math.atan2(ay, ax) + Math.PI / 2; j.add(b);
      }
      const [tx, ty] = arc[N]; j.add(rbox(0.05, 0.07, S.len + 0.04, new THREE.MeshStandardMaterial({ color: 0xd8443a, roughness: 0.6 }), tx + s * 0.022, ty, 0, 0.02), rbox(0.05, 0.07, S.len + 0.04, metal.chrome, arc[0][0], arc[0][1], 0, 0.02));
      const pin = cyl(0.06, 0.06, S.len, metal.dark, 0, 0, 0, 18); pin.rotation.x = Math.PI / 2; j.add(pin);
      // 当たり判定用の薄板（シェルのローカル座標）
      const plates = []; for (let i = 0; i < 6; i++) { const a = -(i + 0.5) / 6 * Math.PI / 2, R = S.r + S.thick / 2, [x, y] = P(Math.cos(a) * R, S.cy + Math.sin(a) * R); plates.push({ x, y, z: 0, rot: s > 0 ? a : Math.PI - a, h: [S.thick / 2, S.r * Math.PI / 24 + 0.012, S.len / 2] }); }
      const cheeks = [-1, 1].map(k => { const z = k * (S.len / 2 + S.thick / 2), v = []; for (const q of [-S.thick / 2, S.thick / 2]) for (const [x, y] of [P(0, S.cy), ...arc]) v.push(x, y, z + q); return new Float32Array(v); });
      return { g: j, s, plates, cheeks };
    });
  }
  buildHook(u) {
    const H = HOOK, g = this.hook = new THREE.Group(); g.position.y = H.top; u.add(g); g.add(cyl(0.06, 0.06, 0.12, metal.dark, 0, 0.02, 0));
    const n = 7, top = 0.06, end = H.bowl - 0.42, step = (end - top) / n, link = new THREE.TorusGeometry(0.052, 0.015, 8, 16).scale(0.72, 1.25, 1); for (let i = 0; i < n; i++) { const k = mesh(link, metal.chrome, 0, -top - step * (i + 0.5), 0); k.rotation.y = i % 2 * Math.PI / 2; g.add(k); }
    const w = H.tipX, c = -H.bowl + w / 2, pts = [[0, -end], [0, c + 0.06]]; for (let i = 0; i <= 8; i++) { const a = Math.PI + i / 8 * Math.PI; pts.push([w / 2 + Math.cos(a) * w / 2, c + Math.sin(a) * w / 2]); } pts.push([w + 0.02, -H.bowl + H.tipUp + 0.06]);
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p, 0))), 60, 0.036, 12), metal.gold), mesh(new THREE.SphereGeometry(0.045, 14, 10), metal.gold, w + 0.02, -H.bowl + H.tipUp + 0.06, 0)); const eye = mesh(new THREE.TorusGeometry(0.06, 0.02, 8, 20), metal.gold, 0, -end + 0.03, 0); g.add(eye);
  }
  setArm(a) { this.arm = a; this.claw3.visible = a === 'claw'; this.two.visible = a === 'claw2'; this.scoop.visible = a === 'scoop'; this.hook.visible = a === 'hook'; Object.assign(this.chain, { x: 0, z: 0, vx: 0, vz: 0 }); this.sync(0); }
  /** フック底から見た点（ワールド）。along: 口の向きへの距離 */
  hookPoint(along = 0, up = 0, out = new THREE.Vector3()) { return out.set(along, -HOOK.bowl + up, 0).applyMatrix4(this.hook.matrixWorld); }
  /** シェルの刃先の深さ（ユニット中心からの距離） */
  jawDepth(o = this.jaw) { const a = SCOOP.open * o, x = -SCOOP.px, y = SCOOP.cy - SCOOP.r - SCOOP.py; let m = 0; for (let i = 0; i <= 6; i++) { const t = -i / 6 * Math.PI / 2, px = Math.cos(t) * SCOOP.r + x, py = SCOOP.cy + Math.sin(t) * SCOOP.r - SCOOP.py; m = Math.min(m, px * Math.sin(a) + py * Math.cos(a)); } return -(m + SCOOP.py); }
  /** 爪の中心線上の点（ワールド座標）。t: 0=肘 1=爪先 */
  fingerPoint(i, t = 1, open = this.open[i], out = new THREE.Vector3()) {
    const mid = t > 0.75 ? LO : t > 0.4 ? new THREE.Vector2(-0.48, -0.9) : new THREE.Vector2(-0.05, -0.5), a1 = A1(open), e = rot(UP, a1), p = rot(mid, a1 + A2(open)), r = S.x + e.x + p.x, y = S.y + e.y + p.y, f = this.fingers[i].ang;
    return out.set(Math.cos(f) * r, y, Math.sin(f) * r).applyMatrix4(this.claw.matrixWorld);
  }
  /** 2本爪の爪先（ワールド座標）。i: 0=右 1=左 / dz: 爪板の幅方向のずれ */
  tip2(i, open = this.open[i], dz = 0, out = new THREE.Vector3()) {
    const a = TWO.a1 * open, e = rot(TWO.up, a), p = rot(TWO.lo, a + TWO.a2 * open), s = i ? -1 : 1; return out.set(s * (S.x + e.x + p.x), S.y + e.y + p.y, dz).applyMatrix4(this.claw.matrixWorld);
  }
  setOpenAll(v) { this.open = [v, v, v]; }
  sync(dt) {
    const p = this.pos, s = this.sway;
    if (dt > 0) {
      const vx = (p.x - this.prev.x) / dt, vz = (p.z - this.prev.z) / dt, ax = THREE.MathUtils.clamp((vx - this.vel.x) / dt, -26, 26), az = THREE.MathUtils.clamp((vz - this.vel.z) / dt, -26, 26);
      this.vy = (p.y - this.prev.y) / dt; this.speed = Math.hypot(vx, vz, this.vy); this.vel.set(vx, 0, vz); this.prev.copy(p);
      const L = Math.max(0.9, PIVOT_Y - p.y), w = 24 / L, dmp = this.arm === 'scoop' ? 3.5 : 1.7, kick = this.arm === 'scoop' ? 0.1 : 0.42; // 吊り下げ振り子
      s.vx += (-w * Math.sin(s.x) - ax / L * kick - dmp * s.vx) * dt; s.vz += (-w * Math.sin(s.z) - az / L * kick - dmp * s.vz) * dt; s.x = THREE.MathUtils.clamp(s.x + s.vx * dt, -0.3, 0.3); s.z = THREE.MathUtils.clamp(s.z + s.vz * dt, -0.3, 0.3);
      if (this.arm === 'hook') { const c = this.chain, l = HOOK.bowl, k = 31; c.vx += (-k * Math.sin(c.x) - ax / l - 0.55 * c.vx) * dt; c.vz += (-k * Math.sin(c.z) - az / l - 0.55 * c.vz) * dt; c.x = THREE.MathUtils.clamp(c.x + c.vx * dt, -0.5, 0.5); c.z = THREE.MathUtils.clamp(c.z + c.vz * dt, -0.5, 0.5); } // 鎖: 1往復 約1.1秒
      s.vt += (-9 * s.tw - 1.1 * s.vt + ax * 0.05) * dt; s.tw += s.vt * dt; this.drum.rotation.x = p.y * 8;
    }
    this.beam.position.z = p.z; this.car.position.set(p.x, 0, p.z);
    const L = PIVOT_Y - p.y, rx = -s.z, rz = s.x; this.wire.position.set(p.x, PIVOT_Y, p.z); this.wire.rotation.set(rx, 0, rz); this.wire.scale.set(1, Math.max(0.1, L - 0.45), 1);
    this.claw.rotation.set(rx, s.tw, rz); this.claw.position.set(0, -L, 0).applyEuler(this.wire.rotation).add(this.wire.position);
    this.fingers.forEach((f, i) => { const o = this.open[i]; f.a.rotation.z = A1(o); f.e.rotation.z = A2(o); const q = rot(new THREE.Vector2(0.3, -0.26), A1(o)).add(S), b = new THREE.Vector2(0.1, -0.29), d = q.clone().sub(b); f.rod.position.set((q.x + b.x) / 2, (q.y + b.y) / 2, 0); f.rod.scale.y = d.length(); f.rod.rotation.z = Math.atan2(d.y, d.x) - Math.PI / 2; });
    this.jaws2.forEach((f, i) => { f.a.rotation.z = TWO.a1 * this.open[i]; f.e.rotation.z = TWO.a2 * this.open[i]; });
    this.jaws.forEach(j => { j.g.rotation.z = j.s * SCOOP.open * this.jaw; }); this.hook.rotation.set(-this.chain.z, 0, this.chain.x);
    this.claw.updateMatrixWorld(true);
  }
  /** 真上からの視点では機構を半透明にして真下の景品を見せる */
  ghost(k) { this.car.traverse(o => { if (o.isMesh) { o.userData.m ??= o.material = o.material.clone(); const m = o.material; const t = k > 0.01; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = 1 - k * 0.72; m.depthWrite = !t; } }); }
}
