import * as THREE from 'three';
import RAPIER from 'rapier';
import { Cabinet, buildEnvironment, metal, mesh, rbox, cyl, HX, HZ, TOP, CHUTE } from './cabinet.js';
import { Crane, REST_Y, MIN_Y } from './crane.js';
import { PRIZES, BRIDGE_DIM, makeBridgeBox, hullPoints, furMeshes } from './prizes.js';
import { canvasTex } from './textures.js';
import { audio } from './audio.js';

const $ = id => document.getElementById(id), clamp = THREE.MathUtils.clamp, yen = n => '¥' + n.toLocaleString(), V = (x, y, z) => new THREE.Vector3(x, y, z), R = (a, b) => a + Math.random() * (b - a);
const DEBUG = new URLSearchParams(location.search).get('debug'); // 開発用: shot=手動描画 / logic=描画なし

await Promise.all([RAPIER.init(), Promise.race([document.fonts.load('60px "Dela Gothic One"', '上ミノ・クレーン見習い魔法使ザクチップミルカJOUMINO'), new Promise(r => setTimeout(r, 2500))]).catch(() => {})]);
await new Promise(r => setTimeout(r, 30));

// ================= 描画 =================
const stage = $('stage'), renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(devicePixelRatio, 2); renderer.setPixelRatio(pixelRatio); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; stage.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 0.1, 90); buildEnvironment(renderer, scene);
const cabinet = new Cabinet(scene), crane = new Crane(scene); renderer.shadowMap.autoUpdate = true;

// --- カメラ: 内寸の 8 隅が必ず画面内に入る距離を画面比から逆算 ---
const FIELD = []; for (const x of [-HX, HX]) for (const y of [0, 6.5]) for (const z of [-HZ, HZ]) FIELD.push(V(x, y, z));
const VIEWS = { front: { dir: V(0, 0.13, 1), at: V(0, 3.15, 0), m: 0.9 }, side: { dir: V(1, 0.2, 0), at: V(0, 3, 0) }, diag: { dir: V(0.78, 0.72, 1), at: V(0, 2.75, 0) }, top: { dir: V(0, 1, 0.16), at: V(0, 0.6, 0), h: 3 } };
let view = 'front'; const camS = { a: V(), d: 20, at: V(), e: 0, z: 0 }; let snapView = true;
const sph = new THREE.Spherical(), camGoal = { th: 0, ph: 1, r: 20, at: V() }, camNow = { th: 0, ph: 1, r: 20, at: V() }, probe = camera.clone();
function fitView(k) {
  const v = VIEWS[k], dir = v.dir.clone().normalize(); probe.aspect = camera.aspect; probe.updateProjectionMatrix(); let lo = 5, hi = 60; const p = V();
  for (let i = 0; i < 24; i++) { const r = (lo + hi) / 2; probe.position.copy(v.at).addScaledVector(dir, r); probe.lookAt(v.at); probe.updateMatrixWorld(); const ok = FIELD.every(c => { p.copy(c); p.y = Math.min(p.y, v.h ?? 9); p.project(probe); const m = v.m ?? 0.955; return Math.abs(p.x) < m && Math.abs(p.y) < m && p.z < 1; }); ok ? hi = r : lo = r; }
  sph.setFromVector3(dir); return { th: sph.theta, ph: sph.phi, r: hi, at: v.at };
}
function setView(k) { view = k; Object.assign(camGoal, fitView(k)); document.querySelectorAll('[data-cam]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cam === k)); }
function updateCamera(dt) {
  const e = snapView ? 1 : 1 - Math.exp(-dt * 7); for (const k of ['th', 'ph', 'r']) camNow[k] += (camGoal[k] - camNow[k]) * e; camNow.at.lerp(camGoal.at, e);
  camera.position.setFromSphericalCoords(camNow.r, camNow.ph, camNow.th).add(camNow.at); camera.lookAt(camNow.at); cabinet.updateView(camera.position, dt, snapView); crane.ghost(clamp((camera.position.y - 12) / 6, 0, 1)); snapView = false;
}
function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); setView(view); snapView = true; }
new ResizeObserver(resize).observe(stage);

// ================= 物理 =================
const G_PLAY = 26; let world, dyn = [];
const fixed = (hx, hy, hz, x, y, z, o = {}) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(o.f ?? 0.7).setRestitution(o.r ?? 0.1));
function newWorld(hasChute) {
  world?.free(); world = new RAPIER.World({ x: 0, y: -G_PLAY, z: 0 }); world.timestep = 1 / 60;
  for (const s of [-1, 1]) { fixed(0.5, 8, HZ + 1, s * (HX + 0.5), 5, 0, { f: 0.2 }); fixed(HX + 1, 8, 0.5, 0, 5, s * (HZ + 0.5), { f: 0.2 }); }
  if (!hasChute) { fixed(HX, 1, HZ, 0, -1, 0); return; }
  const c = CHUTE, slab = (x0, x1, z0, z1, y1 = 0, y0 = -3, f = 0.7) => fixed((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, { f });
  slab(c.x1, HX, -HZ, HZ); slab(-HX, c.x1, -HZ, c.z0); slab(-HX, c.x1, c.z1, HZ + 0.1); const g = cabinet.guardH; slab(c.x0, c.x1, c.z0 - 0.03, c.z0 + 0.03, g, -3, 0.1); slab(c.x1 - 0.03, c.x1 + 0.03, c.z0, c.z1, g, -3, 0.1);
}
const COLL = 0x00010001;
/** 見た目(base が y=0 のモデル)を重心基準のボディに載せる */
function addBody(model, spec, x, y, z, rotY = 0) {
  const obj = new THREE.Group(), box = new THREE.Box3(); let desc; model.updateMatrixWorld(true);
  if (spec.shape === 'ball') { model.position.y -= spec.r; desc = RAPIER.ColliderDesc.ball(spec.r); }
  else if (spec.shape === 'box') { model.position.y -= spec.dim[1] / 2; const d = spec.dim.map(v => v / 2 - 0.02); desc = RAPIER.ColliderDesc.roundCuboid(...d, 0.02); }
  else { const pts = hullPoints(model); for (let i = 0; i < pts.length; i += 3) box.expandByPoint(V(pts[i], pts[i + 1], pts[i + 2])); const cy = (box.min.y + box.max.y) * 0.44; for (let i = 1; i < pts.length; i += 3) pts[i] -= cy; model.position.y -= cy; desc = RAPIER.ColliderDesc.convexHull(pts); spec = { ...spec, base: cy }; }
  obj.add(model); const base = spec.base ?? (spec.r || spec.dim[1] / 2);
  const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rotY), body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + base, z).setRotation(q).setLinearDamping(spec.ld ?? 0.15).setAngularDamping(spec.ad ?? 0.9).setCcdEnabled(true));
  const col = world.createCollider(desc.setDensity(1).setFriction(spec.fr ?? (spec.soft ? 0.95 : 0.55)).setRestitution(spec.re ?? (spec.soft ? 0.08 : 0.15)), body);
  prizeRoot.add(obj); const t = { ...spec, obj, body, col, base, taken: false, home: V(x, y + base, z), p: V(x, y + base, z), q: q.clone(), pp: V(x, y + base, z), pq: q.clone(), vy: 0 }; dyn.push(t); return t;
}
function removeBody(t) { world.removeRigidBody(t.body); t.body = null; prizeRoot.remove(t.obj); dyn = dyn.filter(d => d !== t); }

// ================= ゲーム状態 =================
const MODES = {
  normal: { label: '通常クレーン', chute: true, desc: '景品をつかんで、左手前の落とし口へ運ぼう。' },
  ball: { label: 'ボール穴落とし', chute: false, desc: 'ボールをつかむと右の台へ運ぶよ。金色の穴に落ちれば獲得。' },
  takoyaki: { label: 'たこ焼き', chute: false, desc: '玉をすくって、金色の当たり穴に入れよう。' },
  bridge: { label: '橋渡し', chute: false, desc: '2本の棒に乗った箱をずらして、すき間から落とそう。' },
};
let mode = 'normal', prizeRoot = new THREE.Group(), deco = new THREE.Group(), targets = [], spent = 0, won = [], spentByMode = {}, busy = false, holes = [], modePrize = null, bridge = null, hold = null, guide = null, pushing = false, startPos = V();
scene.add(prizeRoot, deco);
const LIM = { x: 3.31, z0: -2, z1: 2.03 };
const setMsg = t => { $('msg').textContent = t; };
const updateStats = () => { $('spent').textContent = yen(spent); $('won').textContent = won.length + '個'; };
const showInfo = t => { $('prizeInfo').textContent = t; };

function plate(x0, x1, z0, z1, y, list, mat, thick = 0.12, wallMat) {
  const s = new THREE.Shape([[x0, -z0], [x1, -z0], [x1, -z1], [x0, -z1]].map(p => new THREE.Vector2(...p))); for (const h of list) { const p = new THREE.Path(); p.absarc(h.x, -h.z, h.r, 0, Math.PI * 2, true); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2).translate(0, y - thick, 0); deco.add(mesh(g, mat));
  const p = g.attributes.position, idx = new Uint32Array(p.count).map((_, i) => i); world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(p.array), idx).setRestitution(0.62).setFriction(0.35));
  const pw = (w, d, x, z) => deco.add(mesh(new THREE.BoxGeometry(w, y - 0.02, d), wallMat, x, (y - 0.02) / 2, z)); pw(x1 - x0, 0.06, (x0 + x1) / 2, z0 + 0.03); pw(x1 - x0, 0.06, (x0 + x1) / 2, z1 - 0.03); pw(0.06, z1 - z0, x0 + 0.03, (z0 + z1) / 2); pw(0.06, z1 - z0, x1 - 0.03, (z0 + z1) / 2);
}
const fenceM = new THREE.MeshPhysicalMaterial({ color: 0xffe9e0, transparent: true, opacity: 0.18, roughness: 0.05, clearcoat: 1, depthWrite: false }), fenceE = new THREE.MeshStandardMaterial({ color: 0xffb7a8, emissive: 0xff6b52, emissiveIntensity: 0.3 });
function fence(w, h, d, x, y, z) { deco.add(mesh(new THREE.BoxGeometry(w, h, d), fenceM, x, y + h / 2, z, false), mesh(new THREE.BoxGeometry(w + 0.01, 0.035, d + 0.01), fenceE, x, y + h, z, false)); fixed(w / 2, h / 2 + 1, d / 2, x, y + h / 2 + 1, z, { f: 0.1, r: 0.3 }); }
const ballGeo = new THREE.SphereGeometry(0.27, 28, 20), BALL = { name: 'ボール', price: 0, weight: 0.25, size: 0.55, kind: 'ball', shape: 'ball', r: 0.27, fr: 0.3, ld: 0.25, ad: 0.8 };
function seamTex() { return canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8463a'; x.save(); x.translate(64, 64); x.beginPath(); x.arc(0, 0, 13, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '900 17px sans-serif'; x.textAlign = 'center'; x.fillText('玉', 0, 6); x.restore(); x.fillStyle = 'rgba(0,0,0,.10)'; x.fillRect(0, 63, w, 2); }); }
let ballMats = {};
function ballMat(kind, i) { return ballMats[kind + i] ??= kind === 'ball' ? new THREE.MeshPhysicalMaterial({ color: [0xd8392e, 0xf0b02c, 0x2a8fbd, 0xf5efe4, 0x3b9a68][i], roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 }) : new THREE.MeshPhysicalMaterial({ map: ballMat.t ??= seamTex(), color: [0xffffff, 0xffb35c][i % 2], roughness: 0.45, sheen: 0.4 }); }

function setup() {
  hold = guide = bridge = null; targets = []; holes = []; dyn = []; scene.remove(prizeRoot); prizeRoot = new THREE.Group(); scene.add(prizeRoot); deco.clear();
  const M = MODES[mode]; cabinet.setMode(M.chute); newWorld(M.chute); crane.pos.set(0, REST_Y, 0); crane.prev.copy(crane.pos); crane.setOpenAll(1); modePrize = null;
  if (mode === 'normal') {
    const lay = [[2, 2.45, -1.75, -0.35], [0, -2.5, -1.45, 0.35], [6, -0.15, -1.75, 0.05], [5, 1.15, -1.0, -0.15], [1, -1.0, 0.2, 0.3], [4, 0.75, 1.35, -0.15], [3, -1.25, 1.95, 0.8], [7, 2.65, 0.95, -0.3], [8, 2.2, 2.35, 0]];
    for (const [i, x, z, r] of lay) targets.push(addBody(PRIZES[i].make(), { ...PRIZES[i], kind: 'prize' }, x, 0.03, z, r)); showInfo(M.desc + ' 想定販売価格は獲得時に表示。');
  } else if (mode === 'bridge') {
    const p = modePrize = PRIZES[2], Y = 2.3; // 棒の上面の高さ
    for (const z of [-0.88, 0.88]) { const b = cyl(0.085, 0.085, HX * 2 - 0.1, metal.chrome, 0, Y - 0.085, z); b.rotation.z = Math.PI / 2; deco.add(b); const rb = cyl(0.093, 0.093, 4.4, new THREE.MeshStandardMaterial({ color: 0xe06a2c, roughness: 0.85 }), 0, Y - 0.085, z); rb.rotation.z = Math.PI / 2; deco.add(rb);
      world.createCollider(RAPIER.ColliderDesc.capsule(HX, 0.09).setRotation(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2)).setTranslation(0, Y - 0.09, z).setFriction(0.62));
      for (const s of [-1, 1]) { const e = cyl(0.2, 0.2, 0.12, metal.alu, s * (HX - 0.07), Y - 0.085, z); e.rotation.z = Math.PI / 2; deco.add(e); } }
    // 棒の下は手前へ傾いた景品シュート
    const sl = mesh(new THREE.BoxGeometry(HX * 2 - 0.1, 0.06, HZ * 2), new THREE.MeshPhysicalMaterial({ color: 0xf6d9c4, roughness: 0.4, clearcoat: 0.6 }), 0, 0.42, -0.1, false); sl.rotation.x = 0.12; deco.add(sl);
    world.createCollider(RAPIER.ColliderDesc.cuboid(HX, 0.03, HZ).setTranslation(0, 0.42, -0.1).setRotation(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.12)).setFriction(0.4)); spawnBridge(); infoPrize();
  } else {
    const tako = mode === 'takoyaki', y = 0.66, x0 = 0.25, x1 = HX - 0.02, z0 = -1.15, z1 = HZ - 0.03; modePrize = PRIZES[tako ? 0 : 2];
    if (tako) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) holes.push({ x: 0.9 + c * 0.97, z: -0.35 + r * 1.2, r: 0.345, win: r === 1 && c === 2, filled: false }); else holes.push({ x: 2.35, z: 1.1, r: 0.62, win: true });
    const iron = new THREE.MeshStandardMaterial({ color: tako ? 0x3a3634 : 0xf4ead8, metalness: tako ? 0.55 : 0, roughness: tako ? 0.5 : 0.35 });
    plate(x0, x1, z0, z1, y, holes, iron, 0.14, new THREE.MeshStandardMaterial({ color: tako ? 0xb5402f : 0xe0392c, roughness: 0.45, side: THREE.DoubleSide }));
    for (const h of holes) { const m = h.win ? metal.gold : new THREE.MeshStandardMaterial({ color: 0x25211f, metalness: 0.6, roughness: 0.45 });
      const ring = mesh(new THREE.TorusGeometry(h.r + 0.02, h.win ? 0.05 : 0.028, 12, 44), m, h.x, y, h.z); ring.rotation.x = Math.PI / 2; deco.add(ring);
      deco.add(mesh(new THREE.CylinderGeometry(h.r, h.r * (tako ? 0.55 : 1), tako ? 0.44 : 0.62, 32, 1, true), new THREE.MeshStandardMaterial({ color: h.win ? 0xc98a22 : 0x1d1a19, roughness: 0.6, metalness: 0.5, side: THREE.BackSide }), h.x, tako ? 0.42 : 0.33, h.z, false), mesh(new THREE.CircleGeometry(h.r * (tako ? 0.6 : 1), 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: h.win ? 0xe5a42c : 0x1a1716, roughness: 0.6 }), h.x, tako ? 0.21 : 0.02, h.z, false)); }
    if (tako) fixed((x1 - x0) / 2, 0.1, (z1 - z0) / 2, (x0 + x1) / 2, 0.1, (z0 + z1) / 2, { r: 0.1 });
    const wh = holes.find(h => h.win), lab = mesh(new THREE.PlaneGeometry(0.72, 0.27).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvasTex(256, 96, (x, w, h) => { x.fillStyle = '#e8463a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ffe08a'; x.lineWidth = 8; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = '#fff'; x.font = '900 52px "Noto Sans JP","Hiragino Sans",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('当たり', w / 2, h / 2 + 3); }), roughness: 0.5 }), wh.x, y + 0.008, wh.z + (tako ? 0.6 : 0.92), false); deco.add(lab);
    fence(0.05, 0.75, z1 - z0, x0 - 0.02, y - 0.1, (z0 + z1) / 2); fence(x1 - x0, 0.75, 0.05, (x0 + x1) / 2, y - 0.1, z0 - 0.02); fence(0.05, 1.3, z0 + HZ, x0 - 0.02, 0, (z0 - HZ) / 2);
    const px = 2.4, pz = -2.2; deco.add(cyl(0.95, 1.02, 0.55, new THREE.MeshPhysicalMaterial({ color: 0xe0392c, roughness: 0.3, clearcoat: 1 }), px, 0.28, pz, 56)); const tr = mesh(new THREE.TorusGeometry(0.95, 0.035, 10, 56), metal.gold, px, 0.555, pz); tr.rotation.x = Math.PI / 2; deco.add(tr); const pm = modePrize.make(); pm.position.set(px, 0.57, pz); pm.rotation.y = -0.15; deco.add(pm);
    const n = 40; for (let i = 0; i < n; i++) { const m = mesh(ballGeo, ballMat(mode, i % 5), 0, 0.27, 0), g = new THREE.Group(); g.add(m); m.rotation.set(R(0, 6), R(0, 6), 0); const l = Math.floor(i / 35); targets.push(addBody(g, BALL, -4 + (i % 7) * 0.62 + R(-0.02, 0.02) + l * 0.2, 0.05 + l * 0.7, -2.6 + Math.floor((i % 35) / 7) * 1.15 + R(-0.2, 0.2))); } infoPrize();
  }
  for (let i = 0; i < 100; i++) world.step(); readBodies(); readBodies(); for (const t of dyn) { t.obj.position.copy(t.p); t.obj.quaternion.copy(t.q); } setMsg('1回¥100。アームを動かして「つかむ」を押してね。'); acc = 0;
}
const infoPrize = () => showInfo(`景品：${modePrize.name}（想定販売価格 ${yen(modePrize.price)}） ${MODES[mode].desc}`);
function spawnBridge() { const m = makeBridgeBox(), h = new THREE.Group(); m.rotation.x = -Math.PI / 2; m.position.set(0, BRIDGE_DIM[2] / 2, BRIDGE_DIM[1] / 2); h.add(m); const t = addBody(h, { ...PRIZES[2], kind: 'bridge', shape: 'box', dim: [BRIDGE_DIM[0], BRIDGE_DIM[2], BRIDGE_DIM[1]], fr: 0.5 }, R(-0.5, 0.5), 2.32, R(-0.06, 0.06), R(-0.05, 0.05)); t.size = 1.5; targets = [t]; bridge = { t }; }

// ================= ループ・補間 =================
const tweens = new Set(); let acc = 0; const ease = k => k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
const tween = (dur, fn, e = ease) => new Promise(res => tweens.add({ t: 0, dur: Math.max(0.001, dur), fn, e, res }));
const wait = s => tween(s, () => {});
const until = (cond, max) => new Promise(res => tweens.add({ t: 0, dur: max, cond, fn() {}, e: k => k, res }));
const smooth = k => k * k * k * (k * (k * 6 - 15) + 10);
const moveClaw = (x, y, z, dur) => { const s = crane.pos.clone(), e = V(x, y, z); return tween(dur, k => crane.pos.lerpVectors(s, e, k), smooth); };
const openClaw = (v = 1, dur = 0.35) => { const s = [...crane.open]; return tween(dur, k => { crane.open = s.map(o => o + (v - o) * k); }); };
const ray = (x, z, y = crane.pos.y - 0.2) => { const h = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 9, true); return h ? y - h.timeOfImpact : 0; };

const _p = V(), _q = new THREE.Quaternion(), _e = V(), _d = new THREE.Quaternion();
function stepPhysics(dt) {
  crane.sync(dt);
  if (pushing) for (const t of dyn) { // 下降中・閉じ中の爪が隣の景品を押しのける
    if (!t.body || (hold && hold.t === t)) continue; for (let i = 0; i < 3; i++) for (const k of [1, 0.6]) { crane.fingerPoint(i, k, undefined, _p); if (t.col.containsPoint(_p)) { const c = t.body.translation(), m = t.body.mass(), dx = c.x - _p.x, dz = c.z - _p.z, l = Math.hypot(dx, dz) || 1; t.body.applyImpulseAtPoint({ x: dx / l * m * 0.32, y: 0, z: dz / l * m * 0.32 }, _p, true); } }
  }
  if (hold) { // 保持中: 掴んだ瞬間の相対姿勢をバネ的に追従 → 揺れ・傾き・滑りが自然に出る
    const { t, off, rot } = hold; hold.sink += hold.sinkV * dt; hold.tilt += hold.tiltV * dt; hold.seat = Math.min(1, hold.seat + dt * 1.8);
    _p.copy(off); _p.x *= 1 - hold.seat * 0.55; _p.z *= 1 - hold.seat * 0.55; _p.y -= hold.sink; _p.applyMatrix4(crane.claw.matrixWorld); const b = t.body, c = b.translation(), k = 22;
    _e.set(_p.x - c.x, _p.y - c.y, _p.z - c.z).multiplyScalar(k).clampLength(0, 14); b.setLinvel(_e, true);
    _q.copy(crane.claw.quaternion).multiply(_d.setFromAxisAngle(hold.axis, hold.tilt * hold.seat)).multiply(rot); const r = b.rotation(); _d.set(-r.x, -r.y, -r.z, r.w).premultiply(_q); if (_d.w < 0) _d.set(-_d.x, -_d.y, -_d.z, -_d.w); b.setAngvel({ x: _d.x * 22, y: _d.y * 22, z: _d.z * 22 }, true);
  }
  if (guide?.t.body) { const { t, x, z, k } = guide, c = t.body.translation(), v = t.body.linvel(); t.body.setLinvel({ x: v.x + ((x - c.x) * k - v.x) * 0.16, y: v.y, z: v.z + ((z - c.z) * k - v.z) * 0.16 }, true); }
  world.step();
}
function readBodies() {
  for (const t of dyn) { t.pp.copy(t.p); t.pq.copy(t.q); const c = t.body.translation(), r = t.body.rotation(); t.p.set(c.x, c.y, c.z); t.q.set(r.x, r.y, r.z, r.w);
    const vy = t.body.linvel().y; if (t.vy < -3.2 && vy > t.vy + 2.6 && !t.quiet) { audio.play(t.kind === 'ball' ? 'bounce' : 'thud'); } t.vy = vy; }
  for (const t of [...dyn]) {
    if (mode === 'normal' && !t.taken && t.p.y < -0.95) { t.taken = true; cabinet.bumpFlap(); if (hold?.t === t) hold = null; if (guide?.t === t) guide = null; removeBody(t); winPrize(t); }
    else if (t.p.y < -4 || Math.abs(t.p.x) > HX + 1 || Math.abs(t.p.z) > HZ + 1 || t.p.y > 12) { t.body.setTranslation(t.home, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
  }
}
const held = new Set(), vel = { x: 0, z: 0 };
function tick(dt) {
  for (const w of [...tweens]) { w.t += dt; const k = Math.min(1, w.t / w.dur); w.fn(w.e(k), k); if (k >= 1 || w.cond?.()) { tweens.delete(w); w.res(); } }
  if (!busy) { const g = (a, b) => (held.has(a) ? 1 : 0) - (held.has(b) ? 1 : 0), a = 1 - Math.exp(-dt * 11); vel.x += (g('right', 'left') * 2.6 - vel.x) * a; vel.z += (g('front', 'back') * 2.6 - vel.z) * a; crane.pos.x = clamp(crane.pos.x + vel.x * dt, -LIM.x, LIM.x); crane.pos.z = clamp(crane.pos.z + vel.z * dt, LIM.z0, LIM.z1); } else vel.x = vel.z = 0;
  acc += dt; let n = 0; const h = 1 / 60; while (acc >= h && n++ < 5) { stepPhysics(h); readBodies(); acc -= h; } if (n >= 5) acc = 0;
  const f = acc / h; for (const t of dyn) { t.obj.position.lerpVectors(t.pp, t.p, f); t.obj.quaternion.slerpQuaternions(t.pq, t.q, f); }
  audio.motor(crane.speed > 0.15 ? crane.speed : 0);
}

// ================= 1プレイ =================
// Internal power model. Deliberately never rendered in the UI.
function powerParams() { const invested = spentByMode[mode] || 0, boost = Math.min(0.62, invested / 900); return { grip: 0.34 + boost, lift: 0.38 + boost * 0.9, move: 0.42 + boost * 0.85 }; }
function nearestTarget() { let best = null, bd = 1e9; for (const t of targets) { if (t.taken || !t.body) continue; const d = Math.hypot(t.p.x - crane.pos.x, t.p.z - crane.pos.z); if (d < bd) { bd = d; best = t; } } return { best, bd }; }
/** 爪を 1 本ずつ、景品の表面に当たって少し食い込むまで閉じる */
async function closeOn(t, dur = 0.55) {
  const s = [...crane.open], stop = [false, false, false], bite = t?.soft ? 0.055 : 0.012;
  await tween(dur, k => { for (let i = 0; i < 3; i++) { if (stop[i]) continue; const o = s[i] * (1 - k); if (t?.body && [1, 0.6, 0].some(q => t.col.containsPoint(crane.fingerPoint(i, q, o, _p)))) { stop[i] = true; crane.open[i] = Math.max(0, o - bite); } else crane.open[i] = o; } }, k => k); audio.play('clamp');
}
function attach(t) { const inv = crane.claw.matrixWorld.clone().invert(), off = t.p.clone().applyMatrix4(inv), rot = crane.claw.quaternion.clone().invert().multiply(t.q); const ax = V(-off.z, 0, off.x); if (ax.length() < 0.05) ax.set(R(-1, 1), 0, R(-1, 1)); hold = { t, off, rot, sink: 0, sinkV: 0, tilt: 0, tiltV: 0, seat: 0, axis: ax.normalize() }; t.quiet = true; }
function detach() { if (!hold) return null; const t = hold.t; hold = null; t.quiet = false; t.vy = 0; if (t.body) t.body.setAngvel({ x: R(-0.8, 0.8), y: R(-0.8, 0.8), z: R(-0.8, 0.8) }, true); return t; }
/** 爪からずるっと抜けて落ちる */
async function slip() { if (!hold) return; hold.sinkV = 0.75; hold.tiltV = R(0.7, 1.3); audio.play('slip'); const s = [...crane.open]; await tween(0.42, k => { crane.open = s.map((o, i) => o + k * (i === 1 ? 0.22 : 0.1)); }, k => k); detach(); }
const settled = t => !t.body || (Math.hypot(...Object.values(t.body.linvel())) < 0.08 && Math.hypot(...Object.values(t.body.angvel())) < 0.12);

async function winPrize(p) {
  won.push({ name: p.name, price: p.price, img: thumb(p) }); updateStats(); audio.play('win'); burst(); toast(p); setMsg(`獲得！ ${p.name}（想定販売価格 ${yen(p.price)}）`);
  if (mode === 'normal' && targets.every(t => t.taken)) setTimeout(() => setMsg('景品を全部取った！「終了・結果」を見てみよう。'), 1800);
}
function dropHeight(t) { let y = MIN_Y; const { x, z } = crane.pos; for (const [a, b] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) y = Math.max(y, ray(x + a, z + b) + 0.4); return Math.min(y, REST_Y); }

async function play() {
  if (busy || $('result').open) return; busy = true; lockUI(true); audio.unlock(); audio.play('coin'); cabinet.dropLamp && (lampT = 1);
  spent += 100; spentByMode[mode] = (spentByMode[mode] || 0) + 100; updateStats(); const sx = crane.pos.x, sz = crane.pos.z, gen = world; startPos.copy(crane.pos);
  try {
    if (mode === 'bridge') { await playBridge(sx, sz); return; }
    if (!nearestTarget().best) { setMsg('取るものが残っていないよ。「最初から」で並べ直せます。'); return; }
    setMsg('アーム下降中…'); const y = dropHeight(); pushing = true; await moveClaw(sx, y, sz, 0.35 + (REST_Y - y) / 3.4); pushing = false; await wait(0.12);
    const { best: t, bd } = nearestTarget(); if (!t) return; const near = bd <= t.size; await closeOn(near ? t : null);
    const p = powerParams(), align = clamp(1 - bd / (t.size * 0.95), 0, 1), gripChance = clamp(p.grip * align - (t.weight - 0.6) * 0.18, 0, 0.97); await wait(0.18);
    if (Math.random() > gripChance) {
      if (near && t.body) { // 少し持ち上がってから滑り落ちる
        attach(t); const up = 0.15 + align * R(0.25, 1.1), m = moveClaw(sx, Math.min(REST_Y, y + up), sz, 0.3 + up * 0.55); await m; await slip(); setMsg('つかんだけど、力が足りずに滑った…');
      } else { pushing = true; await wait(0.1); pushing = false; setMsg('位置がずれていて、つかみ損ねた。重心の真上を狙おう。'); }
      const m = moveClaw(sx, REST_Y, sz, 0.9); openClaw(1, 0.5); await m; return;
    }
    attach(t); setMsg('つかんだ！ そのまま…'); if (gen !== world) return;
    const holdOK = Math.random() <= clamp(p.move - (t.weight - 0.6) * 0.28, 0.08, 0.97), inLift = !holdOK && Math.random() < 0.5 - (p.lift - p.move) * 0.5;
    if (inLift) { const m = moveClaw(sx, REST_Y, sz, 1.25 + (REST_Y - y) * 0.12); await wait(R(0.5, 1)); await slip(); setMsg('あっ、持ち上げ中に滑り落ちた…'); await m; await openClaw(); return; }
    await moveClaw(sx, REST_Y, sz, 1.0 + (REST_Y - y) * 0.14); await wait(0.15);
    let dest; const o = hold.off;
    if (mode === 'normal') dest = { x: CHUTE.cx - o.x * 0.45, z: CHUTE.cz - o.z * 0.45 };
    else if (mode === 'ball') dest = { x: holes[0].x, z: holes[0].z };
    else dest = { x: clamp(1 + (sx + LIM.x) / (LIM.x) * 2.6, 1, 3.3), z: clamp(sz + 0.75, -0.2, 2) }; // 掴んだ位置で放す位置が変わる
    const dist = Math.hypot(dest.x - sx, dest.z - sz), dur = 0.7 + dist * 0.26, mv = moveClaw(dest.x, REST_Y, dest.z, dur);
    if (!holdOK) { await wait(dur * R(0.25, 0.6)); await slip(); setMsg('あっ、運搬中に滑り落ちた…'); await mv; await openClaw(); return; }
    await mv; await wait(0.35);
    if (mode === 'normal') { crane.pos.y = REST_Y; await moveClaw(dest.x, 3.7, dest.z, 0.55); guide = { t, x: CHUTE.cx, z: CHUTE.cz, k: 5 }; detach(); await openClaw(1, 0.22); await until(() => t.taken, 1.6);
      if (!t.taken && t.body) { t.col.setSensor(true); await until(() => t.taken, 1.5); } guide = null; await moveClaw(dest.x, REST_Y, dest.z, 0.5); await wait(0.4); return; }
    await moveClaw(dest.x, 3.3, dest.z, 0.6);
    if (mode === 'ball') { const h = holes[0]; guide = { t, x: h.x, z: h.z, k: 4 }; detach(); await openClaw(1, 0.22); await until(() => t.p.y < 0.45, 2.5); guide = null; if (t.p.y >= 0.45) t.body?.setTranslation({ x: h.x, y: 0.4, z: h.z }, true); t.taken = true; await winPrize(modePrize); await moveClaw(dest.x, REST_Y, dest.z, 0.6); await wait(1); returnBall(t); return; }
    // たこ焼き: 跳ねて転がり、空いている穴に落ち着くまで待つ
    detach(); t.body.setRotation(t.q, true); t.body.setLinvel({ x: R(-1.3, 1.3), y: 0, z: R(-1.3, 1.3) }, true); await openClaw(1, 0.2); const back = moveClaw(dest.x, REST_Y, dest.z, 0.6);
    const inHole = () => t.p.y < 0.6 && holes.find(h => !h.filled && Math.hypot(h.x - t.p.x, h.z - t.p.z) < h.r * 0.75); await until(inHole, 3.2); let h = inHole();
    if (!h && t.p.x > 0.2) { const c = holes.filter(q => !q.filled).sort((a, b) => Math.hypot(a.x - t.p.x, a.z - t.p.z) - Math.hypot(b.x - t.p.x, b.z - t.p.z))[0]; if (c) { guide = { t, x: c.x, z: c.z, k: 3 }; await until(inHole, 2.5); guide = null; if (!inHole()) t.body.setTranslation({ x: c.x, y: 0.5, z: c.z }, true); h = c; } }
    await back; if (!h) { setMsg('玉がトレイに戻ってしまった…'); return; }
    h.filled = true; t.taken = true; await wait(0.35); if (h.win) { await winPrize(modePrize); await wait(2.4); if (gen === world) { setup(); setMsg('当たり！ 玉を並べ直しました。もう一度どうぞ。'); } } else setMsg('当たり穴じゃなかった…玉はそのまま残るよ。');
  } catch (e) { console.error(e); setMsg('アームが止まりました。もう一度「つかむ」を押してください。'); }
  finally { hold = guide = null; pushing = false; if (crane.pos.y < REST_Y - 0.01) await moveClaw(crane.pos.x, REST_Y, crane.pos.z, 0.5); if (crane.open.some(o => o < 0.99)) await openClaw(1, 0.2); busy = false; lockUI(false); }
}
function returnBall(t) { if (!t.body) return; t.taken = false; t.body.setTranslation({ x: R(-3.6, -0.8), y: 2.5, z: R(-2, 2) }, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }

async function playBridge(sx, sz) {
  const { t } = bridge, y = Math.max(dropHeight(), 3.3); setMsg('アーム下降中…'); pushing = false; await moveClaw(sx, y, sz, 0.35 + (REST_Y - y) / 3); const p = powerParams();
  // 爪が箱のどこに掛かるか: 箱ローカルでの最寄り点までの距離で判定
  const loc = V(sx, t.p.y, sz).sub(t.p).applyQuaternion(t.q.clone().invert()), hx = BRIDGE_DIM[0] / 2, hz = BRIDGE_DIM[1] / 2, dx = Math.max(0, Math.abs(loc.x) - hx), dz = Math.max(0, Math.abs(loc.z) - hz), miss = Math.hypot(dx, dz), align = clamp(1 - miss / 1.1, 0, 1); await closeOn(align > 0 ? t : null, 0.5);
  if (align > 0.05) {
    const push = (0.10 + p.grip * 0.22) * (0.35 + align) * (Math.random() < 0.18 ? 0.35 : 1), end = clamp(loc.z / hz, -1, 1), sideX = clamp(loc.x / hx, -1, 1), dirZ = Math.abs(end) < 0.12 ? (Math.random() < 0.5 ? -1 : 1) * 0.35 : -Math.sign(end) * (0.45 + Math.abs(end) * 0.55);
    const p0 = t.p.clone(), q0 = t.q.clone(), yaw = -sideX * Math.sign(end || 1) * push * 0.75, lift = 0.1 + Math.abs(end) * 0.2 * (0.5 + p.lift), ax = V(1, 0, 0).applyQuaternion(q0).setY(0).normalize(), fz = V(0, 0, 1).applyQuaternion(q0).setY(0).normalize(), axis = V(0, 1, 0), tgt = V(), qt = new THREE.Quaternion(), Tm = 0.75;
    const drive = k => { if (!t.body) return; const up = Math.sin(Math.min(1, k * 1.25) * Math.PI) * lift; tgt.copy(p0).addScaledVector(fz, dirZ * push * 0.72 * k).addScaledVector(ax, -sideX * push * 0.35 * k); tgt.y += up * 0.62; qt.copy(q0).premultiply(_d.setFromAxisAngle(ax, -Math.sign(end || 1) * up * 0.5)).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, yaw * k)); const c = t.body.translation(), r = t.body.rotation(); t.body.setLinvel({ x: (tgt.x - c.x) * 20, y: (tgt.y - c.y) * 20, z: (tgt.z - c.z) * 20 }, true); _d.set(-r.x, -r.y, -r.z, r.w).premultiply(qt); if (_d.w < 0) _d.set(-_d.x, -_d.y, -_d.z, -_d.w); t.body.setAngvel({ x: _d.x * 30, y: _d.y * 30, z: _d.z * 30 }, true); };
    const cy = crane.pos.y; await tween(Tm, k => { drive(k); crane.pos.y = cy + Math.sin(Math.min(1, k * 1.25) * Math.PI) * lift * 0.9; }, k => k); audio.play('tick');
  } else await wait(0.2);
  const m = moveClaw(sx, REST_Y, sz, 1); openClaw(1, 0.45); await m; await until(() => settled(t) || t.p.y < 1.2, 2.2);
  if (t.p.y < 2) { setMsg('箱が棒の間から落ちた！'); await until(() => settled(t), 1.2); t.taken = true; cabinet.bumpFlap(); await winPrize(modePrize); await wait(2); removeBody(t); spawnBridge(); }
  else setMsg(align < 0.25 ? '爪が箱にあまり掛からなかった。箱の端を狙おう。' : '少しずれた。同じ端を持ち上げ続けると、反対側へずれていくよ。');
}

// ================= 演出 =================
let lampT = 0; const bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.2), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4 }), 90), bitS = []; bits.visible = false; bits.frustumCulled = false; scene.add(bits); let bitT = 0;
function burst() { const c = new THREE.Color(); for (let i = 0; i < 90; i++) { bitS[i] = { p: V(R(-3.8, 3.8), R(5.6, 6.6), R(-2.4, 2.4)), v: V(R(-0.6, 0.6), R(-1.4, 0.6), R(-0.6, 0.6)), r: R(0, 6), s: R(3, 9) }; bits.setColorAt(i, c.setHex([0xe8463a, 0xf6b92f, 0x2ba6a4, 0xfff4df][i % 4])); } bits.instanceColor.needsUpdate = true; bitT = 3.4; bits.visible = true; }
const dummy = new THREE.Object3D();
function fx(dt, now) {
  if (bitT > 0) { bitT -= dt; bitS.forEach((b, i) => { b.v.y += (-1.9 - b.v.y) * dt * 1.4; b.p.addScaledVector(b.v, dt); b.p.x += Math.sin(now * 3 + i) * dt * 0.5; b.r += b.s * dt; dummy.position.copy(b.p); dummy.rotation.set(b.r, b.r * 0.6, i); dummy.scale.setScalar(clamp(bitT, 0, 1) * (b.p.y < 0 ? 0 : 1)); dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix); }); bits.instanceMatrix.needsUpdate = true; if (bitT <= 0) bits.visible = false; }
  const pulse = busy ? 0.15 : 0.55 + Math.sin(now * 5) * 0.35; cabinet.dropLamp.children[1].material.emissiveIntensity = pulse; crane.ledM.color.setHex(busy ? 0xff6a4a : 0xffd27a); cabinet.marqueeMat.emissiveIntensity = bitT > 0 ? 0.75 + Math.sin(now * 18) * 0.35 : 0.55;
}
const TS = new THREE.Scene(); TS.environment = scene.environment; TS.environmentIntensity = 0.7; TS.background = new THREE.Color(0xf7ead9); { const l = new THREE.DirectionalLight(0xffffff, 2); l.position.set(2, 4, 4); TS.add(l, new THREE.HemisphereLight(0xffffff, 0xd8b8a0, 1)); } const TC = new THREE.PerspectiveCamera(26, 1, 0.1, 30); TC.position.set(1.3, 2, 5.2); TC.lookAt(0, 0.85, 0);
const thumbs = {};
function thumb(p) { // 獲得品のサムネイルを実モデルから撮影
  const src = PRIZES.find(q => q.name === p.name); if (thumbs[p.name]) return thumbs[p.name]; if (DEBUG === 'logic') return ''; const m = src.make(); TS.add(m); const s = 160, c = document.createElement('canvas'); c.width = c.height = s; const el = renderer.domElement, H = renderer.getPixelRatio();
  renderer.setViewport(0, 0, s / H, s / H); renderer.setScissor(0, 0, s / H, s / H); renderer.setScissorTest(true); renderer.render(TS, TC); c.getContext('2d').drawImage(el, 0, el.height - s, s, s, 0, 0, s, s); renderer.setScissorTest(false); renderer.setViewport(0, 0, el.width / H, el.height / H); TS.remove(m); renderer.render(scene, camera); return thumbs[p.name] = c.toDataURL('image/png');
}
let toastTimer; function toast(p) { $('toastImg').src = won.at(-1).img; $('toastName').textContent = p.name; $('toastPrice').textContent = yen(p.price); $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2800); }

// ================= 操作 =================
function lockUI(v) { $('drop').disabled = v; $('reset').disabled = v; $('end').disabled = v; document.querySelectorAll('#modes button').forEach(b => { b.disabled = v; }); if (v) held.clear(); $('controls').classList.toggle('busy', v); }
document.querySelectorAll('[data-move]').forEach(b => { const off = () => { held.delete(b.dataset.move); b.classList.remove('down'); }; b.addEventListener('pointerdown', e => { e.preventDefault(); audio.unlock(); b.setPointerCapture(e.pointerId); if (!busy) { held.add(b.dataset.move); b.classList.add('down'); } }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, off); b.addEventListener('contextmenu', e => e.preventDefault()); });
const keys = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'back', ArrowDown: 'front' };
addEventListener('keydown', e => { if ($('result').open) return; if (keys[e.key]) { e.preventDefault(); if (!busy) held.add(keys[e.key]); } if (e.code === 'Space' && !e.repeat && !e.target.closest?.('button')) { e.preventDefault(); play(); } });
addEventListener('keyup', e => { if (keys[e.key]) held.delete(keys[e.key]); }); addEventListener('blur', () => held.clear());
$('drop').addEventListener('click', play);
Object.entries(MODES).forEach(([k, v]) => { const b = document.createElement('button'); b.textContent = v.label; b.setAttribute('aria-pressed', k === mode); b.onclick = () => { if (busy || k === mode) return; mode = k; document.querySelectorAll('#modes button').forEach(x => x.setAttribute('aria-pressed', x === b)); setup(); }; $('modes').append(b); });
document.querySelectorAll('[data-cam]').forEach(b => { b.onclick = () => setView(b.dataset.cam); });
$('sound').onclick = () => { audio.unlock(); const v = audio.toggle(); $('sound').setAttribute('aria-pressed', v); $('sound').textContent = v ? '音 ON' : '音 OFF'; };
function resetAll() { if (busy) return; spent = 0; won = []; spentByMode = {}; updateStats(); setup(); }
$('reset').onclick = resetAll;
$('end').onclick = () => {
  if (busy) return; const total = won.reduce((s, p) => s + p.price, 0), diff = total - spent, mx = Math.max(total, spent, 1);
  $('rSpent').textContent = yen(spent); $('rTotal').textContent = yen(total); $('bSpent').style.width = spent / mx * 100 + '%'; $('bTotal').style.width = total / mx * 100 + '%';
  $('rDiff').textContent = !spent ? 'まだプレイしていません。' : diff > 0 ? `${yen(diff)} お得に取れた！` : diff === 0 ? '投入金額と景品の価格がぴったり同じ。' : `投入金額が ${yen(-diff)} 上回りました。`; $('rDiff').className = diff > 0 ? 'plus' : 'minus'; $('rCount').textContent = `獲得景品 ${won.length}個`;
  $('rList').replaceChildren(...won.map(p => { const li = document.createElement('li'), im = new Image(), n = document.createElement('span'), y = document.createElement('b'); im.src = p.img; im.alt = ''; n.textContent = p.name; y.textContent = yen(p.price); li.append(im, n, y); return li; })); $('result').showModal();
};
$('again').onclick = () => { $('result').close(); resetAll(); }; $('back').onclick = () => $('result').close();

// ================= 起動 =================
let last = performance.now(), slow = 0, frames = 0, manual = !!DEBUG;
function render(dt, now) { updateCamera(dt); fx(dt, now); renderer.render(scene, camera); }
function quality(ms) { // 重い端末では段階的に負荷を下げる
  frames++; if (frames < 40) return; slow = slow * 0.95 + (ms > 26 ? 1 : 0) * 0.05; if (slow > 0.7 && !DEBUG) { slow = 0; frames = 0; if (pixelRatio > 1.25) { pixelRatio = Math.max(1.25, pixelRatio - 0.4); renderer.setPixelRatio(pixelRatio); resize(); } else { let n = 0; for (const g of furMeshes) { if (g.instanceCount > 5) { g.instanceCount -= 3; n++; } } if (!n && cabinet.key.shadow.mapSize.x > 1024) { cabinet.key.shadow.mapSize.set(1024, 1024); cabinet.key.shadow.map?.dispose(); cabinet.key.shadow.map = null; } } }
}
function loop(now) { requestAnimationFrame(loop); const raw = now - last, dt = Math.min(0.05, raw / 1000); last = now; if (manual) return; if (raw < 200) quality(raw); tick(dt); render(dt, now / 1000); }
resize(); setup(); updateStats(); tick(0); if (!DEBUG) render(0, 0); $('loading').remove(); requestAnimationFrame(loop);

if (DEBUG) window.__game = { THREE, scene, camera, crane, cabinet, FIELD, PRIZES, renderer, get dyn() { return dyn; }, get targets() { return targets; }, get won() { return won; }, get busy() { return busy; }, get spent() { return spent; }, get holes() { return holes; }, get mode() { return mode; }, get hold() { return hold; }, play, setView: k => { setView(k); snapView = true; }, invest: n => { spentByMode[mode] = n; },
  manual: v => { manual = v; }, async advance(s) { for (let i = 0; i < s * 60; i++) { tick(1 / 60); await null; await null; await null; await null; } }, draw: (dt = 1 / 60) => render(dt, performance.now() / 1000),
  /** 床・空中の格子点がカメラから不透明物に遮られず見えるか */
  sight() { updateCamera(0); camera.updateMatrixWorld(); scene.updateMatrixWorld(true); const rc = new THREE.Raycaster(), solid = []; cabinet.root.traverseVisible(o => { if (!o.isMesh) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!m.transparent || m.opacity > 0.4) solid.push(o); }); let n = 0, ok = 0, off = 0; const bad = []; for (let x = -4.3; x <= 4.31; x += 0.43) for (let z = -3; z <= 3.01; z += 0.5) for (const y of [0.15, 1.5, 3, 5]) { const p = V(x, y, z), q = p.clone().project(camera); n++; if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1) { off++; continue; } const d = p.clone().sub(camera.position), L = d.length(); rc.set(camera.position, d.normalize()); rc.far = L - 0.05; rc.near = 0.1; rc.intersectObjects(solid, false).length ? bad.push([x, y, z].map(v => +v.toFixed(1))) : ok++; } return { n, ok, off, bad: bad.slice(0, 6), nbad: bad.length }; } };
