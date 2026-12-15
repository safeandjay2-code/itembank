// เฟส 2 รายงานผู้ปกครอง: รวมการ์ด 37 ใบเป็นหัวข้อใหญ่ (= สาระ strand ของกลุ่มทักษะ 13 หัวข้อ) + ประวัติระดับรายรอบ
//   ระดับรายการ์ดคิดที่ cards.ts (ตรงกับสูตรในชีต) — ไฟล์นี้แค่รวมผลและแยกรอบ ไม่คิดระดับเอง
//   รอบ A = หลังชุด 1–2 (ตั้งระดับ) · รอบ B = หลังชุด 3–4 (ปรับครั้งสุดท้าย) · ชุด 5 = ทดสอบปิดท้าย ไม่ปรับระดับ
//   ชุด 6 = สำรอง ไม่นับในระดับ และไม่แสดงในรายงานผู้ปกครอง
import { computeCards, DEFAULT_RULES, type CardLevel, type CardResult, type CardRules, type ItemOutcome, type ItemSkillMap, type SkillGroup, type StepOutcome } from './cards';

/** ลำดับความเร่งด่วน (น้อย = เร่งด่วนกว่า) */
export const URGENCY: Record<CardLevel, number> = { red: 0, orange: 1, yellow: 2, green: 3, white: 4 };

/** เหตุที่การ์ดยังตัดสินไม่ได้: ยังไม่ถึงรอบ B (ชุด 3–4) หรือทำครบแล้วข้อมูลยังไม่พอ */
export type PendingReason = 'after34' | 'insufficient';

export interface TopicSummary {
  topic: string;
  /** การ์ดในหัวข้อตามลำดับเดิม */
  codes: string[];
  /** ระดับหัวข้อ = ระดับที่เร่งด่วนที่สุดในการ์ดที่ตัดสินแล้ว · ทุกใบยังตัดสินไม่ได้ = white · ยังไม่มีผลชุด 1–2 = null */
  level: CardLevel | null;
  /** การ์ดที่ตัดสินแล้ว (ไม่ใช่ white) */
  decided: string[];
  /** การ์ดที่ยังตัดสินไม่ได้ (white) */
  pending: string[];
  pendingReason: PendingReason | null;
  /** คะแนนที่คาดว่าจะเรียกคืนได้ในหัวข้อนี้ = ผลรวม gain ของการ์ด 🔴 */
  recoverable: number;
  /** ผลรวม gain ของการ์ด 🔴 และ 🟠 */
  gain: number;
  /** การ์ด 🔴 🟠 เรียงตามลำดับการพัฒนา */
  toDevelop: string[];
}

export function summarizeTopics(groups: SkillGroup[], cards: CardResult): TopicSummary[] {
  const roundB = !!(cards.haveSet[3] && cards.haveSet[4]);
  const order: string[] = [];
  const byTopic = new Map<string, string[]>();
  for (const g of groups) {
    if (!byTopic.has(g.strand)) { byTopic.set(g.strand, []); order.push(g.strand); }
    byTopic.get(g.strand)!.push(g.code);
  }
  const out = order.map((topic): TopicSummary => {
    const codes = byTopic.get(topic)!;
    const cs = codes.map((c) => cards.groups[c]);
    const anyLevel = cs.some((c) => c && c.current != null);
    const decided = codes.filter((c) => cards.groups[c]?.current != null && cards.groups[c].current !== 'white');
    const pending = anyLevel ? codes.filter((c) => cards.groups[c]?.current === 'white') : [];
    let level: CardLevel | null = null;
    if (anyLevel) level = decided.length ? decided.map((c) => cards.groups[c].current!).sort((a, b) => URGENCY[a] - URGENCY[b])[0] : 'white';
    const sum = (lv: CardLevel[]) => codes.filter((c) => lv.includes(cards.groups[c]?.current as CardLevel)).reduce((a, c) => a + (cards.groups[c].gain ?? 0), 0);
    const toDevelop = codes.filter((c) => cards.groups[c]?.rank != null).sort((x, y) => cards.groups[x].rank! - cards.groups[y].rank!);
    return { topic, codes, level, decided, pending, pendingReason: pending.length ? (roundB ? 'insufficient' : 'after34') : null,
      recoverable: sum(['red']), gain: sum(['red', 'orange']), toDevelop };
  });
  return out;
}

/** เรียงหัวข้อตามความเร่งด่วน: ระดับ → คะแนนที่เรียกคืนได้ → gain รวม → ลำดับเดิม */
export function rankTopics(ts: TopicSummary[]): TopicSummary[] {
  const idx = new Map(ts.map((t, i) => [t.topic, i]));
  const u = (t: TopicSummary) => (t.level == null ? 9 : URGENCY[t.level]);
  return [...ts].sort((a, b) => u(a) - u(b) || b.recoverable - a.recoverable || b.gain - a.gain || idx.get(a.topic)! - idx.get(b.topic)!);
}

export interface RoundSnapshot {
  key: 'A' | 'B';
  label: string;
  sets: number[];
  done: boolean;
  cards: CardResult | null;
  topics: TopicSummary[] | null;
  /** ผลรวม gain ของการ์ด 🔴 ทั้งหมดในรอบนี้ */
  recoverable: number | null;
}

export interface LearnerHistory {
  rounds: RoundSnapshot[];
  /** ผลปัจจุบัน (รอบล่าสุดที่ทำครบ) — ชุด 5 และ 6 ไม่เปลี่ยนระดับ */
  current: CardResult;
  topics: TopicSummary[];
  recoverable: number;
  /** ชุด 5: สัดส่วนที่ทำได้รายการ์ด (รายงานเทียบเท่านั้น) */
  set5: { done: boolean; score: number | null; byCard: Record<string, number | null> };
  /** คะแนนรายชุดที่แสดงในรายงานผู้ปกครอง (ชุด 1–5 ที่ทำแล้ว · ไม่รวมชุด 6) */
  parentScores: Array<{ setNo: number; score: number }>;
  /** คะแนนรายชุดสำหรับครู (รวมชุด 6) */
  teacherScores: Array<{ setNo: number; score: number }>;
}

const recov = (r: CardResult) => Object.values(r.groups).filter((g) => g.current === 'red').reduce((a, g) => a + (g.gain ?? 0), 0);

export function learnerHistory(groups: SkillGroup[], items: ItemSkillMap[], outcomes: ItemOutcome[], rules: CardRules = DEFAULT_RULES, steps: StepOutcome[] = []): LearnerHistory {
  const upTo = (maxSet: number) => outcomes.filter((o) => o.setNo <= maxSet);
  const current = computeCards(groups, items, outcomes, rules, steps);
  const snap = (key: 'A' | 'B', label: string, sets: number[], maxSet: number): RoundSnapshot => {
    const done = sets.every((s) => current.haveSet[s]) && (key === 'A' || (current.haveSet[1] && current.haveSet[2]));
    if (!done) return { key, label, sets, done, cards: null, topics: null, recoverable: null };
    const c = computeCards(groups, items, upTo(maxSet), rules, steps.filter((s) => s.setNo <= maxSet));
    return { key, label, sets, done, cards: c, topics: summarizeTopics(groups, c), recoverable: recov(c) };
  };
  const rounds = [snap('A', 'ประเมินตั้งต้น (ชุดที่ 1–2)', [1, 2], 2), snap('B', 'ประเมินกลางคอร์ส (ชุดที่ 3–4)', [3, 4], 4)];
  const byCard: Record<string, number | null> = {};
  for (const g of groups) byCard[g.code] = current.groups[g.code]?.m5 ?? null;
  const scores = (sets: number[]) => sets.filter((s) => current.haveSet[s]).map((s) => ({ setNo: s, score: current.scoreBySet[s] }));
  return {
    rounds,
    current,
    topics: summarizeTopics(groups, current),
    recoverable: recov(current),
    set5: { done: !!current.haveSet[5], score: current.haveSet[5] ? current.scoreBySet[5] : null, byCard },
    parentScores: scores([1, 2, 3, 4, 5]),
    teacherScores: scores([1, 2, 3, 4, 5, 6]),
  };
}
