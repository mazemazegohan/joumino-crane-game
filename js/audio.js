// Web Audio だけで鳴らす効果音と店内 BGM
let ac, master, motor, on = true, bgmTimer;
const f = n => 440 * 2 ** ((n - 69) / 12);
function tone(freq, t, dur, { type = 'triangle', vol = 0.12, to } = {}) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(t, dur, vol, freq) { const b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2; const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; q.type = 'lowpass'; q.frequency.value = freq; g.gain.value = vol; s.connect(q).connect(g).connect(master); s.start(t); }
const MEL = [72, 0, 76, 79, 0, 76, 81, 79, 77, 0, 76, 74, 0, 71, 74, 0, 72, 0, 76, 79, 0, 84, 83, 79, 81, 79, 77, 74, 72, 0, 67, 0], BASS = [48, 53, 55, 48];
let step = 0, next = 0;
function schedule() { if (!on || ac.state !== 'running') return; if (next < ac.currentTime) next = ac.currentTime + 0.05; while (next < ac.currentTime + 0.4) { const n = MEL[step % 32]; if (n) tone(f(n), next, 0.17, { type: 'square', vol: 0.011 }); if (step % 4 === 0) tone(f(BASS[(step >> 3) % 4]), next, 0.24, { vol: 0.035 }); if (step % 4 === 2) noise(next, 0.04, 0.022, 7000); next += 0.15; step++; } }
export const audio = {
  unlock() {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); master = ac.createGain(); master.gain.value = on ? 1 : 0; master.connect(ac.destination);
      const o = ac.createOscillator(), o2 = ac.createOscillator(), q = ac.createBiquadFilter(); motor = ac.createGain(); motor.gain.value = 0; o.type = 'sawtooth'; o.frequency.value = 92; o2.type = 'square'; o2.frequency.value = 187; q.type = 'lowpass'; q.frequency.value = 520; o.connect(q); o2.connect(q); q.connect(motor).connect(master); o.start(); o2.start(); bgmTimer = setInterval(schedule, 150); }
    if (ac.state === 'suspended') ac.resume();
  },
  toggle() { on = !on; if (master) master.gain.value = on ? 1 : 0; return on; },
  motor(v) { if (motor) motor.gain.setTargetAtTime(Math.min(1, v / 3) * 0.035, ac.currentTime, 0.05); },
  play(n) { if (!ac || !on) return; const t = ac.currentTime + 0.01;
    ({ coin() { tone(1568, t, 0.09, { vol: 0.08 }); tone(2093, t + 0.08, 0.28, { vol: 0.08 }); }, clamp() { noise(t, 0.09, 0.25, 1800); tone(170, t, 0.08, { type: 'square', vol: 0.05, to: 90 }); }, slip() { tone(620, t, 0.42, { vol: 0.07, to: 170 }); }, thud() { noise(t, 0.14, 0.32, 420); tone(105, t, 0.16, { vol: 0.16, to: 52 }); }, tick() { tone(900, t, 0.04, { vol: 0.04 }); }, bounce() { tone(1150, t, 0.05, { vol: 0.06, to: 760 }); },
      win() { [72, 76, 79, 84, 79, 84, 88].forEach((k, i) => { tone(f(k), t + i * 0.1, 0.3, { type: 'square', vol: 0.045 }); tone(f(k - 12), t + i * 0.1, 0.3, { vol: 0.08 }); }); } })[n]?.(); },
};
document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });
