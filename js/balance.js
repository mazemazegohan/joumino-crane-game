// 難易度と採算の設定。根拠は docs/research2.md。ここの値は画面には出さない。
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.PI * 2 * Math.random());
export const COST_RATE = 0.3;    // 仕入原価 ÷ 想定販売価格
export const TARGET_RATE = 0.25; // 仕入原価 ÷ 売上。この原価率になる売上で強アームに切り替わる
/** 強アームになる投入額（天井）。想定販売価格 × 1.2 */
export const ceiling = p => p.price * COST_RATE / TARGET_RATE;

/** 3本爪の保持力(gf)。掴む > 持ち上げ > 運ぶ の順に弱い */
export const ARM = {
  weak:   { grip: 430,  lift: 330,  carry: 135, sd: 0.13 },
  mid:    { grip: 520,  lift: 400,  carry: 165, sd: 0.13 },
  strong: { grip: 1250, lift: 1100, carry: 900, sd: 0.10 },
};
const LUCKY = 0.012; // 天井前でも、まれに緩まず運べる
export function armForce(credit, prize) {
  const k = credit / ceiling(prize), stage = k >= 1 || Math.random() < LUCKY ? 'strong' : k >= 0.6 ? 'mid' : 'weak', a = ARM[stage], n = Math.max(0.6, 1 + gauss() * a.sd);
  return { stage, grip: a.grip * n, lift: a.lift * n, carry: a.carry * n };
}
/** 保持力 ÷ 必要な力。off は爪の中心から重心までの水平距離 */
export function judge(F, t, off) {
  if (t.scoop) return { grip: Infinity, lift: Infinity, carry: Infinity, tilt: 0, fail: '' }; // 玉(2.7g)は力不足の対象外
  const r = off / t.size, need = t.g * t.slip * (r < 0.1 ? 0.85 : 1 + 0.5 * r + 2.4 * r * r), q = { grip: F.grip / need, lift: F.lift / need, carry: F.carry / need };
  q.tilt = Math.min(1.1, 2.6 * t.g * off / F.lift); // 重心のずれ × 重さ が傾きになる。軽い景品はほとんど傾かない
  q.fail = q.grip < 1 ? 'grip' : q.tilt > 0.62 ? 'tilt' : q.lift < 1 ? 'lift' : q.carry < 1 ? 'carry' : ''; return q;
}
/** フックが外れないために必要な掛かりの深さ（針の口は 0.24）。重いほど深く要る */
export const hookNeed = t => 0.122 + 0.07 * t.g / 500 + Math.abs(gauss()) * 0.02;
/** 橋渡し: 1手で箱(480g)がずれる量 */
export const BRIDGE_STEP = { weak: 0.037, mid: 0.05, strong: 0.09 };
