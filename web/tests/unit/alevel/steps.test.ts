// วิเคราะห์รายขั้น: ระดับคิดจากขั้นที่ติ๊ก · ขั้นที่เว้นไว้ไม่นับว่าทำไม่ได้ · รายงานผู้ปกครองไม่สัญญาคะแนน
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { computeCards, DEFAULT_RULES, type SkillGroup } from '../../../src/modules/alevel/cards';
import { analyzeLearner } from '../../../src/modules/alevel/analyze';
import { buildParentView } from '../../../src/modules/alevel/parentView';
import { buildTeacherView } from '../../../src/modules/alevel/teacherView';
import { ParentReportView } from '../../../src/modules/alevel/ParentReportView';
import { commonGaps, nearlyDone, stepItems, stepTotals } from '../../../src/modules/alevel/steps';
import { MemoryAlevel } from '../../../src/data/alevelMemory';
import type { AlevelReportData, StepMark } from '../../../src/modules/alevel/types';

const G: SkillGroup[] = [{ code: 'X1', name: 'ทักษะหนึ่ง', strand: 'ก', weight: 10 }, { code: 'X2', name: 'ทักษะสอง', strand: 'ข', weight: 3 }];
/** 2 ข้อต่อชุด ข้อละ 3 ขั้น: X1 X1 X2 */
function data(m: Record<number, StepMark[][]>, done = true, correct = [false, false]): AlevelReportData {
  const sets = [1, 2, 3, 4, 5];
  return {
    learner: { id: 'x', name: 'ทดสอบ', seatNo: null, note: null }, rules: { ...DEFAULT_RULES }, groups: G,
    sets: sets.map((n) => ({ code: `S0${n}`, setNo: n, title: '', bubbleCode: String(n), itemCount: 2, maxScore: 6 })),
    items: sets.flatMap((n) => [1, 2].map((i) => ({ setCode: `S0${n}`, setNo: n, itemNo: i, kind: 'mcq5' as const, points: 3, groups: [{ code: 'X1', main: true }] }))),
    results: Object.keys(m).map((k) => ({ setCode: `S0${k}`, setNo: +k, answers: ['1', '1'], correct, errors: [null, null], score: 0, bubbledSet: k,
      setMismatch: false, seatRead: null, remarks: [], scannedAt: '2026-12-15T08:00:00Z' })),
    steps: sets.flatMap((n) => [1, 2].map((i) => ({ setNo: n, itemNo: i, steps: [{ label: 'ขั้นหนึ่ง', group: 'X1' }, { label: 'ขั้นสอง', group: 'X1' }, { label: 'ขั้นสาม', group: 'X2' }] }))),
    marks: Object.entries(m).map(([k, marks]) => ({ setNo: +k, marks, doneAt: done ? '2026-12-15T09:00:00Z' : null })),
  };
}
const full = (x: StepMark): StepMark[][] => [[x, x, x], [x, x, x]];

describe('ระดับการ์ดจากผลรายขั้น', () => {
  test('ตอบผิดทุกข้อ แต่ทำขั้นของทักษะนั้นได้ครบ = ผ่านเกณฑ์ (ไม่โทษทั้งข้อ)', () => {
    const d = data({ 1: [['ok', 'ok', 'fix'], ['ok', 'ok', 'fix']], 2: [['ok', 'ok', 'fix'], ['ok', 'ok', 'fix']] });
    const c = analyzeLearner(d).cards.groups;
    expect([c.X1.current, c.X2.current]).toEqual(['green', 'orange']);
    expect(c.X1.m12).toBe(1);
  });
  test('ขั้นที่เว้นไว้ไม่นับว่าทำไม่ได้: หลักฐานน้อยกว่าเกณฑ์ = รอประเมิน', () => {
    const d = data({ 1: [['ok', 'ok', null], [null, null, null]], 2: full(null) });
    const c = analyzeLearner(d).cards.groups;
    expect([c.X1.current, c.X2.current]).toEqual(['white', 'white']);
  });
  test('คำนวณพลาดไม่ทำให้ตกเกณฑ์ แต่ต้องติดตาม', () => {
    expect(analyzeLearner(data({ 1: [['ok', 'ok', 'ok'], ['ok', 'slip', 'ok']], 2: full('ok') })).cards.groups.X1.current).toBe('yellow');
  });
  test('ร่างที่ยังไม่กดครบ ใช้ผลรายข้อจากการสแกนตามเดิม', () => {
    const d = data({ 1: full('ok'), 2: full('ok') }, false);
    expect(analyzeLearner(d).cards.groups).toEqual(computeCards(G, d.items, d.results.flatMap((r) => r.correct.map((c, i) => ({ setNo: r.setNo, itemNo: i + 1, answered: true, correct: c, errorGroup: null })))).groups);
    expect(buildParentView(d).stepMode).toBe(false);
  });
});

describe('สรุปรายขั้น', () => {
  const d = data({ 1: [['ok', 'ok', 'fix'], ['ok', null, null]], 2: [['ok', 'ok', 'slip'], ['fix', 'ok', 'fix']] });
  test('ผลรวม ข้อที่เหลือขั้นเดียว และจุดที่เจอหลายข้อ', () => {
    expect(stepTotals(d, [1, 2])).toEqual({ sets: [1, 2], total: 12, ok: 6, fix: 3, slip: 1, unknown: 2 });
    expect(stepTotals(d, [3, 4])).toBeNull();
    expect(nearlyDone(stepItems(d)).map((i) => [i.setNo, i.itemNo])).toEqual([[1, 1], [2, 1]]);
    expect(commonGaps(stepItems(d))[0]).toMatchObject({ label: 'ขั้นสาม', group: 'X2' });
    expect(nearlyDone(stepItems(data({ 1: full('ok'), 2: [['ok', 'ok', null], ['ok', 'ok', null]] }, true, [true, true])))).toEqual([]);
    expect(buildTeacherView(d, analyzeLearner(d)).steps?.ok).toBe(6);
  });
  test('หน้าผู้ปกครอง: แสดงขั้น ไม่แสดงคะแนนที่คาดว่าจะเรียกคืน · มีเส้นทางทั้งคอร์ส · เทียบสองรอบได้', () => {
    const html = (x: AlevelReportData) => renderToStaticMarkup(createElement(ParentReportView, { report: { learnerName: 'ทดสอบ', phone: null, data: x } }));
    const h = html(d);
    expect(h).toContain('parent-steps-ok');
    expect(h).toContain('ชุด 1 ข้อ 1 · ชุด 2 ข้อ 1');
    expect(h).toContain('เส้นทางทั้งคอร์ส');
    expect(h).not.toContain('เรียกคืน');
    expect(h).not.toContain('เรียกคะแนนคืน');
    expect(h).not.toContain('parent-compare');
    expect(h).not.toContain('การ์ด');
    const two = data({ ...Object.fromEntries(d.marks!.map((m) => [m.setNo, m.marks])), 3: full('ok'), 4: full('ok') });
    const v = buildParentView(two);
    expect([v.steps!.first!.ok, v.steps!.now.ok]).toEqual([6, 12]);
    expect(html(two)).toContain('parent-compare');
    // ชุด 3–4 ยังไม่มีผลรายขั้น: ใช้กติกาเดิม แต่ยังไม่สัญญาคะแนน
    const mix = { ...two, marks: two.marks!.slice(0, 2) };
    expect(buildParentView(mix).steps).toBeNull();
    expect(html(mix)).not.toContain('เรียกคืน');
  });
});

test('โหมดสาธิต: รอบรายงานพร้อมเมื่อวิเคราะห์ครบ · ลบผลชุดแล้วผลรายขั้นหายด้วย · ค่าผิดรูปถูกปฏิเสธ', async () => {
  const m = new MemoryAlevel(() => true);
  const id = await m.learnerSave(null, 'ก', 1, null);
  const ok = Array.from({ length: 30 }, (): StepMark[] => ['ok', 'fix', null]);
  await expect(m.stepsSave(id, 'S01', ok, false)).rejects.toThrow('ต้องสแกน');
  for (const n of [1, 2]) await m.submit({ learnerId: id, setCode: `S0${n}`, answers: Array(30).fill('1'), bubbledSet: String(n), seatRead: 1, remarks: [] });
  expect((await m.sendState(id)).readyRound).toBeNull();
  await expect(m.stepsSave(id, 'S01', ok.slice(1), false)).rejects.toThrow('จำนวนข้อ');
  await m.stepsSave(id, 'S01', ok, true);
  await m.stepsSave(id, 'S02', ok, false);
  expect((await m.sendState(id)).readyRound).toBeNull();
  await m.stepsSave(id, 'S02', ok, true);
  expect((await m.sendState(id)).readyRound).toBe(1);
  await m.markSeen(id, 1); await m.release(id, 1);
  await m.stepsSave(id, 'S02', ok.map(() => ['ok', 'ok', 'ok']), true);
  expect((await m.sendState(id)).rounds[0].changed).toBe(true);
  await m.resultDelete(id, 'S01');
  expect((await m.report(id)).marks!.map((x) => x.setNo)).toEqual([2]);
});
