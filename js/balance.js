// 難易度と採算の設定。根拠は docs/research2.md。ここの値は画面には出さない。
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.PI * 2 * Math.random());
export const COST_RATE = 0.3;    // 仕入原価 ÷ 想定販売価格
export const TARGET_RATE = 0.25; // 仕入原価 ÷ 売上。この原価率になる売上で強アームに切り替わる
/** 強アームになる投入額（天井）。想定販売価格 × 1.2 */
export const ceiling = p => p.price * COST_RATE / TARGET_RATE;

/**
 * 3本爪の保持力(gf)。フェーズごとに別の強さを持つ。掴む > 上昇(rise) > 移動(travel)
 * 上昇はしっかり持ち上がるが、移動中は弱く、揺れると滑る。
 */
export const ARM = {
  weak:   { grip: 860,  rise: 740,  travel: 130, sd: 0.13 },
  mid:    { grip: 960,  rise: 830,  travel: 160, sd: 0.13 },
  strong: { grip: 1350, rise: 1200, travel: 950, sd: 0.10 },
};
/** 移動中の滑り。sd: 移動の力のばらつき / jolt: 上がりきった衝撃で外れる移動力の比 / sway: 揺れ1radごとの負荷増 / base, rate: 力不足のとき滑る速さ */
export const SLIP = { sd: 0.25, jolt: 0.3, sway: 1.2, base: 0.6, rate: 3 };
const LUCKY = 0.012; // 天井前でも、まれに緩まず運べる
export function armForce(credit, prize) {
  const k = credit / ceiling(prize), stage = k >= 1 || Math.random() < LUCKY ? 'strong' : k >= 0.6 ? 'mid' : 'weak', a = ARM[stage], n = Math.max(0.6, 1 + gauss() * a.sd);
  return { stage, grip: a.grip * n, rise: a.rise * n, travel: a.travel * (stage === 'strong' ? n : Math.max(0.4, 1 + gauss() * SLIP.sd)) }; // 移動の力は上昇と別にばらつく
}
/** 保持力 ÷ 必要な力。off は爪の中心から重心までの水平距離 */
export function judge(F, t, off) {
  const r = off / t.size, need = t.g * t.slip * (r < 0.1 ? 0.85 : 1 + 0.5 * r + 2.4 * r * r), q = { grip: F.grip / need, rise: F.rise / need, travel: F.travel / need };
  q.tilt = Math.min(1.1, 2.6 * t.g * off / F.rise); // 重心のずれ × 重さ が傾きになる。軽い景品はほとんど傾かない
  q.fail = q.grip < 1 ? 'grip' : q.tilt > 0.62 ? 'tilt' : q.rise < 1 ? 'rise' : ''; return q; // 移動中の成否は、揺れを見ながら slipSpeed で決まる
}
/** 移動中に爪から滑る速さ(1で抜け落ちる)。ratio: 移動の保持力 ÷ 必要な力 */
export const slipSpeed = (ratio, sway) => { const over = (1 + SLIP.sway * sway) / ratio - 1; return over > 0 ? SLIP.base + SLIP.rate * over : 0; };
/** フックが外れないために必要な掛かりの深さ（針の口は 0.24）。重いほど深く要る */
export const hookNeed = t => 0.124 + 0.07 * t.g / 500 + Math.abs(gauss()) * 0.02;
/** 上昇だけなら、この割合の深さで足りる。残りは移動の揺れで外れる */
export const HOOK_RISE = 0.45;
/**
 * 橋渡しの2本爪が箱の横腹を押す力。push: 弱アームの力（箱と棒の摩擦に近い大きさ。端なら動き、重心の真横ではほぼ動かない）
 * speed: 押しながら進める速さの上限 / drag: 爪が箱の上に乗ったとき、上面を引きずる力の比 / press: 同じく真下へ押す力の比
 */
export const JAW = { push: 18, speed: 0.3, drag: 1.1, press: 0.3, single: 0.5 };
/** 橋渡し: 1手で箱(480g)が前後にずれる量 */
export const BRIDGE_STEP = { weak: 0.037, mid: 0.05, strong: 0.09 };
