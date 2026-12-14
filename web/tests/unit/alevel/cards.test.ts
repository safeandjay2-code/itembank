// ระดับการ์ดทักษะ A-Level: กติกาพื้นฐานด้วยข้อมูลสมมุติ + (ถ้ามีไฟล์ส่วนตัว) เทียบกับเครื่องคำนวณอ้างอิงที่ตรงกับสูตรในชีต
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { computeCards, DEFAULT_RULES, recoverable, type ItemOutcome, type ItemSkillMap, type SkillGroup } from '../../../src/modules/alevel/cards';

const G: SkillGroup[] = [
  { code: 'X1', name: 'กลุ่มน้ำหนักสูง', strand: 'ก', weight: 10 },
  { code: 'X2', name: 'กลุ่มน้ำหนักต่ำ', strand: 'ก', weight: 3 },
  { code: 'X3', name: 'กลุ่มข้อมูลน้อย', strand: 'ข', weight: 2 },
];
// ชุด 1–4: ชุดละ 4 ข้อ ข้อ 1–2 = X1 · ข้อ 3–4 = X2 (X3 เป็นทักษะประกอบเฉพาะข้อ 4 ของชุด 1)
const I: ItemSkillMap[] = [];
for (let s = 1; s <= 5; s++) for (let n = 1; n <= 4; n++)
  I.push({ setNo: s, itemNo: n, points: 3, groups: [{ code: n <= 2 ? 'X1' : 'X2', main: true }, ...(s === 1 && n === 4 ? [{ code: 'X3', main: false }] : [])] });
const all = (s: number, ok: (n: number) => boolean, err: (n: number) => string | null = () => null): ItemOutcome[] =>
  [1, 2, 3, 4].map((n) => ({ setNo: s, itemNo: n, answered: true, correct: ok(n), errorGroup: ok(n) ? null : err(n) }));

describe('ระดับการ์ด (ข้อมูลสมมุติ)', () => {
  test('ยังไม่มีชุด 1–2 ครบ → ยังไม่มีระดับ', () => {
    const r = computeCards(G, I, all(1, () => true));
    expect(r.groups.X1.current).toBeNull();
  });
  test('ไม่ผ่านทั้งสองชุด: น้ำหนักสูง = เร่งด่วน, น้ำหนักต่ำ = ตามลำดับ, ข้อมูลน้อย = รอประเมิน', () => {
    const r = computeCards(G, I, [...all(1, () => false), ...all(2, () => false)]);
    expect(r.groups.X1.a).toBe('red');
    expect(r.groups.X2.a).toBe('orange');
    expect(r.groups.X3.a).toBe('white');
    expect(r.groups.X1.rank).toBe(1);
    expect(r.groups.X2.rank).toBe(2);
    expect(r.groups.X1.gain).toBe(10);
    expect(recoverable(r)).toBe(10);
  });
  test('ตัดสินผ่านจากร้อยละรวมสองชุด (ครูตัดสิน 14 ธ.ค.) · ผ่านแต่เลือกตัวลวงของกลุ่ม → อยู่ระหว่างติดตาม', () => {
    const ok = (n: number) => n !== 2;
    const outs = [...all(1, () => true), ...all(2, ok, () => 'X2')];
    const r = computeCards(G, I, outs);
    expect(r.groups.X1.a).toBe('green'); // ชุด 1 ได้ 2/2 ชุด 2 ได้ 1/2 รวม 3/4 = 75% ผ่าน
    expect(r.groups.X2.a).toBe('yellow'); // ผ่านแต่เลือกตัวลวงของ X2 1 ครั้ง
    const perSet = computeCards(G, I, outs, { ...DEFAULT_RULES, combined: false });
    expect(perSet.groups.X1.a).toBe('yellow'); // สูตรเดิม: ชุด 2 ได้ 50% ไม่ผ่านชุดนั้น
  });
  test('ร้อยละรวมต่ำกว่า 70% → ไม่ผ่าน แม้ผ่านชุดใดชุดหนึ่ง', () => {
    const r = computeCards(G, I, [...all(1, () => true), ...all(2, (n) => n > 2)]); // X1: 2/2 + 0/2 = 50%
    expect(r.groups.X1.a).toBe('red');
    const perSet = computeCards(G, I, [...all(1, () => true), ...all(2, (n) => n > 2)], { ...DEFAULT_RULES, combined: false });
    expect(perSet.groups.X1.a).toBe('yellow');
  });
  test('รอบ 8B: จาก ผ่านเกณฑ์ ลดต่ำสุดถึง อยู่ระหว่างติดตาม', () => {
    const r = computeCards(G, I, [...all(1, () => true), ...all(2, () => true), ...all(3, () => false), ...all(4, () => false)]);
    expect(r.groups.X1.a).toBe('green');
    expect(r.groups.X1.b).toBe('yellow');
    expect(r.groups.X1.current).toBe('yellow');
  });
  test('คะแนนรายชุด', () => {
    const r = computeCards(G, I, [...all(1, (n) => n < 4), ...all(2, () => false)]);
    expect(r.scoreBySet[1]).toBe(9);
    expect(r.scoreBySet[2]).toBe(0);
  });
});

// ข้อมูลจริง (กลุ่มทักษะ น้ำหนัก ผลจำลองนักเรียน) อยู่นอก repo สาธารณะ — รันเมื่อกำหนด ALEVEL_PRIVATE
const PRIV = process.env.ALEVEL_PRIVATE ? `${process.env.ALEVEL_PRIVATE}/cards_golden.json` : '';
describe.skipIf(!PRIV || !existsSync(PRIV))('ตรงกับเครื่องคำนวณอ้างอิงของชีต', () => {
  const data = PRIV && existsSync(PRIV) ? JSON.parse(readFileSync(PRIV, 'utf8')) : { cases: [] };
  for (const c of data.cases) test(c.name, () => {
    const r = computeCards(data.groups, data.items, c.outcomes, { ...DEFAULT_RULES, cum14: c.cum14, combined: false });
    for (const [g, e] of Object.entries<any>(c.expected)) {
      const got = r.groups[g];
      expect({ g, a: got.a, b: got.b, current: got.current, gain: got.gain, rank: got.rank ?? null })
        .toEqual({ g, a: e.a, b: e.b, current: e.current, gain: e.gain, rank: e.rank ?? null });
      for (const k of ['m12', 'm34', 'm5'] as const)
        if (e[k] === null) expect(got[k], `${g} ${k}`).toBeNull(); else expect(got[k], `${g} ${k}`).toBeCloseTo(e[k], 9);
    }
    for (const [s, v] of Object.entries<number>(c.score)) expect(r.scoreBySet[Number(s)], `ชุด ${s}`).toBe(v);
  });
});
