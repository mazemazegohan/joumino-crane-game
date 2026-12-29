import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { floorTex, backTex, marqueeTex, deckTex, canvasTex } from './textures.js';

export const HX = 4.5, HZ = 3.2, TOP = 7;                       // 筐体内寸（中心からの半幅・半奥行き・天井高）
export const CHUTE = { x0: -4.42, x1: -2.2, z0: 0.95, z1: 3.12 }; // 景品落とし口
CHUTE.cx = (CHUTE.x0 + CHUTE.x1) / 2; CHUTE.cz = (CHUTE.z0 + CHUTE.z1) / 2;

const std = o => new THREE.MeshStandardMaterial(o), phy = o => new THREE.MeshPhysicalMaterial(o);
export const metal = {
  chrome: std({ color: 0xe4e8ec, metalness: 1, roughness: 0.2, envMapIntensity: 1.7 }),
  alu: std({ color: 0xb9bec4, metalness: 0.95, roughness: 0.36 }),
  dark: std({ color: 0x2c2d31, metalness: 0.6, roughness: 0.5 }),
  gold: std({ color: 0xe0a83a, metalness: 1, roughness: 0.24 }),
};
export function mesh(g, m, x = 0, y = 0, z = 0, cast = true, recv = true) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = recv; return o; }
export const rbox = (w, h, d, m, x, y, z, r = 0.05, cast = true) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z, cast);
export const cyl = (a, b, h, m, x, y, z, seg = 28) => mesh(new THREE.CylinderGeometry(a, b, h, seg), m, x, y, z);

export function buildEnvironment(renderer, scene) {
  // 映り込み用: ゲームセンターの照明を模した発光面
  const e = new THREE.Scene(), glow = (c, i, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); };
  e.add(new THREE.Mesh(new THREE.BoxGeometry(30, 20, 30), new THREE.MeshBasicMaterial({ color: 0x8d8488, side: THREE.BackSide })));
  for (const z of [-6, 0, 6]) glow(0xffffff, 7, 14, 1.3, 0, 8.5, z);
  glow(0xffd9b8, 3, 5, 8, -13, 2, 3); glow(0xbfe6ff, 3, 5, 8, 13, 2, -3); glow(0xff6a55, 2.2, 8, 3, 0, 0, -13); glow(0xffffff, 2.2, 3, 7, 7, 3, 13); glow(0xffffff, 1.6, 2, 7, -8, 3, 12); glow(0xfff0e0, 1.5, 9, 4, 0, -6, 11);
  const p = new THREE.PMREMGenerator(renderer); scene.environment = p.fromScene(e, 0.03).texture; scene.environmentIntensity = 0.55; p.dispose();
  // 背景: ピントの外れた店内
  const bg = canvasTex(2048, 1024, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#221d22'); g.addColorStop(0.45, '#3a2d30'); g.addColorStop(0.62, '#2a2124'); g.addColorStop(1, '#141113'); x.fillStyle = g; x.fillRect(0, 0, w, h);
        const cs = ['#d2503f', '#d89a3c', '#3c8f8d', '#d8cbb4', '#b5566e']; let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 64; i++) { const cx = i * w / 64, c = cs[(i * 3 + (i >> 2)) % 5]; x.globalAlpha = 0.55; x.fillStyle = c; x.fillRect(cx + 2, h * 0.455, 27, h * 0.115); x.globalAlpha = 0.75; x.fillStyle = '#ffe9c8'; x.fillRect(cx + 5, h * 0.472, 21, h * 0.04); x.globalAlpha = 0.9; x.fillStyle = '#fff6e4'; x.fillRect(cx + 4, h * 0.458, 23, 5); }
    for (let i = 0; i < 130; i++) { x.globalAlpha = 0.06 + R() * 0.2; x.fillStyle = cs[i % 5]; x.beginPath(); x.arc(R() * w, h * (0.28 + R() * 0.18), 3 + R() * 7, 0, 7); x.fill(); }
    // ぼかし: 縮小→拡大（ctx.filter は iOS Safari 非対応かつ重い）
    x.globalAlpha = 1; const sm = document.createElement('canvas'); sm.width = w / 4; sm.height = h / 4; const q = sm.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(x.canvas, 0, 0, w / 4, h / 4); x.imageSmoothingQuality = 'high'; x.drawImage(sm, 0, 0, w, h);
  });
  bg.mapping = THREE.EquirectangularReflectionMapping; scene.background = bg; scene.backgroundIntensity = 0.8;
}

export class Cabinet {
  constructor(scene) {
    this.parts = []; this.root = new THREE.Group(); scene.add(this.root); this.t = 0;
    const white = phy({ color: 0xf4efe6, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12 }), red = phy({ color: 0xe0392c, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
    // 各パーツは「どの面に属するか」を持ち、その面がすべてカメラ側に来たら消える
    const add = (sides, ...objs) => { const g = new THREE.Group(); g.add(...objs); this.root.add(g); this.parts.push({ g, sides, fade: 1, mats: null }); return g; };
    const X = HX + 0.16, Z = HZ + 0.16;

    // --- 床 ---
    const shape = (hole) => { const s = new THREE.Shape([[-HX,-HZ],[HX,-HZ],[HX,HZ],[-HX,HZ]].map(p => new THREE.Vector2(...p))); if (hole) s.holes.push(new THREE.Path([[CHUTE.x0,CHUTE.z0],[CHUTE.x0,CHUTE.z1],[CHUTE.x1,CHUTE.z1],[CHUTE.x1,CHUTE.z0]].map(p => new THREE.Vector2(p[0], -p[1])))); const g = new THREE.ShapeGeometry(s); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (HX * 2) + 0.5, uv.getY(i) / (HZ * 2) + 0.5); return g.rotateX(-Math.PI / 2); };
    const fm = phy({ map: floorTex(), roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.16, side: THREE.DoubleSide });
    this.floorHole = mesh(shape(true), fm, 0, 0, 0, false); this.floorFull = mesh(shape(false), fm, 0, 0, 0, false); this.root.add(this.floorHole, this.floorFull);

    // --- 落とし口: 内壁・縁・アクリルガード ---
    const ch = this.chute = new THREE.Group(); this.root.add(ch);
    const duct = std({ color: 0x5a5053, roughness: 0.7, side: THREE.DoubleSide }), w = CHUTE.x1 - CHUTE.x0, d = CHUTE.z1 - CHUTE.z0, H = 2.6;
    const wall = (W, x, z, ry) => { const m = mesh(new THREE.PlaneGeometry(W, H), duct, x, -H / 2, z, false); m.rotation.y = ry; ch.add(m); };
    wall(w, CHUTE.cx, CHUTE.z0, 0); wall(w, CHUTE.cx, CHUTE.z1, Math.PI); wall(d, CHUTE.x0, CHUTE.cz, Math.PI / 2); wall(d, CHUTE.x1, CHUTE.cz, -Math.PI / 2);
    const ramp = mesh(new THREE.PlaneGeometry(w, d * 1.15), std({ color: 0x8e8585, roughness: 0.5, metalness: 0.2 }), CHUTE.cx, -H + 0.35, CHUTE.cz, false); ramp.rotation.x = -Math.PI / 2 + 0.3; ch.add(ramp);
    const lip = metal.gold, L = (a, b, x, z) => ch.add(rbox(a, 0.09, b, lip, x, 0.03, z, 0.03)); L(w + 0.1, 0.09, CHUTE.cx, CHUTE.z0); L(w + 0.1, 0.07, CHUTE.cx, CHUTE.z1); L(0.09, d, CHUTE.x1, CHUTE.cz); L(0.07, d, CHUTE.x0, CHUTE.cz);
    const acr = phy({ color: 0xffe3dc, transparent: true, opacity: 0.2, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }), edge = std({ color: 0xffb7a8, roughness: 0.2, emissive: 0xff6b52, emissiveIntensity: 0.35 });
    const GH = this.guardH = 0.95;
    ch.add(mesh(new THREE.BoxGeometry(w, GH, 0.05), acr, CHUTE.cx, GH / 2, CHUTE.z0, false), mesh(new THREE.BoxGeometry(0.05, GH, d), acr, CHUTE.x1, GH / 2, CHUTE.cz, false), mesh(new THREE.BoxGeometry(w + 0.03, 0.035, 0.055), edge, CHUTE.cx, GH, CHUTE.z0, false), mesh(new THREE.BoxGeometry(0.055, 0.035, d), edge, CHUTE.x1, GH, CHUTE.cz, false));
    this.arrow = mesh(new THREE.PlaneGeometry(0.76, 0.32), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(256, 108, (x, W, h) => { x.fillStyle = '#e8463a'; x.beginPath(); x.roundRect(4, 4, W - 8, h - 8, 22); x.fill(); x.fillStyle = '#fff'; x.font = '900 46px "Hiragino Sans","Noto Sans JP",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('落とし口', W / 2, h / 2 + 2); }) }), CHUTE.x1 + 0.031, 0.24, CHUTE.cz, false); this.arrow.rotation.y = Math.PI / 2; ch.add(this.arrow);
    const a2 = this.arrow.clone(); a2.position.set(CHUTE.cx, 0.24, CHUTE.z0 + 0.03); a2.rotation.y = 0; ch.add(a2);

    // --- 背面・側面・前面 ---
    add(['back'], mesh(new THREE.BoxGeometry(HX * 2, TOP, 0.1), [white, white, white, white, phy({ map: backTex(), roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.45 }), white], 0, TOP / 2, -HZ - 0.05, false));
    const glare = canvasTex(256, 256, (x, W, h) => { x.clearRect(0, 0, W, h); for (const [p, q, a] of [[30, 46, 0.55], [92, 14, 0.4], [190, 26, 0.35]]) { const g = x.createLinearGradient(p, 0, p + q, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.save(); x.transform(1, 0, -0.45, 1, 70, 0); x.fillStyle = g; x.fillRect(p, 0, q, h); x.restore(); } });
    const glass = (W, x, z, ry, side) => {
      const m = mesh(new THREE.PlaneGeometry(W, TOP - 0.1), phy({ color: 0xdff2ee, transparent: true, opacity: 0.1, roughness: 0.02, metalness: 0, clearcoat: 1, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false }), x, TOP / 2, z, false, false); m.rotation.y = ry; add([side], m);
      const s = mesh(new THREE.PlaneGeometry(W, TOP - 0.1), new THREE.MeshBasicMaterial({ map: glare, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }), x * 1.002, TOP / 2, z * 1.002, false, false); s.rotation.y = ry; add([side, 'top'], s); // 反射の筋だけは薄く残す
    };
    glass(HX * 2, 0, HZ + 0.05, 0, 'front'); glass(HZ * 2, HX + 0.05, 0, Math.PI / 2, 'right'); glass(HZ * 2, -HX - 0.05, 0, Math.PI / 2, 'left');

    // --- フレーム（アルミ押し出し材 + 赤いコーナー） ---
    const frame = std({ color: 0xd3d7db, metalness: 0.9, roughness: 0.28 });
    for (const [sx, a] of [[-1, 'left'], [1, 'right']]) for (const [sz, b] of [[-1, 'back'], [1, 'front']]) {
      const led = mesh(new THREE.BoxGeometry(0.045, TOP - 0.5, 0.045), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0xffc9a0 : 0xffe6b8 }), sx * (X - 0.17), TOP / 2, sz * (Z - 0.17), false, false);
      add([a, b], rbox(0.26, TOP + 0.2, 0.26, frame, sx * X, TOP / 2, sz * Z, 0.06), led);
    }
    for (const [s, k] of [[-1, 'back'], [1, 'front']]) { add([k, 'top'], rbox(X * 2, 0.24, 0.26, frame, 0, TOP + 0.02, s * Z, 0.05)); this.root.add(rbox(X * 2 + 0.2, 0.24, 0.3, red, 0, -0.18, s * Z, 0.06)); }
    for (const [s, k] of [[-1, 'left'], [1, 'right']]) { add([k, 'top'], rbox(0.26, 0.24, Z * 2, frame, s * X, TOP + 0.02, 0, 0.05)); this.root.add(rbox(0.3, 0.24, Z * 2 + 0.2, red, s * X, -0.18, 0, 0.06)); }

    // --- 天井・照明・看板 ---
    const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff3df).multiplyScalar(1.6) });
    const tubes = [-1.9, 1.9].map(z => { const m = mesh(new THREE.CapsuleGeometry(0.075, HX * 1.6, 6, 12), tube, 0, TOP - 0.16, z, false, false); m.rotation.z = Math.PI / 2; return m; });
    const mt = marqueeTex(); this.marqueeMat = new THREE.MeshStandardMaterial({ map: mt, emissive: 0xffffff, emissiveMap: mt, emissiveIntensity: 0.55, roughness: 0.3 });
    add(['top'], mesh(new THREE.BoxGeometry(HX * 2, 0.12, HZ * 2), white, 0, TOP + 0.08, 0, false), ...tubes);
    this.bulbs = Array.from({ length: 21 }, (_, i) => mesh(new THREE.SphereGeometry(0.085, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), -4.5 + i * 0.45, 7.24, Z + 0.33, false, false));
    add(['top'], rbox(X * 2 + 0.4, 1.7, Z * 2 + 0.2, red, 0, TOP + 1, 0, 0.18, false), mesh(new THREE.PlaneGeometry(9.1, 1.42), this.marqueeMat, 0, TOP + 1.05, Z + 0.115, false, false), rbox(X * 2 + 0.5, 0.12, 0.3, metal.gold, 0, TOP + 0.24, Z + 0.17, 0.04, false), ...this.bulbs);

    // --- 下部キャビネット・操作部 ---
    const low = new THREE.Group(); this.root.add(low); const LH = 5;
    const pf = (W, x, z, ry) => { const m = mesh(new THREE.PlaneGeometry(W, LH), white, x, -0.3 - LH / 2, z, false); m.rotation.y = ry; low.add(m); };
    pf(X * 2 + 0.2, 0, Z + 0.1, 0); pf(Z * 2 + 0.2, X + 0.1, 0, Math.PI / 2); pf(Z * 2 + 0.2, -X - 0.1, 0, -Math.PI / 2); pf(X * 2 + 0.2, 0, -Z - 0.1, Math.PI);
    for (const s of [-1, 1]) { const st = mesh(new THREE.PlaneGeometry(Z * 2 + 0.2, 0.5), red, s * (X + 0.105), -1.4, 0, false); st.rotation.y = s * Math.PI / 2; low.add(st); }
    const deck = new THREE.Group(); deck.position.set(0, -0.62, Z + 0.72); deck.rotation.x = 0.42; low.add(deck);
    const dt = phy({ map: deckTex(), roughness: 0.35, clearcoat: 0.7 }); deck.add(mesh(new RoundedBoxGeometry(X * 2 + 0.2, 0.3, 1.5, 3, 0.09), [white, white, dt, white, white, white]));
    const lit = (c, x, r) => { const b = new THREE.Group(); b.position.set(x, 0.15, 0.05); b.add(cyl(r * 1.25, r * 1.3, 0.08, metal.dark, 0, 0.03, 0), cyl(r, r, 0.16, phy({ color: c, roughness: 0.18, clearcoat: 1, emissive: c, emissiveIntensity: 0.55 }), 0, 0.1, 0)); deck.add(b); return b; };
    lit(0x2f8fd0, -0.75 + 0.12, 0.2); lit(0x2f8fd0, 0.52, 0.2); this.dropLamp = lit(0xff4434, 1.8, 0.27);
    deck.add(rbox(1.15, 0.34, 0.85, metal.alu, 3.6, 0.2, 0.05, 0.05), rbox(0.09, 0.02, 0.4, metal.dark, 3.4, 0.375, 0.05, 0.01), cyl(0.12, 0.12, 0.05, metal.chrome, 3.85, 0.39, 0.05));
    // 景品取り出し口
    const out = new THREE.Group(); out.position.set(-3.1, -2.75, Z + 0.12); low.add(out);
    out.add(rbox(2.7, 2, 0.16, red, 0, 0, 0, 0.12), rbox(2.3, 1.6, 0.05, metal.dark, 0, 0, 0.08, 0.04)); this.flap = new THREE.Group(); this.flap.position.set(0, 0.72, 0.14); this.flap.add(rbox(2.16, 1.42, 0.05, phy({ color: 0xb9c6c8, transparent: true, opacity: 0.55, roughness: 0.12, clearcoat: 1 }), 0, -0.71, 0, 0.02)); out.add(this.flap); this.flapV = 0;
    low.add(mesh(new THREE.PlaneGeometry(4.6, 0.72), new THREE.MeshStandardMaterial({ map: mt, roughness: 0.4 }), 1.9, -2.7, Z + 0.112, false));

    // --- 照明 ---
    scene.add(new THREE.HemisphereLight(0xfff6ea, 0xb98476, 0.75));
    const key = this.key = new THREE.SpotLight(0xfff4e4, 330, 0, 0.72, 0.55, 2); key.position.set(0.7, 11.5, 1.2); key.target.position.set(0, 0, -0.1); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 4; key.shadow.camera.far = 14; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 5; scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xffe9d8, 0.75); fill.position.set(2.5, 5, 9); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xcfe8ff, 0.5); rim.position.set(6, 4, -5); scene.add(rim);
    for (const [x, c] of [[-3.9, 0xffb48a], [3.9, 0xffd9a0]]) { const p = new THREE.PointLight(c, 6, 8, 2); p.position.set(x, 4.4, -0.6); scene.add(p); }
  }
  setMode(hasChute) { this.chute.visible = this.floorHole.visible = hasChute; this.floorFull.visible = !hasChute; }
  bumpFlap() { this.flapV = 5; }
  /** カメラ位置から見て手前にある面を自動で消す。どの角度でも中が見えることの要 */
  updateView(cam, dt, snap) {
    const near = { front: cam.z > HZ, back: cam.z < -HZ, right: cam.x > HX, left: cam.x < -HX, top: cam.y > TOP - 0.3 };
    for (const p of this.parts) {
      const hide = p.sides.every(s => near[s]); p.fade = snap ? (hide ? 0 : 1) : THREE.MathUtils.clamp(p.fade + (hide ? -dt : dt) * 5, 0, 1);
      if (!p.mats) { p.mats = []; p.g.traverse(o => { if (o.isMesh) { const cl = m => { const c = m.clone(); p.mats.push({ m: c, o: m.opacity, t: m.transparent, w: m.depthWrite }); return c; }; if (o.material === this.marqueeMat) { o.material = cl(o.material); this.marqueeMat = o.material; } else o.material = Array.isArray(o.material) ? o.material.map(cl) : cl(o.material); } }); }
      p.g.visible = p.fade > 0.01;
      for (const q of p.mats) { const t = q.t || p.fade < 1; if (q.m.transparent !== t) { q.m.transparent = t; q.m.needsUpdate = true; } q.m.opacity = q.o * p.fade; q.m.depthWrite = q.w && p.fade === 1; }
    }
    this.t += dt;
    this.bulbs.forEach((b, i) => b.material.color.setHex((i + Math.floor(this.t * 3)) % 3 ? 0x8a5a24 : 0xfff0c0));
    this.flapV += (-Math.sin(this.flap.rotation.x) * 40 - this.flapV * 2.4) * dt; this.flap.rotation.x = THREE.MathUtils.clamp(this.flap.rotation.x + this.flapV * dt, -1.2, 0.05); if (this.flap.rotation.x >= 0.05) this.flapV *= -0.3;
  }
}
