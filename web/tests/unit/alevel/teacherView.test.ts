// เฟส 3 หน้าครู: ข้อมูลพร้อมแสดง + หน้าที่เรนเดอร์จริง (ทุกการ์ด ชื่อจริง 5 ระดับทางการ)
//   ข้อมูลสมมุติ + (ถ้ามีไฟล์ส่วนตัว) เทียบกับตัวเลขคิดมือแยกอิสระ 4 แบบ
import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { CARD_LABEL, DEFAULT_RULES, type ItemOutcome, type ItemSkillMap, type SkillGroup } from '../../../src/modules/alevel/cards';
import { analyzeLearner } from '../../../src/modules/alevel/analyze';
import { AlevelTeacherView } from '../../../src/modules/alevel/AlevelTeacherView';
import { buildTeacherView, moveOf, PENDING_TEXT } from '../../../src/modules/alevel/teacherView';
import type { AlevelReportData } from '../../../src/modules/alevel/types';

/** สร้างข้อมูลรายงานจากผลรายข้อ (แบบเดียวกับที่เซิร์ฟเวอร์ส่งมา) */
function reportOf(groups: SkillGroup[], items: ItemSkillMap[], outs: ItemOutcome[]): AlevelReportData {
  const setNos = [...new Set(items.map((i) => i.setNo))].sort();
  const code = (s: number) => `S0${s}`;
  const results = setNos.filter((s) => outs.some((o) => o.setNo === s && o.answered)).map((s) => {
    const its = items.filter((i) => i.setNo === s).sort((a, b) => a.itemNo - b.itemNo);
    const o = (n: number) => outs.find((x) => x.setNo === s && x.itemNo === n);
    return {
      setCode: code(s), setNo: s, answers: its.map((i) => (o(i.itemNo)?.answered ? '1' : null)),
      correct: its.map((i) => !!o(i.itemNo)?.correct),
      errors: its.map((i) => (o(i.itemNo)?.errorGroup ? { errorId: 'E', label: null, group: o(i.itemNo)!.errorGroup } : null)),
      score: its.filter((i) => o(i.itemNo)?.correct).reduce((a, i) => a + i.points, 0),
      bubbledSet: String(s), setMismatch: false, seatRead: null, remarks: [], scannedAt: '2026-12-14T08:00:00Z',
    };
  });
  return {
    learner: { id: 'x', name: 'ทดสอบ', seatNo: null, note: null }, rules: { ...DEFAULT_RULES }, groups,
    sets: setNos.map((s) => ({ code: code(s), setNo: s, title: `ชุด ${s}`, bubbleCode: String(s), itemCount: items.filter((i) => i.setNo === s).length,
      maxScore: items.filter((i) => i.setNo === s).reduce((a, i) => a + i.points, 0) })),
    items: items.map((i) => ({ setCode: code(i.setNo), setNo: i.setNo, itemNo: i.itemNo, kind: 'mcq5' as const, points: i.points, groups: i.groups })),
    results,
  } as AlevelReportData;
}
const html = (d: AlevelReportData) => renderToStaticMarkup(createElement(AlevelTeacherView, { data: d }));

const G: SkillGroup[] = [
  { code: 'X1', name: 'การ์ดน้ำหนักสูง', strand: 'หัวข้อ ก', weight: 10 },
  { code: 'X2', name: 'การ์ดน้ำหนักต่ำ', strand: 'หัวข้อ ก', weight: 3 },
  { code: 'X3', name: 'การ์ดข้อมูลน้อย', strand: 'หัวข้อ ข', weight: 2 },
  { code: 'X4', name: 'การ์ดอีกหัวข้อ', strand: 'หัวข้อ ค', weight: 4 },
];
const I: ItemSkillMap[] = [];
for (let s = 1; s <= 6; s++) for (let n = 1; n <= 6; n++)
  I.push({ setNo: s, itemNo: n, points: 2, groups: [{ code: n <= 2 ? 'X1' : n <= 4 ? 'X2' : 'X4', main: true }, ...(s === 1 && n === 4 ? [{ code: 'X3', main: false }] : [])] });
const set = (s: number, ok: (n: number) => boolean): ItemOutcome[] =>
  [1, 2, 3, 4, 5, 6].map((n) => ({ setNo: s, itemNo: n, answered: true, correct: ok(n), errorGroup: null }));
const weak = (n: number) => n >= 5;

describe('หน้าครู (ข้อมูลสมมุติ)', () => {
  test('ทิศการเปลี่ยนระดับ', () => {
    expect(moveOf('red', 'green')).toBe('up');
    expect(moveOf('green', 'yellow')).toBe('down');
    expect(moveOf('white', 'orange')).toBe('decided');
    expect(moveOf('yellow', 'yellow')).toBe('same');
    expect(moveOf('red', null)).toBe(null);
  });
  test('หลังชุด 1–2: นับระดับ คะแนนเรียกคืน ลำดับ และเหตุที่ยังรอ', () => {
    const d = reportOf(G, I, [...set(1, weak), ...set(2, weak)]);
    const v = buildTeacherView(d, analyzeLearner(d));
    expect(v.hasLevels).toBe(true);
    expect(v.roundB).toBe(false);
    expect(v.counts).toEqual({ red: 1, orange: 1, yellow: 0, green: 1, white: 1 });
    expect(v.recoverable).toBe(10);
    expect(v.ranked.map((c) => c.code)).toEqual(['X1', 'X2']);
    expect(v.cards.find((c) => c.code === 'X3')!.pendingText).toBe(PENDING_TEXT.after34);
    expect(v.topics[0].topic).toBe('หัวข้อ ก');
    expect(v.rounds.map((r) => r.done)).toEqual([true, false]);
    expect(v.stage).toContain('ชุดที่ 3–4');
  });
  test('หลังชุด 3–4: ประวัติสองรอบ การ์ดดีขึ้นแสดงทิศ', () => {
    const d = reportOf(G, I, [...set(1, weak), ...set(2, weak), ...set(3, () => true), ...set(4, () => true)]);
    const v = buildTeacherView(d, analyzeLearner(d));
    const X1 = v.cards.find((c) => c.code === 'X1')!;
    expect([X1.a, X1.b, X1.move]).toEqual(['red', 'green', 'up']);
    expect(v.rounds[0].counts!.red).toBe(1);
    expect(v.rounds[1].counts!.red).toBe(0);
    expect(v.cards.find((c) => c.code === 'X3')!.pendingText).toBe(PENDING_TEXT.insufficient);
  });
  test('ยังไม่ครบชุด 1–2: บอกให้สแกนก่อน ไม่แสดงระดับ', () => {
    const d = reportOf(G, I, set(1, () => true));
    const h = html(d);
    expect(h).toContain('alevel-need12');
    expect(h).not.toContain('alevel-recoverable');
  });
  test('หน้าที่เรนเดอร์: มีการ์ดทุกใบ ชื่อจริง และใช้ชื่อระดับ 5 แบบทางการเท่านั้น', () => {
    const d = reportOf(G, I, [...set(1, weak), ...set(2, weak), ...set(3, weak), ...set(4, weak), ...set(5, () => true), ...set(6, () => true)]);
    const h = html(d);
    for (const g of G) { expect(h).toContain(g.code); expect(h).toContain(g.name); }
    for (const l of Object.values(CARD_LABEL)) expect(h).toContain(l);
    for (const bad of ['ผ่าน ', 'ไม่ผ่าน', 'อ่อน', 'แย่']) expect(h.replace(/ผ่านเกณฑ์/g, '')).not.toContain(bad);
    expect(h).toContain('ทดสอบปิดท้าย (ชุดที่ 5)');
    expect(h).toContain('ไม่แสดงผู้ปกครอง'); // ครูเห็นชุด 6 พร้อมหมายเหตุ
  });
});

const DIR = process.env.ALEVEL_PRIVATE ?? '';
const SRC = DIR && `${DIR}/cards_golden.json`, HAND = DIR && `${DIR}/phase2_handcheck.json`;
describe.skipIf(!DIR || !existsSync(SRC) || !existsSync(HAND))('หน้าครูตรงกับตัวเลขคิดมือ 4 แบบ (ข้อมูลจริง 37 การ์ด)', () => {
  const data = DIR && existsSync(SRC) ? JSON.parse(readFileSync(SRC, 'utf8')) : { cases: [], groups: [], items: [] };
  const hand: Record<string, any> = DIR && existsSync(HAND) ? JSON.parse(readFileSync(HAND, 'utf8')) : {};
  for (const [name, e] of Object.entries(hand)) test(name, () => {
    let outs: ItemOutcome[] = data.cases.find((c: any) => c.name === e.case).outcomes;
    if (name === 'ทำแค่ชุด1-2') outs = outs.filter((o) => o.setNo <= 2);
    const d = reportOf(data.groups, data.items, outs);
    const v = buildTeacherView(d, analyzeLearner(d));
    expect(v.cards).toHaveLength(37);
    expect(v.recoverable).toBe(e.recoverable);
    expect(v.ranked.map((c) => c.code)).toEqual(e.ranked);
    for (const c of v.cards) expect({ g: c.code, current: c.current, gain: c.gain, rank: c.rank })
      .toEqual({ g: c.code, current: e.cards[c.code].current, gain: e.cards[c.code].gain, rank: e.cards[c.code].rank });
    expect(v.topics.map((t) => t.topic)).toHaveLength(13);
    const h = html(d);
    for (const g of data.groups) { expect(h).toContain(`<b>${g.code}</b> ${g.name}`); }
  });
});
