import * as THREE from 'three';
import RAPIER from 'rapier';
import { Cabinet, buildEnvironment, metal, mesh, rbox, cyl, HX, HZ, TOP, CHUTE } from './cabinet.js';
import { Crane, REST_Y, MIN_Y, HOOK, SCOOP } from './crane.js';
import { PRIZES, BRIDGE_DIM, RING, makeRing, makeBridgeBox, hullPoints, furMeshes } from './prizes.js';
import { canvasTex } from './textures.js';
import { audio } from './audio.js';
import { armForce, judge, slipSpeed, hookNeed, ceiling, BRIDGE_STEP, JAW, HOOK_RISE, SLIP, ARM } from './balance.js';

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
const _p = V(), _q = new THREE.Quaternion(), _e = V(), _d = new THREE.Quaternion(), _m = new THREE.Matrix4(), ONE = V(1, 1, 1);
// 盤の寸法。r=穴の内径, lip=入口の面取り幅（外径は r+lip）。玉の半径は 0.27。穴の縁は盤と同じ高さで、出っ張りはない
const TUNE = { takoR: 0.34, holeR: 0.33, lip: 0.045, takoCol: 1, ballR: 0.355, ballLip: 0.065, ballX: 0.75, ballZ: 1.05, bounce: 0.62, takoBounce: 0.57, scoopY: 0.31, pins: [[1.45, 1.05], [1.4, -0.24], [1.4, 2.34], [2.12, 0.585], [2.12, 1.515], [2.45, -0.05], [2.45, 2.15], [2.75, 1.05]] };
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
  const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rotY), body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + base, z).setRotation(q).setLinearDamping(spec.ld ?? 0.15).setAngularDamping(spec.ad ?? 0.9).setCcdEnabled(!spec.scoop));
  const col = world.createCollider(desc.setDensity(1).setFriction(spec.fr ?? (spec.soft ? 0.95 : 0.55)).setRestitution(spec.re ?? (spec.soft ? 0.08 : 0.15)), body);
  if (spec.g) { col.setMass(spec.g / 300); } // 実重量に比例した質量（300g を 1 とする）
  prizeRoot.add(obj); const t = { ...spec, obj, body, col, base, taken: false, home: V(x, y + base, z), p: V(x, y + base, z), q: q.clone(), pp: V(x, y + base, z), pq: q.clone(), vy: 0 }; dyn.push(t); return t;
}
function removeBody(t) { world.removeRigidBody(t.body); t.body = null; prizeRoot.remove(t.obj); dyn = dyn.filter(d => d !== t); }

// ================= ゲーム状態 =================
const MODES = {
  normal: { label: '通常クレーン', chute: true, arm: 'claw', desc: '景品をつかんで、左手前の落とし口へ運ぼう。' },
  ball: { label: 'ボール穴落とし', arm: 'scoop', desc: 'ボールをすくって、坂の上で放そう。跳ねて金色の穴に入れば獲得。' },
  takoyaki: { label: 'たこ焼き', arm: 'scoop', desc: '玉をすくって、18個のうち1つの当たり穴に入れよう。' },
  bridge: { label: '橋渡し', arm: 'claw2', desc: '箱の端を2本爪で押して寄せ、棒のすき間から落とそう。' },
  hook: { label: 'フック釣り', chute: true, arm: 'hook', desc: '鎖を揺らし、輪の左側からフックを通して釣り上げよう。' },
};
let mode = 'normal', prizeRoot = new THREE.Group(), deco = new THREE.Group(), targets = [], spent = 0, won = [], credit = {}, busy = false, holes = [], modePrize = null, bridge = null, hold = null, guide = null, pushing = false, balls = null, jawBodies = [], cradle = '', lastPlay = {};
scene.add(prizeRoot, deco);
const LIM = { x: 3.31, z0: -2, z1: 2.03 }, PIT = { x0: -3.3, x1: -1.45 }, BD = { x0: -0.35, x1: HX - 0.02, z0: -1.15, z1: HZ - 0.03, y: 0.92, s: 0.075 };
const boardY = x => BD.y + (x - BD.x0) * BD.s, xMin = () => MODES[mode].arm === 'scoop' ? PIT.x0 : -LIM.x, xMax = () => MODES[mode].arm === 'scoop' ? PIT.x1 : LIM.x, restY = () => MODES[mode].arm === 'hook' ? 5.5 : REST_Y;
const setMsg = t => { $('msg').textContent = t; };
const updateStats = () => { $('spent').textContent = yen(spent); $('won').textContent = won.length + '個'; };
const showInfo = t => { $('prizeInfo').textContent = t; };

/** 盤面を右上がりの坂にする（外れた玉は左のプールへ転がって戻る） */
function shear(g, minY = -1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > minY) p.setY(i, p.getY(i) + (p.getX(i) - BD.x0) * BD.s); g.computeVertexNormals(); return g; }
/** 盤の当たり判定。穴のまわりは面取り付きのくさび、残りは直方体という「中身の詰まった凸形状」だけで組む（薄い面だと玉がめり込み、弾き出される） */
function boardColliders(x0, x1, z0, z1, list) {
  const top = x => boardY(x), H = 0.5, desc = pts => RAPIER.ColliderDesc.convexHull(new Float32Array(pts.flatMap(([x, y, z]) => [x, top(x) + y, z]))), bounce = mode === 'takoyaki' ? TUNE.takoBounce : TUNE.bounce, hull = pts => world.createCollider(desc(pts).setRestitution(bounce).setFriction(0.35)), lip = pts => world.createCollider(desc(pts).setRestitution(0).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min).setFriction(0.1)); // 面取りは弾まない素材
  const slab = (a, b, c, d) => { if (b - a > 1e-4 && d - c > 1e-4) hull([a, b].flatMap(x => [c, d].flatMap(z => [[x, 0, z], [x, -H, z]]))); };
  const rows = [...new Set(list.map(h => h.z))].sort((a, b) => a - b); let zc = z0;
  for (const z of rows) { const hs = list.filter(h => h.z === z).sort((a, b) => a.x - b.x), e = Math.max(...hs.map(h => h.r + h.lip)) + 0.02; slab(x0, x1, zc, z - e); zc = z + e; let xc = x0;
    for (const h of hs) { slab(xc, h.x - e, z - e, z + e); xc = h.x + e; const N = 16, R1 = h.r + h.lip, at = i => { const a = (i + 0.5) / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = e / Math.max(Math.abs(c), Math.abs(s)); return { c, s, k }; };
      for (let i = 0; i < N; i++) { const pts = [], ch = []; for (const { c, s, k } of [at(i), at(i + 1)]) { for (const [r, y] of [[R1, 0], [R1, -H], [k, 0], [k, -H]]) pts.push([h.x + c * r, y, z + s * r]); for (const [r, y] of [[h.r, -h.lip * 1.1], [h.r, -H], [R1, 0], [R1, -H]]) ch.push([h.x + c * r, y, z + s * r]); } lip(ch); const m = [at(i), at(i + 1)]; if (Math.abs(m[0].c) > Math.abs(m[0].s) !== Math.abs(m[1].c) > Math.abs(m[1].s)) for (const y of [0, -H]) pts.push([h.x + Math.sign(m[0].c) * e, y, z + Math.sign(m[0].s) * e]); hull(pts); } }
    slab(xc, x1, z - e, z + e); }
  slab(x0, x1, zc, z1);
}
function plate(x0, x1, z0, z1, y, list, mat, thick = 0.12, wallMat) {
  const s = new THREE.Shape([[x0, -z0], [x1, -z0], [x1, -z1], [x0, -z1]].map(p => new THREE.Vector2(...p))); for (const h of list) { const p = new THREE.Path(); p.absarc(h.x, -h.z, h.r + h.lip, 0, Math.PI * 2, true); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2).translate(0, y - thick, 0); shear(g); deco.add(mesh(g, mat));
  boardColliders(x0, x1, z0, z1, list);
  const pw = (w, d, x, z) => deco.add(mesh(shear(new THREE.BoxGeometry(w, y - 0.02, d).translate(x, (y - 0.02) / 2, z), 0.3), wallMat)); pw(x1 - x0, 0.06, (x0 + x1) / 2, z0 + 0.03); pw(x1 - x0, 0.06, (x0 + x1) / 2, z1 - 0.03); pw(0.06, z1 - z0, x0 + 0.03, (z0 + z1) / 2); pw(0.06, z1 - z0, x1 - 0.03, (z0 + z1) / 2);
}
const fenceM = new THREE.MeshPhysicalMaterial({ color: 0xffe9e0, transparent: true, opacity: 0.18, roughness: 0.05, clearcoat: 1, depthWrite: false }), fenceE = new THREE.MeshStandardMaterial({ color: 0xffb7a8, emissive: 0xff6b52, emissiveIntensity: 0.3 });
function fence(w, h, d, x, y, z, up = 1) { deco.add(mesh(new THREE.BoxGeometry(w, h, d), fenceM, x, y + h / 2, z, false), mesh(new THREE.BoxGeometry(w + 0.01, 0.035, d + 0.01), fenceE, x, y + h, z, false)); fixed(w / 2, (h + up) / 2, d / 2, x, y + (h + up) / 2, z, { f: 0.1, r: 0.3 }); }
const ballGeo = new THREE.SphereGeometry(0.27, 28, 20), BALL = { name: 'ボール', price: 0, g: 2.7, scoop: true, size: 0.55, kind: 'ball', shape: 'ball', r: 0.27, fr: 0.25, ld: 0.6, ad: 2.5, re: 0.5 };
function seamTex() { return canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8463a'; x.save(); x.translate(64, 64); x.beginPath(); x.arc(0, 0, 13, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '900 17px sans-serif'; x.textAlign = 'center'; x.fillText('玉', 0, 6); x.restore(); x.fillStyle = 'rgba(0,0,0,.10)'; x.fillRect(0, 63, w, 2); }); }
const ballMats = {}, BALL_N = 72;
const ballMat = kind => ballMats[kind] ??= kind === 'ball' ? new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 }) : new THREE.MeshPhysicalMaterial({ map: seamTex(), roughness: 0.45, sheen: 0.4 });
/** プールの傾いた縁。端の玉もアームの届く所へ集める */
function skirt(w, len, x, z, ry, mat) { const a = 0.62, m = mesh(new THREE.BoxGeometry(w, 0.06, len), mat, x, 0.36, z, false); m.rotation.set(0, ry, 0); m.rotateX(-a); deco.add(m); m.updateMatrixWorld(); world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.03, len / 2).setTranslation(x, 0.36, z).setRotation(m.quaternion).setFriction(0.1)); }
function spawnBalls() {
  const pal = (mode === 'ball' ? [0xd8392e, 0xf0b02c, 0x2a8fbd, 0xf5efe4, 0x3b9a68] : [0xffffff, 0xffb35c]).map(c => new THREE.Color(c)); balls = new THREE.InstancedMesh(ballGeo, ballMat(mode), BALL_N); balls.castShadow = balls.receiveShadow = true; balls.frustumCulled = false; prizeRoot.add(balls);
  for (let i = 0; i < BALL_N; i++) { const k = i % 48, l = (i / 48) | 0, t = addBody(new THREE.Group(), BALL, -3.85 + (k % 6) * 0.59 + R(-0.02, 0.02), 0.1 + l * 0.6, -2.1 + ((k / 6) | 0) * 0.6 + R(-0.02, 0.02)); balls.setColorAt(i, pal[i % pal.length]); t.idx = i; t.q.set(R(-1, 1), R(-1, 1), R(-1, 1), 1).normalize(); t.body.setRotation(t.q, true); targets.push(t); }
}
/** すくい型アームの当たり判定。玉は本当にこの器の中に乗って運ばれる */
function buildJaws() {
  jawBodies = crane.jaws.map(j => { const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, REST_Y, 0)); const put = d => world.createCollider(d.setFriction(0.3).setRestitution(0).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min), b); // 器は玉を弾まない
    for (const q of j.plates) put(RAPIER.ColliderDesc.cuboid(...q.h).setTranslation(q.x, q.y, q.z).setRotation({ x: 0, y: 0, z: Math.sin(q.rot / 2), w: Math.cos(q.rot / 2) })); for (const c of j.cheeks) put(RAPIER.ColliderDesc.convexHull(c)); return { b, j }; }); moveJaws(true);
}
function moveJaws(snap) { for (const { b, j } of jawBodies) { j.g.matrixWorld.decompose(_p, _q, _e); if (snap) { b.setTranslation(_p, true); b.setRotation(_q, true); } b.setNextKinematicTranslation(_p); b.setNextKinematicRotation(_q); } }

function setup() {
  hold = guide = bridge = null; cradle = ''; targets = []; holes = []; dyn = []; jawBodies = []; balls?.dispose(); balls = null; scene.remove(prizeRoot); prizeRoot = new THREE.Group(); scene.add(prizeRoot); deco.clear();
  const M = MODES[mode]; cabinet.setMode(!!M.chute); newWorld(M.chute); crane.pos.set(M.arm === 'scoop' ? -2.4 : 0, restY(), 0); crane.prev.copy(crane.pos); crane.setOpenAll(1); crane.jaw = 1; crane.setArm(M.arm); modePrize = null;
  if (mode === 'normal') {
    const lay = [[2, 2.45, -1.75, -0.35], [0, -2.5, -1.45, 0.35], [6, -0.15, -1.75, 0.05], [5, 1.15, -1.0, -0.15], [1, -1.0, 0.2, 0.3], [4, 0.75, 1.35, -0.15], [3, -1.25, 1.95, 0.8], [7, 2.65, 0.95, -0.3], [8, 2.2, 2.35, 0]];
    for (const [i, x, z, r] of lay) targets.push(addBody(PRIZES[i].make(), { ...PRIZES[i], kind: 'prize' }, x, 0.03, z, r)); showInfo(M.desc + ' 想定販売価格は獲得時に表示。');
  } else if (mode === 'hook') {
    const lay = [[7, -0.55, -0.35, 0.1], [1, 1.5, 0.75, -0.15], [6, 0.75, -1.2, 0.12], [2, 2.95, -1.2, 0.05], [4, -2.3, -1.5, 0.18]];
    for (const [i, x, z, r] of lay) { const p = PRIZES[i], m = p.make(), top = p.dim ? p.dim[1] : new THREE.Box3().setFromObject(m).max.y - 0.03, ring = makeRing(top); m.add(ring); const t = addBody(m, { ...p, kind: 'prize', ad: 2.5 }, x, 0.03, z, r); t.ring = ring; t.ringTop = top - t.base; t.twist = 0; t.yaw0 = r; targets.push(t); } showInfo(M.desc + ' 重い景品ほど、浅い掛かりでは外れます。');
  } else if (mode === 'bridge') {
    const p = modePrize = PRIZES[2], Y = 2.3; // 棒の上面の高さ
    for (const z of [-0.88, 0.88]) { const b = cyl(0.085, 0.085, HX * 2 - 0.1, metal.chrome, 0, Y - 0.085, z); b.rotation.z = Math.PI / 2; deco.add(b); const rb = cyl(0.093, 0.093, 4.4, new THREE.MeshStandardMaterial({ color: 0xe06a2c, roughness: 0.85 }), 0, Y - 0.085, z); rb.rotation.z = Math.PI / 2; deco.add(rb);
      world.createCollider(RAPIER.ColliderDesc.capsule(HX, 0.09).setRotation(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2)).setTranslation(0, Y - 0.09, z).setFriction(0.62));
      for (const s of [-1, 1]) { const e = cyl(0.2, 0.2, 0.12, metal.alu, s * (HX - 0.07), Y - 0.085, z); e.rotation.z = Math.PI / 2; deco.add(e); } }
    // 棒の下は手前へ傾いた景品シュート
    const sl = mesh(new THREE.BoxGeometry(HX * 2 - 0.1, 0.06, HZ * 2), new THREE.MeshPhysicalMaterial({ color: 0xf6d9c4, roughness: 0.4, clearcoat: 0.6 }), 0, 0.42, -0.1, false); sl.rotation.x = 0.12; deco.add(sl);
    world.createCollider(RAPIER.ColliderDesc.cuboid(HX, 0.03, HZ).setTranslation(0, 0.42, -0.1).setRotation(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.12)).setFriction(0.4)); spawnBridge(); infoPrize();
  } else {
    const tako = mode === 'takoyaki', { x0, x1, z0, z1, y } = BD; modePrize = PRIZES[tako ? 0 : 2]; const tilt = Math.atan(BD.s);
    if (tako) for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) holes.push({ x: 0.16 + c * 0.78, z: -0.3 + r * 1.3, r: r === 1 && c === TUNE.takoCol ? TUNE.takoR : TUNE.holeR, lip: TUNE.lip, win: r === 1 && c === TUNE.takoCol }); else holes.push({ x: TUNE.ballX, z: TUNE.ballZ, r: TUNE.ballR, lip: TUNE.ballLip, win: true });
    const iron = new THREE.MeshStandardMaterial({ color: tako ? 0x3a3634 : 0xf4ead8, metalness: tako ? 0.55 : 0, roughness: tako ? 0.5 : 0.35 });
    plate(x0, x1, z0, z1, y, holes, iron, 0.14, new THREE.MeshStandardMaterial({ color: tako ? 0xb5402f : 0xe0392c, roughness: 0.45, side: THREE.DoubleSide }));
    fixed(0.04, y / 2, (z1 - z0) / 2, x0 + 0.04, y / 2 - 0.02, (z0 + z1) / 2, { f: 0.1 });
    for (const h of holes) { const hy = boardY(h.x), m = h.win ? metal.gold : new THREE.MeshStandardMaterial({ color: 0x25211f, metalness: 0.6, roughness: 0.45 }), D = 0.46;
      // 面取りした入口 → まっすぐな筒。縁に当たった玉は斜面で内側へ滑り込む
      const out = h.r + h.lip, lathe = shear(new THREE.LatheGeometry([[h.r, -D], [h.r, -h.lip * 1.1], [out, 0]].map(p => new THREE.Vector2(...p)), 40).translate(h.x, hy - (h.x - BD.x0) * BD.s, h.z)); // shear で坂に合わせる
      deco.add(mesh(lathe, new THREE.MeshStandardMaterial({ color: h.win ? 0xe0a02c : 0x4a4542, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }), 0, 0, 0, false));
      if (h.win) { const band = shear(new THREE.RingGeometry(out, out + (tako ? 0.05 : 0.09), 44).rotateX(-Math.PI / 2).translate(h.x, hy - (h.x - BD.x0) * BD.s + 0.006, h.z)); deco.add(mesh(band, m, 0, 0, 0, false)); } // 当たりの印は平らな金の帯
      deco.add(mesh(new THREE.CircleGeometry(h.r, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: h.win ? 0xe5a42c : 0x1a1716, roughness: 0.6 }), h.x, hy - D + 0.01, h.z, false)); world.createCollider(RAPIER.ColliderDesc.cuboid(h.r + 0.05, 0.05, h.r + 0.05).setTranslation(h.x, hy - D - 0.05, h.z).setFriction(0.8).setRestitution(0).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min)); }
    if (!tako) for (const [x, z] of TUNE.pins) { const c = cyl(0.045, 0.045, 0.42, metal.chrome, x, boardY(x) + 0.2, z, 16), k = mesh(new THREE.SphereGeometry(0.075, 14, 10), metal.gold, x, boardY(x) + 0.42, z); deco.add(c, k); world.createCollider(RAPIER.ColliderDesc.cylinder(0.3, 0.05).setTranslation(x, boardY(x) + 0.28, z).setRestitution(0.5).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)); }
    for (const wh of holes.filter(h => h.win)) { const lab = mesh(new THREE.PlaneGeometry(0.6, 0.225).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvasTex(256, 96, (x, w, h) => { x.fillStyle = '#e8463a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ffe08a'; x.lineWidth = 8; x.strokeRect(6, 6, w - 12, h - 12); x.fillStyle = '#fff'; x.font = '900 52px "Noto Sans JP","Hiragino Sans",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('当たり', w / 2, h / 2 + 3); }), roughness: 0.5 }), wh.x, boardY(wh.x) + 0.012, wh.z + (tako ? 0.62 : 0.66), false); lab.rotation.z = tilt; deco.add(lab); }
    fence(x1 - x0, 1.6, 0.05, (x0 + x1) / 2, y - 0.1, z0 - 0.02); fence(0.05, 2.3, z0 + HZ, x0 - 0.02, 0, (z0 - HZ) / 2, 0);
    const rim = new THREE.MeshPhysicalMaterial({ color: tako ? 0xb5402f : 0x2f8fb0, roughness: 0.4, clearcoat: 0.6 }), pw = HX + x0; skirt(pw, 1.05, -HX + pw / 2, -HZ + 0.42, Math.PI, rim); skirt(pw, 1.05, -HX + pw / 2, HZ - 0.42, 0, fenceM); skirt(HZ * 2, 0.8, -HX + 0.2, 0, -Math.PI / 2, rim);
    const px = 2.4, pz = -2.2; deco.add(cyl(0.95, 1.02, 0.55, new THREE.MeshPhysicalMaterial({ color: 0xe0392c, roughness: 0.3, clearcoat: 1 }), px, 0.28, pz, 56)); const tr = mesh(new THREE.TorusGeometry(0.95, 0.035, 10, 56), metal.gold, px, 0.555, pz); tr.rotation.x = Math.PI / 2; deco.add(tr); const pm = modePrize.make(); pm.position.set(px, 0.57, pz); pm.rotation.y = -0.15; deco.add(pm);
    spawnBalls(); buildJaws(); infoPrize();
  }
  for (let i = 0; i < 160; i++) world.step(); readBodies(); readBodies(); drawBodies(1); setMsg('1回¥100。アームを動かして「つかむ」を押してね。'); acc = 0;
}
const infoPrize = () => showInfo(`景品：${modePrize.name}（想定販売価格 ${yen(modePrize.price)}・約${modePrize.g}g） ${MODES[mode].desc}`);
function drawBodies(f) { for (const t of dyn) { t.obj.position.lerpVectors(t.pp, t.p, f); t.obj.quaternion.slerpQuaternions(t.pq, t.q, f); if (t.ring) t.ring.rotation.y += (t.twist - t.ring.rotation.y) * 0.2; if (balls) balls.setMatrixAt(t.idx, _m.compose(_e.set(0, 0, 0).add(t.obj.position), t.obj.quaternion, ONE)); } if (balls) balls.instanceMatrix.needsUpdate = true; }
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

/** 器のまわりの玉を落ち着かせる。閉じる刃に押された玉が飛び出したり、開く刃に蹴られて弾けたりしないよう、器に対する速さに上限を設ける */
const CALM = { close: { r: 1.7, side: 1.8, up: 0.9 }, hold: { side: 1.0, up: 0.15 }, open: { side: 0.7, up: 0.1 } };
function steadyBalls() {
  const inv = _m.copy(crane.claw.matrixWorld).invert(), a = crane.vel, vy = crane.vy, m = CALM[cradle];
  for (const t of targets) {
    if (!t.scoop || !t.body) continue; const c = t.body.translation(); _p.set(c.x, c.y, c.z).applyMatrix4(inv);
    if (m.r ? Math.hypot(_p.x, _p.z) > m.r : Math.abs(_p.x) > SCOOP.r + 0.05 || Math.abs(_p.z) > SCOOP.len / 2 || _p.y > SCOOP.cy + 0.3 || _p.y < SCOOP.cy - SCOOP.r - 0.1) continue; // 山盛りの分は支えない
    const v = t.body.linvel(), x = v.x - a.x, y = v.y - vy, z = v.z - a.z, l = Math.hypot(x, z), k = (l > m.side ? m.side / l : 1) * (cradle === 'hold' ? 0.94 : 1); if (k === 1 && y <= m.up) continue; t.body.setLinvel({ x: x * k + a.x, y: Math.min(y, m.up) + vy, z: z * k + a.z }, true);
  }
}

function stepPhysics(dt) {
  crane.sync(dt); moveJaws(); if (bridge?.jaw) pushBox(dt); if (cradle) steadyBalls();
  if (pushing) for (const t of dyn) { // 下降中・閉じ中の爪が隣の景品を押しのける
    if (!t.body || (hold && hold.t === t)) continue; for (let i = 0; i < 3; i++) for (const k of [1, 0.6]) { crane.fingerPoint(i, k, undefined, _p); if (t.col.containsPoint(_p)) { const c = t.body.translation(), m = Math.sqrt(t.body.mass()) * 0.9, dx = c.x - _p.x, dz = c.z - _p.z, l = Math.hypot(dx, dz) || 1; t.body.applyImpulseAtPoint({ x: dx / l * m * 0.32, y: 0, z: dz / l * m * 0.32 }, _p, true); } }
  }
  if (hold) { // 保持中: 掴んだ瞬間の相対姿勢をバネ的に追従 → 揺れ・傾き・滑りが自然に出る
    const { t, off, rot } = hold; hold.sink += hold.sinkV * dt; hold.tilt += (hold.tiltV + (hold.tiltTo - hold.tilt) * (hold.tilt < hold.tiltTo ? 3 : 0)) * dt; hold.seat = Math.min(1, hold.seat + dt * 1.8);
    _p.copy(off); if (!hold.hook) { _p.x *= 1 - hold.seat * 0.55; _p.z *= 1 - hold.seat * 0.55; } _p.y -= hold.sink; const src = hold.hook ? crane.hook : crane.claw; _p.applyMatrix4(src.matrixWorld); const b = t.body, c = b.translation(), k = 22;
    _e.set(_p.x - c.x, _p.y - c.y, _p.z - c.z).multiplyScalar(k).clampLength(0, 14); b.setLinvel(_e, true);
    src.getWorldQuaternion(_q).multiply(_d.setFromAxisAngle(hold.axis, hold.tilt * hold.seat)).multiply(rot); const r = b.rotation(); _d.set(-r.x, -r.y, -r.z, r.w).premultiply(_q); if (_d.w < 0) _d.set(-_d.x, -_d.y, -_d.z, -_d.w); b.setAngvel({ x: _d.x * 22, y: _d.y * 22, z: _d.z * 22 }, true);
  }
  if (guide?.t.body) { const { t, x, z, k } = guide, c = t.body.translation(), v = t.body.linvel(); t.body.setLinvel({ x: v.x + ((x - c.x) * k - v.x) * 0.16, y: v.y, z: v.z + ((z - c.z) * k - v.z) * 0.16 }, true); }
  world.step(); if (cradle) steadyBalls(); // 食い込みの反発で付いた速さも、次の一歩に持ち越さない
}
function readBodies() {
  for (const t of dyn) { t.pp.copy(t.p); t.pq.copy(t.q); if (t.scoop && t.body.isSleeping()) continue; const c = t.body.translation(), r = t.body.rotation(); t.p.set(c.x, c.y, c.z); t.q.set(r.x, r.y, r.z, r.w);
    const vy = t.body.linvel().y; if (t.vy < -3.2 && vy > t.vy + 2.6 && !t.quiet) { audio.play(t.kind === 'ball' ? 'bounce' : 'thud'); } t.vy = vy; }
  for (const t of [...dyn]) {
    if (MODES[mode].chute && !t.taken && t.p.y < -0.95) { t.taken = true; cabinet.bumpFlap(); if (hold?.t === t) hold = null; if (guide?.t === t) guide = null; removeBody(t); winPrize(t); }
    else if (t.p.y < -4 || Math.abs(t.p.x) > HX + 1 || Math.abs(t.p.z) > HZ + 1 || t.p.y > 12) { t.body.setTranslation(t.home, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
  }
}
const held = new Set(), vel = { x: 0, z: 0 };
function tick(dt) {
  for (const w of [...tweens]) { w.t += dt; const k = Math.min(1, w.t / w.dur); w.fn(w.e(k), k); if (k >= 1 || w.cond?.()) { tweens.delete(w); w.res(); } }
  if (!busy) { const g = (a, b) => (held.has(a) ? 1 : 0) - (held.has(b) ? 1 : 0), a = 1 - Math.exp(-dt * 11); vel.x += (g('right', 'left') * 2.6 - vel.x) * a; vel.z += (g('front', 'back') * 2.6 - vel.z) * a; crane.pos.x = clamp(crane.pos.x + vel.x * dt, xMin(), xMax()); crane.pos.z = clamp(crane.pos.z + vel.z * dt, LIM.z0, LIM.z1); } else vel.x = vel.z = 0;
  acc += dt; let n = 0; const h = 1 / 60; while (acc >= h && n++ < 5) { stepPhysics(h); readBodies(); acc -= h; } if (n >= 5) acc = 0;
  if (DEBUG !== 'logic') drawBodies(acc / h);
  audio.motor(crane.speed > 0.15 ? crane.speed : 0);
}

// ================= 1プレイ =================
const nearestLoose = () => targets.find(t => t.body && !t.taken && !settled(t));
function nearestTarget() { let best = null, bd = 1e9; for (const t of targets) { if (t.taken || !t.body) continue; const d = Math.hypot(t.p.x - crane.pos.x, t.p.z - crane.pos.z); if (d < bd) { bd = d; best = t; } } return { best, bd }; }
/** 爪を 1 本ずつ、景品の表面に当たって少し食い込むまで閉じる */
async function closeOn(t, dur = 0.55) {
  const s = [...crane.open], stop = [false, false, false], bite = t?.soft ? 0.055 : 0.012;
  await tween(dur, k => { for (let i = 0; i < 3; i++) { if (stop[i]) continue; const o = s[i] * (1 - k); if (t?.body && [1, 0.6, 0].some(q => t.col.containsPoint(crane.fingerPoint(i, q, o, _p)))) { stop[i] = true; crane.open[i] = Math.max(0, o - bite); } else crane.open[i] = o; } }, k => k); audio.play('clamp');
}
function attach(t, tiltTo = 0) { const inv = crane.claw.matrixWorld.clone().invert(), off = t.p.clone().applyMatrix4(inv), rot = crane.claw.quaternion.clone().invert().multiply(t.q); const ax = V(-off.z, 0, off.x); if (ax.length() < 0.05) ax.set(R(-1, 1), 0, R(-1, 1)); hold = { t, off, rot, sink: 0, sinkV: 0, tilt: 0, tiltV: 0, seat: 0, tiltTo, axis: ax.normalize() }; t.quiet = true; }
function detach() { if (!hold) return null; const t = hold.t; hold = null; t.quiet = false; t.vy = 0; if (t.body) t.body.setAngvel({ x: R(-0.8, 0.8), y: R(-0.8, 0.8), z: R(-0.8, 0.8) }, true); return t; }
/** 爪からずるっと抜けて落ちる */
async function slip(dur = 0.42) { if (!hold) return; hold.sinkV = 0.75; hold.tiltV = R(0.7, 1.3); audio.play('slip'); const s = [...crane.open]; await tween(dur, k => { crane.open = s.map((o, i) => o + k * (i === 1 ? 0.22 : 0.1)); }, k => k); detach(); }
const settled = t => !t.body || (Math.hypot(...Object.values(t.body.linvel())) < 0.08 && Math.hypot(...Object.values(t.body.angvel())) < 0.12);

async function winPrize(p) {
  credit[mode] = 0; won.push({ name: p.name, price: p.price, img: thumb(p) }); updateStats(); audio.play('win'); burst(); toast(p); setMsg(`獲得！ ${p.name}（想定販売価格 ${yen(p.price)}）`);
  if (MODES[mode].chute && targets.every(t => t.taken)) setTimeout(() => setMsg('景品を全部取った！「終了・結果」を見てみよう。'), 1800);
}
const REACH = { x: 3.3, z0: -2.05, z1: 2.1 };
/** (x0,z0) にいちばん近い、アームが届いて他の景品と重ならない場所 */
function freeSpot(t, x0, z0) {
  const { x: X, z0: Z0, z1: Z1 } = REACH, free = (x, z) => !(x < CHUTE.x1 + 0.8 && z > CHUTE.z0 - 0.8) && targets.every(o => o === t || !o.body || Math.hypot(o.p.x - x, o.p.z - z) > 1.25);
  for (let r = 0; r < 5; r += 0.3) for (let a = 0; a < (r ? 12 : 1); a++) { const x = x0 + Math.cos(a / 6 * Math.PI) * r, z = z0 + Math.sin(a / 6 * Math.PI) * r; if (Math.abs(x) <= X && z >= Z0 && z <= Z1 && free(x, z)) return { x, z }; }
  return null;
}
/** 手の届かない壁際に落ちた景品は、係員が届く所まで寄せる */
function tidyPrizes() {
  for (const t of targets) {
    if (!t.body || t.taken || t.p.y < -0.3 || (Math.abs(t.p.x) < REACH.x + 0.12 && t.p.z > REACH.z0 - 0.12 && t.p.z < REACH.z1 + 0.12)) continue;
    const s = freeSpot(t, clamp(t.p.x, 0.2 - REACH.x, REACH.x - 0.2), clamp(t.p.z, REACH.z0 + 0.15, REACH.z1 - 0.15)); if (!s) continue;
    t.body.setTranslation({ x: s.x, y: t.p.y + 0.06, z: s.z }, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); setMsg('壁際の景品を、係員が届く所まで寄せました。');
  }
}
function dropHeight(t) { let y = MIN_Y; const { x, z } = crane.pos; for (const [a, b] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) y = Math.max(y, ray(x + a, z + b) + 0.4); return Math.min(y, REST_Y); }

async function play() {
  if (busy || $('result').open) return; busy = true; lockUI(true); audio.unlock(); audio.play('coin');
  spent += 100; credit[mode] = (credit[mode] || 0) + 100; updateStats(); const sx = crane.pos.x, sz = crane.pos.z, gen = world, top = restY(); lastPlay = { mode, result: '' };
  try {
    if (mode === 'bridge') { await playBridge(sx, sz); return; }
    if (MODES[mode].arm === 'scoop') { await playScoop(sx, sz, gen); return; }
    if (!nearestTarget().best) { setMsg('取るものが残っていないよ。「最初から」で並べ直せます。'); return; }
    await (mode === 'hook' ? playHook(sx, sz) : playClaw(sx, sz)); if (mode === 'hook') tidyHooks(); if (mode === 'normal' && lastPlay.where) { const t = nearestLoose(); if (t) await until(() => settled(t), 1.5); tidyPrizes(); }
  } catch (e) { console.error(e); setMsg('アームが止まりました。もう一度「つかむ」を押してください。'); }
  finally { hold = guide = null; if (bridge) bridge.jaw = null; cradle = ''; pushing = false; if (crane.pos.y < top - 0.01) await moveClaw(crane.pos.x, top, crane.pos.z, 0.5); if (crane.open.some(o => o < 0.99)) await openClaw(1, 0.2); crane.jaw = 1; busy = false; lockUI(false); }
}
/** 落とし口の真上で放し、落ちるまで見届ける */
async function dropInChute(t, y) {
  const { x, z } = crane.pos; await moveClaw(x, y, z, 0.55); guide = { t, x: CHUTE.cx, z: CHUTE.cz, k: 5 }; detach(); t.col.setSensor(false); await openClaw(1, 0.22); await until(() => t.taken, 1.6);
  if (!t.taken && t.body) { t.col.setSensor(true); await until(() => t.taken, 1.5); } guide = null; await moveClaw(x, restY(), z, 0.5); await wait(0.4);
}

// --- 3本爪: 保持力(gf) と 必要な力（重さ×掴みにくさ×重心のずれ）の勝負 ---
async function playClaw(sx, sz) {
  setMsg('アーム下降中…'); const y = dropHeight(); pushing = true; await moveClaw(sx, y, sz, 0.35 + (REST_Y - y) / 3.4); pushing = false; await wait(0.12);
  const { best: t, bd } = nearestTarget(); if (!t) return; const near = bd <= t.size * 0.95; await closeOn(near ? t : null); await wait(0.18);
  if (!near) { pushing = true; await wait(0.1); pushing = false; lastPlay.result = 'miss'; setMsg('位置がずれていて、つかみ損ねた。'); const m = moveClaw(sx, REST_Y, sz, 0.9); openClaw(1, 0.5); await m; return; }
  const c = V(t.com[0], 0, t.com[1]).applyQuaternion(t.q).add(t.p), off = Math.hypot(c.x - crane.pos.x, c.z - crane.pos.z), F = armForce(credit[mode], t), j = judge(F, t, off); Object.assign(lastPlay, { name: t.name, stage: F.stage, ratio: j, off, result: j.fail, where: { grip: 'floor', tilt: 'rise', rise: 'rise' }[j.fail] ?? '' });
  attach(t, j.tilt);
  if (j.fail === 'grip') { // 重さに負けて、床から少し浮くだけ
    const up = 0.08 + 0.5 * j.grip ** 2, m = moveClaw(sx, y + up, sz, 0.3 + up * 0.6); await m; await slip(); setMsg(t.g >= 300 ? '重くて持ち上がらない…。' : 'するっと抜けた…。'); const b = moveClaw(sx, REST_Y, sz, 0.9); openClaw(1, 0.5); await b; return;
  }
  setMsg('つかんだ！ そのまま…');
  if (j.fail === 'tilt') { const m = moveClaw(sx, REST_Y, sz, 1.6); await wait(0.45 + R(0, 0.4)); await slip(); setMsg('重さで傾いて、爪から外れた…。重心を狙おう。'); await m; await openClaw(); return; }
  if (j.fail === 'rise') { const T = 1.35 + (REST_Y - y) * 0.12, m = moveClaw(sx, REST_Y, sz, T); await wait(T * clamp(0.45 + (j.rise - 0.6) * 1.3, 0.4, 0.9)); await slip(); setMsg('あっ、持ち上げ中に滑り落ちた…'); await m; await openClaw(); return; }
  await moveClaw(sx, REST_Y, sz, 1.0 + (REST_Y - y) * 0.14); await wait(0.15);
  if (j.travel < SLIP.jolt) { Object.assign(lastPlay, { result: 'travel', where: 'top' }); await slip(); setMsg('上がりきった衝撃で、爪がゆるんで落ちた…'); await openClaw(); return; }
  // 移動: 上昇とは別の（弱い）力で支える。足りないと揺れに合わせて少しずつ滑り、抜け落ちる
  const o = hold.off, dest = { x: CHUTE.cx - o.x * 0.45, z: CHUTE.cz - o.z * 0.45 }, dur = Math.min(3.2, 1.5 + Math.hypot(dest.x - sx, dest.z - sz) * 0.4), mv = moveClaw(dest.x, REST_Y, dest.z, dur); let slid = 0, at = 0;
  await new Promise(res => tweens.add({ t: 0, dur, e: k => k, res, cond: () => slid >= 1, fn(k) { const dt = (k - at) * dur; at = k; slid += slipSpeed(j.travel, Math.hypot(crane.sway.x, crane.sway.z)) * dt; if (hold) hold.sink = Math.min(1, slid) * 0.16; } }));
  if (slid >= 1) { Object.assign(lastPlay, { result: 'travel', where: 'travel', at }); await slip(0.3); setMsg(at > 0.7 ? 'あと少し！ 落とし口の手前で滑り落ちた…' : 'あっ、運搬中に滑り落ちた…'); await mv; await until(() => settled(t), 1); await openClaw(); return; }
  await mv; await wait(0.35); await dropInChute(t, 3.7);
}

// --- すくい型: 玉(2.7g)には保持力の判定を一切しない。器に乗った分だけ運ばれ、結果は転がり方で決まる ---
const DROP = 2.2; // 盤から器までの高さ
const holeOf = t => holes.find(h => Math.hypot(h.x - t.p.x, h.z - t.p.z) < h.r * 0.7 && t.p.y < boardY(h.x) + 0.05);
/** 器を開いて玉を放し、全部の玉が穴かプールに落ち着くまで待つ */
async function releaseBalls(got) {
  for (const t of got) { t.body.setLinearDamping(0.2); t.body.setAngularDamping(0.6); } // 盤の上ではよく跳ねて転がる。プールに戻ると早く落ち着く
  lastPlay.carried = got.filter(t => t.p.y > crane.pos.y - 1.8).length; cradle = 'open'; await tween(0.85, k => { crane.jaw = k; }, smooth); cradle = ''; // ゆっくり開き、玉は底のすき間から自重で落ちる
  const done = t => t.p.x < BD.x0 - 0.1 || (holeOf(t) && Math.hypot(...Object.values(t.body.linvel())) < 0.4); await until(() => got.every(done), 6);
  for (const t of got) if (!done(t)) { const m = t.body.mass(); t.body.applyImpulse({ x: -1.6 * m, y: 0.6 * m, z: R(-0.8, 0.8) * m }, true); } // 引っ掛かった玉は坂を下らせる
  await until(() => got.every(done), 3); for (const t of got) { t.body.setLinearDamping(BALL.ld); t.body.setAngularDamping(BALL.ad); }
}
async function playScoop(sx, sz, gen) {
  const base = TUNE.scoopY; setMsg('アーム下降中…'); cradle = 'close'; const y = base + crane.jawDepth(1); await moveClaw(sx, y, sz, 0.35 + (REST_Y - y) / 3.2); await wait(0.15);
  await tween(1.4, k => { crane.jaw = 1 - k; crane.pos.y = base + crane.jawDepth(); }); cradle = 'hold'; audio.play('clamp'); await wait(0.2); await moveClaw(sx, REST_Y, sz, 1.7); await wait(0.15);
  const got = targets.filter(t => t.p.y > 3); lastPlay.balls = got.length;
  if (!got.length) { setMsg('玉が爪の外へ逃げた…。玉が重なっている所を狙おう。'); lastPlay.result = 'empty'; cradle = ''; await tween(0.3, k => { crane.jaw = k; }); return; }
  setMsg(`${got.length}個すくった！`);
  // すくった位置が、そのまま放す位置に対応する
  const u = (sx - PIT.x0) / (PIT.x1 - PIT.x0), dx = mode === 'takoyaki' ? 2.85 + u * 0.95 : 2.4 + u * 1.3, dz = -0.35 + (sz - LIM.z0) / (LIM.z1 - LIM.z0) * 2.7; await moveClaw(dx, REST_Y, dz, 1.1 + Math.hypot(dx - sx, dz - sz) * 0.3); await wait(0.25);
  await moveClaw(dx, boardY(dx) + DROP, dz, 0.7); await wait(0.2);
  const back = wait(1.1).then(() => moveClaw(sx, REST_Y, sz, 1.8)); await releaseBalls(got); await back; await wait(0.2); if (gen !== world) return; const w = got.find(t => holeOf(t)?.win), inn = got.filter(t => holeOf(t)).length;
  if (w) { lastPlay.result = 'win'; await winPrize(modePrize); await wait(2.2); if (mode === 'takoyaki') { setup(); setMsg('当たり！ 玉を並べ直しました。もう一度どうぞ。'); } else w.body.setTranslation({ x: R(-3.2, -1.6), y: 2.2, z: R(-1, 1) }, true); return; }
  lastPlay.result = 'lose'; // 外れ穴の玉は毎回プールへ戻す（穴が埋まるほど当たりやすくなるのを防ぐ）
  if (mode === 'takoyaki') targets.filter(holeOf).forEach((t, i) => { t.body.setTranslation({ x: -3.1 + (i % 4) * 0.58, y: 2 + (i >> 2) * 0.6, z: R(-1, 1) }, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); });
  setMsg(inn ? `${inn}個入ったけど、当たり穴じゃなかった…。玉はプールへ戻ります。` : mode === 'ball' ? '穴をそれて、玉が転がって戻った…' : '玉がはねて、穴に入らなかった…');
}

// --- フック: 鎖の揺れで輪にフックを通す。力は使わず、掛かりの深さだけが頼り ---
function ringOf(t) { const c = V(0, t.ringTop + RING.lift, 0).applyQuaternion(t.q).add(t.p), n = V(1, 0, 0).applyAxisAngle(V(0, 1, 0), t.twist).applyQuaternion(t.q).setY(0).normalize(); return { c, n, up: V(0, 1, 0).applyQuaternion(t.q).y }; }
/** 輪の面とフックの位置関係。d: 軸から輪の面まで（0〜針先なら口の中）, lat: 横ずれ */
function hookRel(t) { const { c, n, up } = ringOf(t), a = crane.hookPoint(0), b = crane.hookPoint(HOOK.tipX), f = b.clone().sub(a).setY(0).normalize(), cos = Math.abs(f.dot(n)), w = c.clone().sub(a).setY(0); const k = w.dot(n) * Math.sign(f.dot(n)) / Math.max(0.3, cos); return { d: k, lat: Math.abs((w.x - f.x * k) * n.z - (w.z - f.z * k) * n.x), cos, up, c, y: a.y }; }
async function playHook(sx, sz) {
  setMsg('フック下降中…'); const top = restY(); let t = null, bd = 1e9; for (const q of targets) { if (q.taken || !q.body) continue; const k = Math.hypot(ringOf(q).c.x - sx, ringOf(q).c.z - sz); if (k < bd) { bd = k; t = q; } }
  const use = bd < 1.1 ? t : null, y = use ? ringOf(use).c.y - 0.1 + HOOK.bowl - HOOK.top : dropHeight() + HOOK.bowl - HOOK.top - 0.2; let hit = false, passed = false; const p0 = crane.pos.clone();
  if (!use) { await moveClaw(sx, Math.min(top, y), sz, 0.8); await wait(0.2); setMsg('輪に届かなかった…。'); lastPlay.result = 'miss'; await moveClaw(sx, top, sz, 0.8); return; }
  let stopY = null; const down = 0.4 + (top - y) / 3.0; await tween(down, k => { if (stopY !== null) return; crane.pos.y = p0.y + (y - p0.y) * k; const q = hookRel(t); if (!passed && q.y < q.c.y + RING.r + RING.wire) { passed = true; if (q.d > -0.07 && q.d < HOOK.tipX + 0.07 && q.lat < RING.r + 0.05) { hit = true; stopY = crane.pos.y; } } }, smooth);
  const knock = k => { t.twist = clamp(t.twist * 0.6 + R(-k, k), -0.7, 0.7); const m = t.body.mass(); t.body.applyImpulse({ x: R(-0.5, 0.5) * m, y: 0, z: R(-0.5, 0.5) * m }, true); audio.play('tick'); }; Object.assign(lastPlay, { name: t.name });
  if (hit) { knock(0.5); crane.chain.vx *= -0.4; await wait(0.2); lastPlay.result = 'hit'; setMsg('輪の上に当たって、はじかれた…。'); await moveClaw(sx, top, sz, 0.9); return; }
  await wait(0.12); let rel = null; const ys = crane.pos.y; // 上昇: 釣り針の底が輪の上辺に触れた瞬間に、輪が口の中にあれば掛かる
  await new Promise(res => { tweens.add({ t: 0, dur: 0.75, fn(k) { crane.pos.y = ys + (top - ys) * 0.45 * k; }, e: k => k * k, cond() { const q = hookRel(t); if (q.y >= q.c.y + RING.r - RING.wire - 0.03) { rel = q; return true; } return false; }, res }); });
  const depth = rel ? HOOK.tipX - rel.d : 0, ok = rel && rel.d > 0.02 && depth > 0 && rel.up > 0.85 && rel.cos > 0.6 && rel.lat < (RING.r - RING.wire - 0.05) * rel.cos; Object.assign(lastPlay, { d: rel?.d, lat: rel?.lat });
  if (!ok) { if (rel && rel.lat < 0.4 && Math.abs(rel.d - 0.15) < 0.4) knock(0.35); lastPlay.result = 'pass'; setMsg(rel && rel.lat > 0.2 ? '奥行きがずれて、輪を外れた…。' : '揺れのタイミングが合わず、輪に入らなかった…。'); await moveClaw(sx, top, sz, 0.8); return; }
  const need = hookNeed(t), m = depth - need, r0 = V(0, t.ringTop + RING.lift + RING.r, 0), rot = crane.hook.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), t.yaw0));
  hold = { t, hook: true, rot, off: V(HOOK.tipX / 2, -HOOK.bowl, 0).sub(r0), sink: 0, sinkV: 0, tilt: 0, tiltV: 0, tiltTo: 0, seat: 1, axis: V(0, 0, 1) }; t.quiet = true; audio.play('clamp'); setMsg('掛かった！ そのまま…'); Object.assign(lastPlay, { depth, need });
  const lost = async () => { audio.play('slip'); hold.sinkV = 0.6; await wait(0.12); detach(); lastPlay.result = 'shallow'; setMsg(t.g >= 300 ? '掛かりが浅く、重さで外れた…。' : '掛かりが浅くて外れた…。'); }, dx = CHUTE.cx - HOOK.tipX / 2, dur = 1 + Math.hypot(CHUTE.cx - sx, CHUTE.cz - sz) * 0.32;
  if (depth < need * HOOK_RISE) { const T = 1.5, mv = moveClaw(sx, top, sz, T); await wait(T * clamp(0.3 + depth / need, 0.3, 0.8)); lastPlay.where = 'rise'; await lost(); await mv; await until(() => settled(t), 1.5); return; }
  if (m < 0) { // 持ち上がるが、移動の揺れで外れる。掛かりが深いほど遠くまで運べる
    await moveClaw(sx, top, sz, 1.5); const mv = moveClaw(dx, top, CHUTE.cz, dur); await wait(dur * (0.12 + 0.22 * (depth / need - HOOK_RISE) / (1 - HOOK_RISE))); lastPlay.where = 'travel'; await lost(); await mv; await until(() => settled(t), 1.5); return;
  }
  lastPlay.result = 'win'; await moveClaw(sx, top, sz, 1.5); t.col.setSensor(true); await moveClaw(dx, top, CHUTE.cz, dur); await wait(0.5); await dropInChute(t, top - 0.5);
}
/** 落ちた景品の後始末。立っていて輪に手が届くならそのまま。倒れたり届かなかったりすれば、元の場所の近くに立て直す */
function tidyHooks() {
  for (const t of targets) { if (!t.body || t.taken || t.p.y < -0.5) continue; const c = ringOf(t).c, up = V(0, 1, 0).applyQuaternion(t.q).y > 0.93 && t.p.y < t.base + 0.12, inside = c.x > -2.8 && c.x < 3.3 && c.z > LIM.z0 - 0.12 && c.z < LIM.z1 + 0.12 && !(t.p.x < CHUTE.x1 + 0.45 && t.p.z > CHUTE.z0 - 0.45); if (!up || !inside) standUp(t); }
}
function standUp(t) {
  const s = freeSpot(t, t.home.x, t.home.z) ?? t.home; t.body.setTranslation({ x: s.x, y: t.home.y + 0.05, z: s.z }, true); t.body.setRotation(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), t.yaw0), true);
  t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); t.body.setAngvel({ x: 0, y: 0, z: 0 }, true); t.twist = 0; setMsg('景品が倒れたり動いたりしたので、係員が立て直しました。');
}

// --- 橋渡し: 2本爪。横ずれと回転は、爪先が箱に当たった点へ力を加え、棒との摩擦も含めて物理エンジンに解かせる ---
const JZ = [-0.13, 0, 0.13];
/** 閉じる爪が箱を押す。先に当たった片爪が箱を寄せ、反対の爪も当たると釣り合って止まる。端に当たるほど向きも変わる */
function pushBox(dt) {
  const { t, F, hit } = bridge.jaw, cmd = bridge.jaw.cmd, m = V(), d = V(); if (!t.body) return;
  for (const i of [0, 1]) {
    const inside = o => { let n = 0; m.set(0, 0, 0); for (const z of JZ) if (t.col.containsPoint(crane.tip2(i, o, z, _p))) { m.add(_p); n++; } if (n) m.divideScalar(n); return n; };
    d.copy(crane.tip2(i, 0)).sub(crane.tip2(i, 1)).setY(0).normalize(); let o = cmd, k = 0, down = 0;
    if (bridge.jaw.top[i]) { crane.tip2(i, cmd, 0, _p); _p.y -= 0.07; if (t.col.containsPoint(_p)) { m.copy(_p); k = JAW.drag; down = JAW.press; hit[i] = 0.01; } } // 箱の上に乗った爪は、上面を引きずる
    else { while (o < 1 && inside(o)) o += 0.08; while (o > cmd && !inside(o - 0.01)) o -= 0.01; if (o > cmd) { o = Math.min(1, o); inside(o - 0.01); k = Math.min(1, (o - cmd) / 0.1); hit[i] = 1; } else hit[i] = 0; }
    crane.open[i] = o; if (!k) continue;
    const c = t.body.translation(), w = t.body.angvel(), l = t.body.linvel(), v = (l.x + w.y * (m.z - c.z)) * d.x + (l.z - w.y * (m.x - c.x)) * d.z, f = F * k * clamp(1 - v / JAW.speed, 0, 1) * dt; // 押す速さが上がるほど力が抜ける
    t.body.applyImpulseAtPoint({ x: d.x * f, y: -F * down * dt, z: d.z * f }, { x: m.x, y: m.y, z: m.z }, true);
  }
}
const yawOf = t => { const f = V(0, 0, 1).applyQuaternion(t.q); return Math.atan2(f.x, f.z); };
async function playBridge(sx, sz) {
  const { t } = bridge, tipY = 1.61, p00 = t.p.clone(), yaw0 = yawOf(t), hx = BRIDGE_DIM[0] / 2, hz = BRIDGE_DIM[1] / 2; setMsg('アーム下降中…');
  const tops = [1, -1].map(s => Math.max(...JZ.map(z => ray(sx + s * 1.107, sz + z)))), top = tops.map(y => y > t.p.y + 0.2), y = Math.min(REST_Y, (top.some(Boolean) ? Math.max(...tops) + 0.02 : t.p.y - 0.02) + tipY); // 爪の真下に箱があれば、上に乗って止まる
  await moveClaw(sx, y, sz, 0.35 + (REST_Y - y) / 3); await wait(0.2); const F = armForce(credit.bridge, t), step = BRIDGE_STEP[F.stage] * 480 / t.g; lastPlay.stage = F.stage;
  const jaw = bridge.jaw = { t, F: JAW.push * F.grip / ARM.weak.grip, cmd: 1, top, hit: [0, 0] }; await tween(0.9, k => { jaw.cmd = 1 - k; }, k => k); await wait(0.1); bridge.jaw = null; audio.play('clamp');
  const loc = V(sx, t.p.y, sz).sub(t.p).applyQuaternion(t.q.clone().invert()), grip = Math.floor(jaw.hit[0]) + Math.floor(jaw.hit[1]), k = grip === 2 ? 1 : grip ? JAW.single : 0; lastPlay.grip = grip;
  if (k) { // 挟んだ端を持ち上げて下ろす。箱は長い辺の向きに、持ち上げた端と反対側へ少し滑る。片爪だけだと持ち上がりは小さい
    const push = step * k * 1.35 * (Math.random() < 0.18 ? 0.35 : 1), end = clamp(loc.z / hz, -1, 1), dirZ = Math.abs(end) < 0.12 ? (Math.random() < 0.5 ? -1 : 1) * 0.35 : -Math.sign(end) * (0.45 + Math.abs(end) * 0.55);
    const p0 = t.p.clone(), q0 = t.q.clone(), lift = k * (0.16 + Math.abs(end) * 0.3 * (F.stage === 'strong' ? 1.1 : F.stage === 'mid' ? 0.85 : 0.7)), ax = V(1, 0, 0).applyQuaternion(q0).setY(0).normalize(), fz = V(0, 0, 1).applyQuaternion(q0).setY(0).normalize(), tgt = V(), qt = new THREE.Quaternion(), Tm = 0.75;
    const drive = k => { if (!t.body) return; const up = Math.sin(Math.min(1, k * 1.25) * Math.PI) * lift; tgt.copy(p0).addScaledVector(fz, dirZ * push * 0.72 * k); tgt.y += up * 0.62; qt.copy(q0).premultiply(_d.setFromAxisAngle(ax, -Math.sign(end || 1) * up * 0.5)); const c = t.body.translation(), r = t.body.rotation(); t.body.setLinvel({ x: (tgt.x - c.x) * 20, y: (tgt.y - c.y) * 20, z: (tgt.z - c.z) * 20 }, true); _d.set(-r.x, -r.y, -r.z, r.w).premultiply(qt); if (_d.w < 0) _d.set(-_d.x, -_d.y, -_d.z, -_d.w); t.body.setAngvel({ x: _d.x * 30, y: _d.y * 30, z: _d.z * 30 }, true); };
    const cy = crane.pos.y; await tween(Tm, k => { drive(k); crane.pos.y = cy + Math.sin(Math.min(1, k * 1.25) * Math.PI) * lift * 0.9; }, k => k); audio.play('tick');
  } else await wait(0.2);
  openClaw(1, 0.45); await wait(0.2); const m = moveClaw(sx, REST_Y, sz, 1); await m; await until(() => settled(t) || t.p.y < 1.2, 2.2);
  const mx = t.p.x - p00.x, turn = yawOf(t) - yaw0; Object.assign(lastPlay, { dx: mx, dz: t.p.z - p00.z, turn });
  if (t.p.y < 2) { setMsg('箱が棒の間から落ちた！'); await until(() => settled(t), 1.2); t.taken = true; cabinet.bumpFlap(); await winPrize(modePrize); await wait(2); removeBody(t); spawnBridge(); }
  else if (Math.abs(V(0, 0, 1).applyQuaternion(t.q).y) > 0.2) setMsg('箱が傾いて、棒に引っかかった！ あと一押し。');
  else setMsg(jaw.hit.every(h => !h) ? '爪が箱に掛からなかった。箱の端を狙おう。' : Math.abs(mx) > 0.02 || Math.abs(turn) > 0.02 ? `箱が${mx > 0 ? '右' : '左'}へ少し寄った。寄せるほど向きも変わっていくよ。` : k ? '少しずれた。左右にずらしてつかむと、片方の爪で箱を寄せられるよ。' : '箱はほとんど動かなかった。もう少し端を狙うか、左右にずらしてみよう。');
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
function resetAll() { if (busy) return; spent = 0; won = []; credit = {}; updateStats(); setup(); }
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

if (DEBUG) window.__game = { THREE, scene, camera, crane, cabinet, FIELD, PRIZES, renderer, get dyn() { return dyn; }, get targets() { return targets; }, get won() { return won; }, get credit() { return credit; }, get busy() { return busy; }, get spent() { return spent; }, get holes() { return holes; }, get mode() { return mode; }, get hold() { return hold; }, play, setView: k => { setView(k); snapView = true; }, invest: n => { credit[mode] = n; }, TUNE, JAW, BRIDGE_STEP, SLIP, ARM, held, HOOK, ringOf, ceiling, setup, get last() { return lastPlay; }, get balls() { return targets; },
  manual: v => { manual = v; }, async advance(s) { for (let i = 0; i < s * 60; i++) { tick(1 / 60); await null; await null; await null; await null; } }, draw: (dt = 1 / 60) => render(dt, performance.now() / 1000),
  /** 盤面だけの検査: k 個の玉を器に入れて (dx,dz) で放す。プールの玉は取り除いてある前提 */
  clearPit() { for (const t of [...targets]) removeBody(t); targets = []; },
  async boardTest(dx, dz, k) {
    busy = true;
    crane.pos.set(dx, boardY(dx) + DROP, dz); crane.jaw = 0; crane.sync(0); moveJaws(true); await this.advance(0.1); const got = []; for (let i = 0; i < k; i++) { const t = addBody(new THREE.Group(), BALL, dx + (i > 1 ? (i % 2 ? -0.16 : 0.16) : R(-0.02, 0.02)), crane.pos.y - 1.38 + (i > 1 ? 0.55 : 0), dz + (i % 2 ? 0.28 : -0.28) + R(-0.02, 0.02)); t.idx = 0; got.push(t); targets.push(t); } await this.advance(0.5);
    cradle = 'hold'; await this.advance(0.2); let end = false; releaseBalls(got).then(() => { end = true; }); let n = 0; while (!end && n++ < 200) await this.advance(0.1); await this.advance(0.2); const win = got.some(t => holeOf(t)?.win); for (const t of [...targets]) if (!holeOf(t) || holeOf(t).win) { removeBody(t); targets.splice(targets.indexOf(t), 1); } busy = false; return { win, filled: targets.length, end };
  },
  /** 床・空中の格子点がカメラから不透明物に遮られず見えるか */
  sight() { updateCamera(0); camera.updateMatrixWorld(); scene.updateMatrixWorld(true); const rc = new THREE.Raycaster(), solid = []; cabinet.root.traverseVisible(o => { if (!o.isMesh) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!m.transparent || m.opacity > 0.4) solid.push(o); }); let n = 0, ok = 0, off = 0; const bad = []; for (let x = -4.3; x <= 4.31; x += 0.43) for (let z = -3; z <= 3.01; z += 0.5) for (const y of [0.15, 1.5, 3, 5]) { const p = V(x, y, z), q = p.clone().project(camera); n++; if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1) { off++; continue; } const d = p.clone().sub(camera.position), L = d.length(); rc.set(camera.position, d.normalize()); rc.far = L - 0.05; rc.near = 0.1; rc.intersectObjects(solid, false).length ? bad.push([x, y, z].map(v => +v.toFixed(1))) : ok++; } return { n, ok, off, bad: bad.slice(0, 6), nbad: bad.length }; } };
