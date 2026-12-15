// ระดับการ์ดทักษะ A-Level (ข้อ 8 ของสเปก) — พอร์ตจากเครื่องคำนวณอ้างอิงที่ตรงกับสูตรในชีต "A-Level คู่ขนาน – ข้อมูลระบบ"
//   ผ่าน/ไม่ผ่าน = ร้อยละรวมของสองชุดในรอบ (combined) · รอบ 8A: ชุด 1–2 ตั้งระดับ · รอบ 8B: ชุด 3–4 ปรับ (จาก 🟢 ลดต่ำสุดถึง 🟡 · ⚪ คงระดับเดิม) · ชุด 5 รายงานอย่างเดียว · ชุด 6 สำรอง
//   ไม่มีเฉลยในไฟล์นี้: รับผลรายข้อ (ตอบแล้ว/ถูก/รหัสความผิดพลาด) ที่เซิร์ฟเวอร์ตรวจมาแล้ว
export type CardLevel = 'red' | 'orange' | 'yellow' | 'green' | 'white';

export const CARD_LABEL: Record<CardLevel, string> = {
  red: 'พัฒนาเร่งด่วน',
  orange: 'พัฒนาตามลำดับ',
  yellow: 'อยู่ระหว่างติดตาม',
  green: 'ผ่านเกณฑ์',
  white: 'รอประเมินเพิ่มเติม',
};
export const CARD_EMOJI: Record<CardLevel, string> = { red: '🔴', orange: '🟠', yellow: '🟡', green: '🟢', white: '⚪' };

export interface CardRules {
  passRate: number;   // B4 สัดส่วนที่ทำได้ต่อชุดจึงผ่าน
  highWeight: number; // B5 น้ำหนักสูง (แยก 🔴/🟠)
  minN: number;       // B6 จำนวนครั้งที่โผล่ขั้นต่ำ
  dhYellow: number;   // B7 เลือกตัวลวงตั้งแต่กี่ครั้งจึงเป็น 🟡
  dhGreen: number;    // B8 เลือกตัวลวงได้ไม่เกินกี่ครั้งยังเป็น 🟢
  countPrereq: number; // B9 นับทักษะประกอบ (1/0)
  cum14: boolean;     // B10 กลุ่มที่ตั้งต้นเป็น ⚪ ให้ประเมินรอบ 8B จากชุด 1–4 รวมกัน
  /** ตัดสินผ่านจากร้อยละรวมของชุดในรอบเดียวกัน (ชุด 1–2 หรือ 3–4) — ครูวรวุฒิตัดสิน 14 ธ.ค. 2569
   *  เพราะสองชุดทำต่อกันโดยไม่มีการสอนคั่น จึงเป็นการวัดครั้งเดียว · false = ต้องผ่านทีละชุด (สูตรเดิมในชีต) */
  combined: boolean;
}
/** ค่าที่ครูวรวุฒิเลือก (CardRules ในชีต 14 ธ.ค. 2569) */
export const DEFAULT_RULES: CardRules = { passRate: 0.7, highWeight: 6, minN: 3, dhYellow: 2, dhGreen: 0, countPrereq: 1, cum14: true, combined: true };

export interface SkillGroup { code: string; name: string; strand: string; weight: number }
export interface ItemSkillMap { setNo: number; itemNo: number; points: number; groups: Array<{ code: string; main: boolean }> }
/** ผลรายข้อที่เซิร์ฟเวอร์ตรวจแล้ว · errorGroup = กลุ่มทักษะของรหัสความผิดพลาดที่ตัวลวงนั้นผูกอยู่ */
export interface ItemOutcome { setNo: number; itemNo: number; answered: boolean; correct: boolean; errorGroup: string | null }

/** ผลรายขั้นที่ครูติ๊กจากรอยทด (เฉพาะชุดที่วิเคราะห์ครบ) · null = ยังไม่รู้ ไม่นับว่าทำไม่ได้ */
export interface StepOutcome { setNo: number; group: string; mark: 'ok' | 'fix' | 'slip' | null }

export interface GroupCard {
  code: string;
  /** ระดับตั้งต้น (ชุด 1–2) */
  a: CardLevel | null;
  /** ระดับหลังปรับ (ชุด 3–4) */
  b: CardLevel | null;
  /** ระดับปัจจุบัน */
  current: CardLevel | null;
  m12: number | null;
  m34: number | null;
  m5: number | null;
  gain: number | null;
  /** ลำดับการพัฒนา (เฉพาะ 🔴 🟠) */
  rank: number | null;
}

export interface CardResult { groups: Record<string, GroupCard>; scoreBySet: Record<number, number>; haveSet: Record<number, boolean> }

export function computeCards(groups: SkillGroup[], items: ItemSkillMap[], outcomes: ItemOutcome[], th: CardRules = DEFAULT_RULES, steps: StepOutcome[] = []): CardResult {
  const bySteps = new Set(steps.map((s) => s.setNo));
  const key = (s: number, n: number) => `${s}:${n}`;
  const out = new Map(outcomes.map((o) => [key(o.setNo, o.itemNo), o]));
  const get = (s: number, n: number) => out.get(key(s, n)) ?? { setNo: s, itemNo: n, answered: false, correct: false, errorGroup: null };
  const weight = new Map(groups.map((g) => [g.code, g.weight]));

  const stats = (g: string, s: number) => {
    let n = 0, c = 0;
    // ชุดที่ครูวิเคราะห์รายขั้นครบ: นับจากขั้น (คำนวณพลาด = ใช้ทักษะเป็น แต่จะถูกนับเตือนที่ dh → อยู่ระหว่างติดตาม)
    if (bySteps.has(s)) {
      for (const x of steps) if (x.setNo === s && x.group === g && x.mark) { n++; if (x.mark !== 'fix') c++; }
      return { n, c };
    }
    for (const it of items) {
      if (it.setNo !== s) continue;
      const gg = it.groups.find((x) => x.code === g);
      if (!gg) continue;
      const o = get(s, it.itemNo);
      const w = gg.main ? 1 : th.countPrereq;
      n += (o.answered ? 1 : 0) * w;
      c += (o.correct ? 1 : 0) * w;
    }
    return { n, c };
  };
  const dh = (g: string, sets: number[]) => outcomes.filter((o) => sets.includes(o.setNo) && !bySteps.has(o.setNo) && o.errorGroup === g).length
    + steps.filter((x) => sets.includes(x.setNo) && x.group === g && x.mark === 'slip').length;
  const haveSet: Record<number, boolean> = {};
  for (let s = 1; s <= 6; s++) haveSet[s] = outcomes.some((o) => o.setNo === s && o.answered);

  const level = (g: string, sets: number[]): [CardLevel, number | null] => {
    const st = sets.map((s) => stats(g, s));
    const N = st.reduce((a, x) => a + x.n, 0), C = st.reduce((a, x) => a + x.c, 0);
    const res = st.map((x) => (x.n === 0 ? null : x.c / x.n >= th.passRate));
    const d = dh(g, sets);
    const m = N ? C / N : null;
    if (N < th.minN) return ['white', m];
    const fail = th.combined ? C / N < th.passRate : res.every((x) => x !== true);
    const pass = th.combined ? !fail : res.every((x) => x !== false);
    if (fail) return [(weight.get(g) ?? 0) >= th.highWeight ? 'red' : 'orange', m];
    if (pass && d < th.dhYellow && d <= th.dhGreen) return ['green', m];
    return ['yellow', m];
  };

  const result: Record<string, GroupCard> = {};
  for (const grp of groups) {
    const g = grp.code;
    let a: CardLevel | null = null, mA: number | null = null;
    if (haveSet[1] && haveSet[2]) [a, mA] = level(g, [1, 2]);
    let b: CardLevel | null = null, mB: number | null = null;
    if (haveSet[3] && haveSet[4]) {
      let [raw, m] = level(g, [3, 4]);
      if (th.cum14 && a === 'white') [raw, m] = level(g, [1, 2, 3, 4]);
      if (raw === 'white') { b = a; mB = level(g, [1, 2, 3, 4])[1]; }
      else { b = a === 'green' && (raw === 'red' || raw === 'orange') ? 'yellow' : raw; mB = m; }
    }
    const current = b ?? a;
    const m = b ? mB : mA;
    const w = weight.get(g) ?? 0;
    const gain = current && m !== null ? Math.floor((1 - m) * w + 0.5 + 1e-9) : null;
    const s5 = stats(g, 5);
    result[g] = { code: g, a, b, current, m12: mA, m34: mB, m5: s5.n ? s5.c / s5.n : null, gain, rank: null };
  }
  const order = groups.map((g) => g.code);
  const ranked = order.filter((g) => result[g].current === 'red' || result[g].current === 'orange').sort((x, y) => {
    const X = result[x], Y = result[y];
    const rx = X.current === 'red' ? 0 : 1, ry = Y.current === 'red' ? 0 : 1;
    if (rx !== ry) return rx - ry;
    if ((Y.gain ?? 0) !== (X.gain ?? 0)) return (Y.gain ?? 0) - (X.gain ?? 0);
    const wx = weight.get(x) ?? 0, wy = weight.get(y) ?? 0;
    if (wy !== wx) return wy - wx;
    return order.indexOf(x) - order.indexOf(y);
  });
  ranked.forEach((g, i) => { result[g].rank = i + 1; });

  const scoreBySet: Record<number, number> = {};
  for (let s = 1; s <= 6; s++)
    scoreBySet[s] = items.filter((it) => it.setNo === s && get(s, it.itemNo).correct).reduce((a, it) => a + it.points, 0);
  return { groups: result, scoreBySet, haveSet };
}

/** คะแนนที่คาดว่าจะเรียกคืนได้ = ผลรวม gain ของกลุ่ม 🔴 */
export const recoverable = (r: CardResult) => Object.values(r.groups).filter((g) => g.current === 'red').reduce((a, g) => a + (g.gain ?? 0), 0);
