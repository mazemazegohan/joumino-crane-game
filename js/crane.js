import * as THREE from 'three';
import { metal, mesh, rbox, cyl, HX, HZ } from './cabinet.js';

const RAIL_Y = 6.42, PIVOT_Y = 6.02;
export const REST_Y = 5.3, MIN_Y = 1.84;
const S = new THREE.Vector2(0.4, -0.2), UP = new THREE.Vector2(0.5, -0.62), LO = new THREE.Vector2(-0.8, -0.98); // 肩→肘→爪先（閉じた姿勢）
const rot = (v, a) => new THREE.Vector2(v.x * Math.cos(a) - v.y * Math.sin(a), v.x * Math.sin(a) + v.y * Math.cos(a));
const A1 = o => o * 0.52, A2 = o => o * 0.17;

export class Crane {
  constructor(scene) {
    this.pos = new THREE.Vector3(0, REST_Y, 0); this.open = [1, 1, 1]; this.sway = { x: 0, z: 0, vx: 0, vz: 0, tw: 0, vt: 0 }; this.prev = this.pos.clone(); this.vel = new THREE.Vector3(); this.speed = 0;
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
    const ribbon = (line, wid) => { const cv = new THREE.CatmullRomCurve3(line.map(p => new THREE.Vector3(p[0], p[1], 0))), L = [], R = [], n = 22; for (let i = 0; i <= n; i++) { const t = i / n, p = cv.getPoint(t), d = cv.getTangent(t), w = wid(t) / 2; L.push(new THREE.Vector2(p.x - d.y * w, p.y + d.x * w)); R.unshift(new THREE.Vector2(p.x + d.y * w, p.y - d.x * w)); } const s = new THREE.Shape([...L, ...R]); return s; };
    const ex = (s, t) => new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 2 }).translate(0, 0, -t / 2);
    const upG = ex(ribbon([[0, 0], [0.3, -0.26], [UP.x, UP.y]], t => 0.15 - 0.03 * t), 0.05), loG = ex(ribbon([[0, 0], [0.03, -0.3], [-0.16, -0.66], [-0.48, -0.9], [LO.x, LO.y]], t => 0.15 - 0.075 * t), 0.12);
    const tipG = ex(ribbon([[-0.5, -0.905], [-0.66, -0.965], [LO.x - 0.01, LO.y]], t => 0.115 - 0.03 * t), 0.17), rub = new THREE.MeshStandardMaterial({ color: 0xd8443a, roughness: 0.6 });
    const pin = (r, l, m, x, y) => { const p = cyl(r, r, l, m, x, y, 0, 18); p.rotation.x = Math.PI / 2; return p; };
    this.fingers = [0, 1, 2].map(i => {
      const h = new THREE.Group(); h.rotation.y = -(i * Math.PI * 2 / 3 + Math.PI / 6); u.add(h);
      h.add(rbox(0.2, 0.15, 0.2, metal.alu, 0.33, -0.18, 0, 0.03));
      const a = new THREE.Group(); a.position.set(S.x, S.y, 0); h.add(a); const p1 = mesh(upG, metal.chrome, 0, 0, 0.095), p2 = mesh(upG, metal.chrome, 0, 0, -0.095); a.add(p1, p2, pin(0.055, 0.32, metal.dark, 0, 0));
      const e = new THREE.Group(); e.position.set(UP.x, UP.y, 0); a.add(e); e.add(mesh(loG, metal.chrome), mesh(tipG, rub), pin(0.075, 0.32, metal.gold, 0, 0), pin(0.035, 0.36, metal.dark, 0, 0));
      const rod = cyl(0.022, 0.022, 1, metal.alu, 0, 0, 0, 10); h.add(rod); // 開閉リンク
      return { h, a, e, rod, ang: i * Math.PI * 2 / 3 + Math.PI / 6 };
    });
    this.sync(0);
  }
  /** 爪の中心線上の点（ワールド座標）。t: 0=肘 1=爪先 */
  fingerPoint(i, t = 1, open = this.open[i], out = new THREE.Vector3()) {
    const mid = t > 0.75 ? LO : t > 0.4 ? new THREE.Vector2(-0.48, -0.9) : new THREE.Vector2(-0.05, -0.5), a1 = A1(open), e = rot(UP, a1), p = rot(mid, a1 + A2(open)), r = S.x + e.x + p.x, y = S.y + e.y + p.y, f = this.fingers[i].ang;
    return out.set(Math.cos(f) * r, y, Math.sin(f) * r).applyMatrix4(this.claw.matrixWorld);
  }
  setOpenAll(v) { this.open = [v, v, v]; }
  sync(dt) {
    const p = this.pos, s = this.sway;
    if (dt > 0) {
      const vx = (p.x - this.prev.x) / dt, vz = (p.z - this.prev.z) / dt, ax = THREE.MathUtils.clamp((vx - this.vel.x) / dt, -26, 26), az = THREE.MathUtils.clamp((vz - this.vel.z) / dt, -26, 26);
      this.speed = Math.hypot(vx, vz, (p.y - this.prev.y) / dt); this.vel.set(vx, 0, vz); this.prev.copy(p);
      const L = Math.max(0.9, PIVOT_Y - p.y), w = 24 / L, dmp = 1.7; // 吊り下げ振り子
      s.vx += (-w * Math.sin(s.x) - ax / L * 0.42 - dmp * s.vx) * dt; s.vz += (-w * Math.sin(s.z) - az / L * 0.42 - dmp * s.vz) * dt; s.x = THREE.MathUtils.clamp(s.x + s.vx * dt, -0.3, 0.3); s.z = THREE.MathUtils.clamp(s.z + s.vz * dt, -0.3, 0.3);
      s.vt += (-9 * s.tw - 1.1 * s.vt + ax * 0.05) * dt; s.tw += s.vt * dt; this.drum.rotation.x = p.y * 8;
    }
    this.beam.position.z = p.z; this.car.position.set(p.x, 0, p.z);
    const L = PIVOT_Y - p.y, rx = -s.z, rz = s.x; this.wire.position.set(p.x, PIVOT_Y, p.z); this.wire.rotation.set(rx, 0, rz); this.wire.scale.set(1, Math.max(0.1, L - 0.45), 1);
    this.claw.rotation.set(rx, s.tw, rz); this.claw.position.set(0, -L, 0).applyEuler(this.wire.rotation).add(this.wire.position);
    this.fingers.forEach((f, i) => { const o = this.open[i]; f.a.rotation.z = A1(o); f.e.rotation.z = A2(o); const q = rot(new THREE.Vector2(0.3, -0.26), A1(o)).add(S), b = new THREE.Vector2(0.1, -0.29), d = q.clone().sub(b); f.rod.position.set((q.x + b.x) / 2, (q.y + b.y) / 2, 0); f.rod.scale.y = d.length(); f.rod.rotation.z = Math.atan2(d.y, d.x) - Math.PI / 2; });
    this.claw.updateMatrixWorld(true);
  }
  /** 真上からの視点では機構を半透明にして真下の景品を見せる */
  ghost(k) { this.car.traverse(o => { if (o.isMesh) { o.userData.m ??= o.material = o.material.clone(); const m = o.material; const t = k > 0.01; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = 1 - k * 0.72; m.depthWrite = !t; } }); }
}
