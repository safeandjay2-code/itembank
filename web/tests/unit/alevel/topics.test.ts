// เฟส 2: รวมการ์ดเป็นหัวข้อใหญ่ + ประวัติรอบ A/B + ชุด 5/6 ไม่เปลี่ยนระดับ
//   ข้อมูลสมมุติ + (ถ้ามีไฟล์ส่วนตัว) เทียบกับตัวเลขที่คิดมือแยกอิสระจากข้อมูลจริง 4 แบบ
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { DEFAULT_RULES, type ItemOutcome, type ItemSkillMap, type SkillGroup } from '../../../src/modules/alevel/cards';
import { learnerHistory, rankTopics, summarizeTopics } from '../../../src/modules/alevel/topics';

const G: SkillGroup[] = [
  { code: 'X1', name: 'น้ำหนักสูง', strand: 'หัวข้อ ก', weight: 10 },
  { code: 'X2', name: 'น้ำหนักต่ำ', strand: 'หัวข้อ ก', weight: 3 },
  { code: 'X3', name: 'ข้อมูลน้อย', strand: 'หัวข้อ ข', weight: 2 },
  { code: 'X4', name: 'อีกหัวข้อ', strand: 'หัวข้อ ค', weight: 4 },
];
// ทุกชุด 6 ข้อ: 1–2 = X1 · 3–4 = X2 · 5–6 = X4 · X3 เป็นทักษะประกอบเฉพาะข้อ 4 ชุด 1
const I: ItemSkillMap[] = [];
for (let s = 1; s <= 6; s++) for (let n = 1; n <= 6; n++)
  I.push({ setNo: s, itemNo: n, points: 2, groups: [{ code: n <= 2 ? 'X1' : n <= 4 ? 'X2' : 'X4', main: true }, ...(s === 1 && n === 4 ? [{ code: 'X3', main: false }] : [])] });
const set = (s: number, ok: (n: number) => boolean): ItemOutcome[] =>
  [1, 2, 3, 4, 5, 6].map((n) => ({ setNo: s, itemNo: n, answered: true, correct: ok(n), errorGroup: null }));
const weakX1X2 = (n: number) => n >= 5; // ทำได้แค่ X4

describe('หัวข้อใหญ่และประวัติ (ข้อมูลสมมุติ)', () => {
  test('อ่อนแต่น้ำหนักต่ำ = พัฒนาตามลำดับ · หัวข้อใช้ระดับที่เร่งด่วนที่สุด', () => {
    const h = learnerHistory(G, I, [...set(1, weakX1X2), ...set(2, weakX1X2)]);
    expect(h.current.groups.X1.current).toBe('red');
    expect(h.current.groups.X2.current).toBe('orange');
    const t = Object.fromEntries(h.topics.map((x) => [x.topic, x]));
    expect(t['หัวข้อ ก'].level).toBe('red');
    expect(t['หัวข้อ ก'].recoverable).toBe(10); // gain 🔴 ของ X1
    expect(t['หัวข้อ ก'].gain).toBe(13); // 🔴 10 + 🟠 3
    expect(t['หัวข้อ ก'].toDevelop).toEqual(['X1', 'X2']);
    expect(t['หัวข้อ ข'].level).toBe('white');
    expect(t['หัวข้อ ข'].pendingReason).toBe('after34');
    expect(t['หัวข้อ ค'].level).toBe('green');
    expect(h.recoverable).toBe(10);
    expect(rankTopics(h.topics).map((x) => x.topic)).toEqual(['หัวข้อ ก', 'หัวข้อ ค', 'หัวข้อ ข']);
  });
  test('ยังไม่มีผลชุด 1–2 ครบ → หัวข้อยังไม่มีระดับ ไม่มีรอบใดเสร็จ', () => {
    const h = learnerHistory(G, I, set(1, () => true));
    expect(h.topics.every((x) => x.level === null && x.pending.length === 0)).toBe(true);
    expect(h.rounds.map((r) => r.done)).toEqual([false, false]);
  });
  test('รอบ A แล้วรอบ B: ประวัติเก็บทั้งสองรอบ และหลังชุด 3–4 การ์ดข้อมูลน้อยเปลี่ยนเหตุเป็น "ข้อมูลไม่พอ"', () => {
    const outs = [...set(1, weakX1X2), ...set(2, weakX1X2), ...set(3, () => true), ...set(4, () => true)];
    const h = learnerHistory(G, I, outs);
    const [A, B] = h.rounds;
    expect(A.done && B.done).toBe(true);
    expect(A.cards!.groups.X1.current).toBe('red');
    expect(B.cards!.groups.X1.current).toBe('green');
    expect(A.recoverable).toBe(10);
    expect(B.recoverable).toBe(0);
    expect(h.topics.find((x) => x.topic === 'หัวข้อ ข')!.pendingReason).toBe('insufficient');
  });
  test('ชุด 5 และชุด 6 ไม่เปลี่ยนระดับ · ชุด 6 ไม่อยู่ในคะแนนที่แสดงผู้ปกครอง', () => {
    const base = [...set(1, weakX1X2), ...set(2, weakX1X2), ...set(3, weakX1X2), ...set(4, weakX1X2)];
    const h4 = learnerHistory(G, I, base);
    for (const extra of [set(5, () => true), set(6, () => true), [...set(5, () => false), ...set(6, () => false)]]) {
      const h = learnerHistory(G, I, [...base, ...extra]);
      for (const g of G) {
        expect(h.current.groups[g.code].current).toBe(h4.current.groups[g.code].current);
        expect(h.current.groups[g.code].gain).toBe(h4.current.groups[g.code].gain);
      }
      expect(h.recoverable).toBe(h4.recoverable);
      expect(h.parentScores.some((x) => x.setNo === 6)).toBe(false);
    }
    const h6 = learnerHistory(G, I, [...base, ...set(5, () => true), ...set(6, () => true)]);
    expect(h6.parentScores.map((x) => x.setNo)).toEqual([1, 2, 3, 4, 5]);
    expect(h6.teacherScores.map((x) => x.setNo)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(h6.set5.done).toBe(true);
    expect(h6.set5.byCard.X1).toBe(1);
  });
  test('summarizeTopics คงลำดับหัวข้อตามข้อมูลกลุ่ม', () => {
    const h = learnerHistory(G, I, [...set(1, () => true), ...set(2, () => true)]);
    expect(summarizeTopics(G, h.current).map((x) => x.topic)).toEqual(['หัวข้อ ก', 'หัวข้อ ข', 'หัวข้อ ค']);
  });
});

// ข้อมูลจริงอยู่นอก repo สาธารณะ — รันเมื่อกำหนด ALEVEL_PRIVATE
const DIR = process.env.ALEVEL_PRIVATE ?? '';
const SRC = DIR && `${DIR}/cards_golden.json`, HAND = DIR && `${DIR}/phase2_handcheck.json`;
describe.skipIf(!DIR || !existsSync(SRC) || !existsSync(HAND))('ตรงกับตัวเลขคิดมือ 4 แบบ (ข้อมูลจริง)', () => {
  const data = DIR && existsSync(SRC) ? JSON.parse(readFileSync(SRC, 'utf8')) : { cases: [], groups: [], items: [] };
  const hand: Record<string, any> = DIR && existsSync(HAND) ? JSON.parse(readFileSync(HAND, 'utf8')) : {};
  for (const [name, e] of Object.entries(hand)) test(name, () => {
    let outs: ItemOutcome[] = data.cases.find((c: any) => c.name === e.case).outcomes;
    if (name === 'ทำแค่ชุด1-2') outs = outs.filter((o) => o.setNo <= 2);
    const h = learnerHistory(data.groups, data.items, outs, DEFAULT_RULES);
    for (const [g, c] of Object.entries<any>(e.cards))
      expect({ g, a: h.current.groups[g].a, b: h.current.groups[g].b, current: h.current.groups[g].current, gain: h.current.groups[g].gain, rank: h.current.groups[g].rank })
        .toEqual({ g, a: c.a, b: c.b, current: c.current, gain: c.gain, rank: c.rank });
    expect(h.recoverable).toBe(e.recoverable);
    expect(h.topics.map((t) => ({ topic: t.topic, level: t.level, pending: t.pending, pendingReason: t.pendingReason, recoverable: t.recoverable, gain: t.gain })))
      .toEqual(e.topics);
    expect(Object.fromEntries(h.parentScores.map((x) => [String(x.setNo), x.score]))).toEqual(e.parentScores);
    if (e.roundA) for (const [g, lv] of Object.entries(e.roundA)) expect(h.rounds[0].cards!.groups[g].current).toBe(lv);
    expect(h.rounds[1].done).toBe(e.sets.includes(3) && e.sets.includes(4));
    // ใส่ผลชุด 6 แบบสุดโต่งเพิ่ม ต้องไม่เปลี่ยนอะไรที่ผู้ปกครองเห็น
    const six: ItemOutcome[] = data.items.filter((i: any) => i.setNo === 6).map((i: any) => ({ setNo: 6, itemNo: i.itemNo, answered: true, correct: true, errorGroup: null }));
    const h6 = learnerHistory(data.groups, data.items, [...outs.filter((o) => o.setNo !== 6), ...six], DEFAULT_RULES);
    expect(h6.topics).toEqual(h.topics);
    expect(h6.recoverable).toBe(h.recoverable);
    expect(h6.parentScores).toEqual(h.parentScores);
  });
});
