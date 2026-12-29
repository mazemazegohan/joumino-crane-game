import * as THREE from 'three';
export const LOGO = '"Dela Gothic One","Hiragino Sans","Noto Sans JP",sans-serif';
export const GOTHIC = '"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif';

export function canvasTex(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export const memo = f => { let v; return () => v ??= f(); };
export function outlined(x, s, px, py, fill, stroke, lw) {
  x.lineJoin = 'round'; x.strokeStyle = stroke; x.lineWidth = lw; x.strokeText(s, px, py); x.fillStyle = fill; x.fillText(s, px, py);
}
export function star(x, cx, cy, r, inner = 0.45, n = 5, rot = -Math.PI / 2) {
  x.beginPath();
  for (let i = 0; i < n * 2; i++) { const q = i % 2 ? r * inner : r, a = rot + i * Math.PI / n; x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
  x.closePath();
}
function grain(x, w, h, a) {
  const d = x.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * a; d.data[i] += n; d.data[i+1] += n; d.data[i+2] += n; }
  x.putImageData(d, 0, 0);
}

// 床: 乳白アクリル板。目地・使用感のあるこすれ・四隅の陰り
export const floorTex = memo(() => canvasTex(1024, 768, (x, w, h) => {
  x.fillStyle = '#f0e4d8'; x.fillRect(0, 0, w, h);
  const s = 64;
  for (let j = 0; j < h / s; j++) for (let i = 0; i < w / s; i++) if ((i + j) % 2) { x.fillStyle = '#eac3bd'; x.fillRect(i * s, j * s, s, s); }
  x.strokeStyle = 'rgba(120,60,50,.10)'; x.lineWidth = 1.5;
  for (let i = 0; i <= w; i += s) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); }
  for (let j = 0; j <= h; j += s) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); }
  for (let i = 0; i < 90; i++) {
    x.strokeStyle = `rgba(${i % 2 ? '255,255,255' : '110,70,60'},${Math.random() * 0.08})`; x.lineWidth = Math.random() * 2;
    const a = Math.random() * w, b = Math.random() * h; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + 60 * Math.random(), b + 40, a + 160 * (Math.random() - 0.5), b + 120 * (Math.random() - 0.5)); x.stroke();
  }
  for (const [x0, y0, x1, y1] of [[0,0,0,130],[0,h,0,h-90],[0,0,110,0],[w,0,w-110,0]]) {
    const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(70,25,30,.42)'); g.addColorStop(1, 'rgba(70,25,30,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  grain(x, w, h, 7);
}));

// 背面パネル: 印刷された化粧板
export const backTex = memo(() => canvasTex(1024, 800, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff4df'); g.addColorStop(0.62, '#ffd9bd'); g.addColorStop(1, '#f2a891'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.save(); x.translate(w / 2, h * 0.47);
  for (let i = 0; i < 28; i++) if (i % 2) { x.fillStyle = 'rgba(232,74,60,.17)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 1100, i * Math.PI / 14, (i + 1) * Math.PI / 14); x.fill(); }
  x.restore();
  for (const [a, b, r, c] of [[110,130,40,'#2ba6a4'],[914,150,46,'#f6b92f'],[80,560,30,'#f6b92f'],[950,560,34,'#2ba6a4'],[250,650,22,'#e8463a'],[790,660,24,'#e8463a'],[260,70,20,'#e8463a'],[770,60,18,'#e8463a']]) { x.fillStyle = c; star(x, a, b, r); x.fill(); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(w / 2, h * 0.36); x.rotate(-0.05);
  x.font = `150px ${LOGO}`; outlined(x, '上ミノ', 0, -76, '#e8463a', '#7a1712', 34); outlined(x, '上ミノ', 0, -76, '#e8463a', '#fff', 20);
  x.font = `104px ${LOGO}`; outlined(x, 'クレーン', 0, 70, '#f6b92f', '#7a1712', 30); outlined(x, 'クレーン', 0, 70, '#f6b92f', '#fff', 16);
  x.restore();
  x.font = `700 26px ${GOTHIC}`; x.fillStyle = '#a13a2c'; x.fillText('ねらって、つかんで、もって帰ろう。', w / 2, h * 0.63);
  const s = x.createLinearGradient(0, h, 0, h - 170); s.addColorStop(0, 'rgba(90,25,20,.45)'); s.addColorStop(1, 'rgba(90,25,20,0)'); x.fillStyle = s; x.fillRect(0, 0, w, h);
}));

export const marqueeTex = memo(() => canvasTex(1024, 160, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff5a43'); g.addColorStop(1, '#d9281f'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,255,255,.13)'; for (let i = -2; i < 24; i += 2) { x.beginPath(); x.moveTo(i * 50, 0); x.lineTo(i * 50 + 50, 0); x.lineTo(i * 50 - 10, h); x.lineTo(i * 50 - 60, h); x.fill(); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `92px ${LOGO}`; outlined(x, '上ミノ・クレーン', w / 2, h / 2, '#fff8e4', '#7a1712', 22);
  x.fillStyle = '#ffd15c'; star(x, 74, h / 2, 40); x.fill(); star(x, w - 74, h / 2, 40); x.fill();
}));

export const deckTex = memo(() => canvasTex(1024, 256, (x, w, h) => {
  x.fillStyle = '#f7f3ea'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#e8463a'; x.fillRect(0, h - 34, w, 34); x.fillStyle = '#f6b92f'; x.fillRect(0, h - 44, w, 10);
  x.font = `700 24px ${GOTHIC}`; x.textAlign = 'center'; x.fillStyle = '#7a1712';
  x.fillText('よこ', 440, 52); x.fillText('おく', 570, 52); x.fillText('つかむ', 712, 52); x.fillText('1プレイ 100円', 902, 52);
}));

// ---- 景品のパッケージ ----
function mageArt(x, cx, cy, s) {
  x.save(); x.translate(cx, cy); x.scale(s, s);
  x.fillStyle = '#3b3477'; x.beginPath(); x.moveTo(-70, 120); x.quadraticCurveTo(-50, 10, 0, 0); x.quadraticCurveTo(50, 10, 70, 120); x.fill();
  x.fillStyle = '#d98a4b'; x.beginPath(); x.ellipse(0, -20, 62, 56, 0, 0, 7); x.fill();
  x.fillStyle = '#ffe3d0'; x.beginPath(); x.ellipse(0, -8, 47, 42, 0, 0, 7); x.fill();
  x.fillStyle = '#d98a4b'; x.beginPath(); x.moveTo(-50, -14); x.quadraticCurveTo(-38, -60, 0, -58); x.quadraticCurveTo(38, -60, 50, -14); x.lineTo(28, -28); x.lineTo(10, -14); x.lineTo(-8, -30); x.lineTo(-28, -14); x.fill();
  for (const e of [-19, 19]) { x.fillStyle = '#2b2350'; x.beginPath(); x.ellipse(e, 0, 7, 11, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(e + 2, -4, 3, 0, 7); x.fill(); x.fillStyle = 'rgba(240,120,110,.6)'; x.beginPath(); x.ellipse(e * 1.7, 14, 8, 5, 0, 0, 7); x.fill(); }
  x.strokeStyle = '#a14b3d'; x.lineWidth = 3; x.beginPath(); x.arc(0, 11, 7, 0.2, 2.9); x.stroke();
  x.fillStyle = '#4a4196'; x.beginPath(); x.ellipse(0, -50, 88, 17, -0.06, 0, 7); x.fill(); x.beginPath(); x.moveTo(-50, -54); x.quadraticCurveTo(-20, -130, 38, -146); x.quadraticCurveTo(24, -110, 48, -56); x.fill();
  x.strokeStyle = '#f6b92f'; x.lineWidth = 9; x.beginPath(); x.moveTo(-47, -62); x.quadraticCurveTo(0, -46, 46, -64); x.stroke();
  x.restore();
}
const night = (x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2a2f6e'); g.addColorStop(0.55, '#5b4aa8'); g.addColorStop(1, '#e58fa8'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,240,190,.9)'; for (let i = 0; i < 46; i++) { star(x, (i * 137) % w, (i * 89) % h, 2 + (i * 7) % 6, 0.35, 4); x.fill(); } };

export const figBox = {
  front: memo(() => canvasTex(512, 720, (x, w, h) => { night(x, w, h);
    x.fillStyle = '#fff'; x.fillRect(0, h - 128, w, 128); x.fillStyle = '#f6b92f'; x.fillRect(0, h - 134, w, 8);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `50px ${LOGO}`; x.fillStyle = '#3b3477'; x.fillText('見習い魔法使い', w / 2, h - 84, w - 50);
    x.font = `700 22px ${GOTHIC}`; x.fillStyle = '#6a6296'; x.fillText('ミルカ  完成品フィギュア  全高約17cm', w / 2, h - 34);
    x.fillStyle = '#e8463a'; x.fillRect(20, 0, 116, 44); x.fillStyle = '#fff'; x.font = `700 20px ${GOTHIC}`; x.fillText('PRIZE', 78, 24);
  })),
  side: memo(() => canvasTex(360, 720, (x, w, h) => { night(x, w, h); mageArt(x, w / 2, h * 0.45, 1.5);
    x.save(); x.translate(w / 2, h * 0.76); x.textAlign = 'center'; x.font = `42px ${LOGO}`; outlined(x, 'ミルカ', 0, 0, '#fff', '#2a2f6e', 12); x.restore();
    x.fillStyle = '#fff'; x.fillRect(0, h - 76, w, 76); x.fillStyle = '#555'; x.font = `16px ${GOTHIC}`; x.fillText('対象年齢 15才以上', 24, h - 44); x.fillText('材質 PVC・ABS', 24, h - 20); })),
  back: memo(() => canvasTex(512, 720, (x, w, h) => { x.fillStyle = '#ece8f8'; x.fillRect(0, 0, w, h); x.fillStyle = '#3b3477'; x.fillRect(0, 0, w, 110); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `42px ${LOGO}`; x.fillText('見習い魔法使い ミルカ', w / 2, 70, w - 40);
    for (let i = 0; i < 3; i++) { x.fillStyle = ['#ffd9bd', '#c9e8e2', '#f6d98a'][i]; x.fillRect(30 + i * 156, 150, 140, 220); mageArt(x, 100 + i * 156, 290, 0.62); }
    x.fillStyle = '#8a84aa'; for (let i = 0; i < 7; i++) x.fillRect(36, 420 + i * 22, 300 - (i * 47) % 110, 7);
    x.fillStyle = '#fff'; x.fillRect(356, 590, 130, 90); x.fillStyle = '#111'; for (let i = 0; i < 34; i++) if ((i * 7) % 5 < 3) x.fillRect(366 + i * 3.3, 600, (i * 3) % 3 + 1, 66); })),
  top: memo(() => canvasTex(512, 360, (x, w, h) => { night(x, w, h); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `56px ${LOGO}`; outlined(x, '見習い魔法使い', w / 2, h / 2, '#fff', '#2a2f6e', 14); })),
};
function chip(x, cx, cy, r, a) { x.save(); x.translate(cx, cy); x.rotate(a); const g = x.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r); g.addColorStop(0, '#ffe08a'); g.addColorStop(0.8, '#f0ad3c'); g.addColorStop(1, '#c97a1e'); x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, r, r * 0.72, 0, 0, 7); x.fill(); x.strokeStyle = 'rgba(150,80,10,.4)'; x.lineWidth = 2; for (let i = -2; i < 3; i++) { x.beginPath(); x.moveTo(i * r * 0.3, -r * 0.55); x.quadraticCurveTo(i * r * 0.3 + 6, 0, i * r * 0.3, r * 0.55); x.stroke(); } x.restore(); }
export const snack = {
  front: memo(() => canvasTex(640, 512, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, 420); g.addColorStop(0, '#ffe25e'); g.addColorStop(1, '#f39a1c'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#d6301f'; x.beginPath(); x.ellipse(w / 2, 170, 285, 112, -0.05, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 9; x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(w / 2, 168); x.rotate(-0.05); x.font = `82px ${LOGO}`; outlined(x, 'ザクチップ', 0, -8, '#fff', '#7a1712', 14); x.font = `700 28px ${GOTHIC}`; x.fillStyle = '#ffe25e'; x.fillText('うすしお味  BIGパック', 0, 62); x.restore();
    [[120,370,74,.3],[250,410,82,-.4],[395,385,78,.2],[520,400,80,-.6],[190,460,70,.9],[330,470,76,.1],[470,476,72,.5]].forEach(a => chip(x, ...a));
    x.fillStyle = '#1f7a4d'; x.fillRect(0, 0, 150, 42); x.fillStyle = '#fff'; x.font = `700 22px ${GOTHIC}`; x.fillText('12袋入', 75, 23); })),
  side: memo(() => canvasTex(360, 512, (x, w, h) => { x.fillStyle = '#d6301f'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffe25e'; x.fillRect(0, h - 70, w, 70); x.save(); x.translate(w / 2, h / 2 - 30); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `74px ${LOGO}`; x.fillStyle = '#fff'; x.fillText('ザクチップ', 0, 0, 400); x.restore(); chip(x, 90, h - 40, 48, .4); chip(x, 260, h - 46, 52, -.3); })),
  top: memo(() => canvasTex(640, 360, (x, w, h) => { x.fillStyle = '#f7b52c'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(120,60,0,.35)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke(); x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(0, h / 2 - 34, w, 68); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `60px ${LOGO}`; x.fillStyle = '#d6301f'; x.fillText('ザクチップ', w / 2, h / 2); })),
};

export const basket = {
  map: memo(() => canvasTex(1024, 512, (x, w, h) => { x.fillStyle = '#cf6a2c'; x.fillRect(0, 0, w, h); grain(x, w, h, 20); lines(x, w, h, '#241712', 9); x.font = `46px ${LOGO}`; x.textAlign = 'center'; x.fillStyle = '#241712'; x.fillText('JOUMINO', w * 0.375, h * 0.4); })),
  bump: memo(() => canvasTex(1024, 512, (x, w, h) => { x.fillStyle = '#555'; x.fillRect(0, 0, w, h); for (let j = 0; j < h; j += 8) for (let i = 0; i < w; i += 8) { x.fillStyle = '#bbb'; x.beginPath(); x.arc(i + (j / 8 % 2) * 4, j, 2.6, 0, 7); x.fill(); } lines(x, w, h, '#000', 10); }, { srgb: false })),
};
function lines(x, w, h, c, lw) { x.strokeStyle = c; x.lineWidth = lw; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); for (let i = 0; i < 4; i++) { x.moveTo(i * w / 4, 0); x.lineTo(i * w / 4, h); } x.stroke(); for (const s of [1, -1]) { x.beginPath(); for (let i = 0; i <= w; i += 8) x.lineTo(i, h / 2 + s * h * (0.24 + 0.1 * Math.cos(i / w * Math.PI * 4))); x.stroke(); } }

export const eyeTex = memo(() => canvasTex(512, 256, (x, w, h) => {
  x.clearRect(0, 0, w, h);
  for (const s of [-1, 1]) { const c = w / 2 + s * 92;
    const g = x.createLinearGradient(0, 70, 0, 180); g.addColorStop(0, '#2a2350'); g.addColorStop(0.55, '#5a4ab0'); g.addColorStop(1, '#a99bf0');
    x.fillStyle = '#fff'; x.beginPath(); x.ellipse(c, 128, 36, 50, 0, 0, 7); x.fill();
    x.fillStyle = g; x.beginPath(); x.ellipse(c - s * 2, 130, 30, 46, 0, 0, 7); x.fill(); x.fillStyle = '#17122e'; x.beginPath(); x.ellipse(c - s * 2, 132, 13, 22, 0, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.ellipse(c + 10, 106, 11, 14, 0, 0, 7); x.fill(); x.beginPath(); x.arc(c - 12, 156, 5, 0, 7); x.fill();
    x.strokeStyle = '#3a2418'; x.lineCap = 'round'; x.lineWidth = 11; x.beginPath(); x.arc(c, 128, 47, Math.PI * 1.16, Math.PI * 1.84); x.stroke();
    x.lineWidth = 6; x.strokeStyle = '#a05c30'; x.beginPath(); x.arc(c, 104, 56, Math.PI * 1.32, Math.PI * 1.68); x.stroke();
    x.fillStyle = 'rgba(244,120,110,.45)'; x.beginPath(); x.ellipse(c + s * 34, 196, 26, 13, 0, 0, 7); x.fill(); }
  x.strokeStyle = '#a14b3d'; x.lineWidth = 6; x.beginPath(); x.arc(w / 2, 194, 17, 0.3, 2.84); x.stroke();
}));
export const tagTex = memo(() => canvasTex(128, 160, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8463a'; x.fillRect(0, 0, w, 60); x.textAlign = 'center'; x.font = `26px ${LOGO}`; x.fillStyle = '#fff'; x.fillText('上ミノ', w / 2, 40); x.fillStyle = '#888'; for (let i = 0; i < 4; i++) x.fillRect(18, 80 + i * 17, 92 - i * 12, 6); }));
