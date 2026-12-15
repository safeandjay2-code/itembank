// เฟส 4 หน้าผู้ปกครอง: ข้อมูลพร้อมแสดง + หน้าที่เรนเดอร์จริง + ลิงก์รายคน (โหมดสาธิต)
//   ข้อตกลง: ไม่มีชุด 6 · ระดับ 5 ชื่อทางการ · ชื่อทักษะตรงหัวการ์ด · ไม่แนะนำการ์ดปูพื้น · ไม่ใส่จำนวนคาบ
import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { CARD_LABEL, DEFAULT_RULES, type ItemOutcome, type ItemSkillMap, type SkillGroup } from '../../../src/modules/alevel/cards';
import { analyzeLearner } from '../../../src/modules/alevel/analyze';
import { buildTeacherView } from '../../../src/modules/alevel/teacherView';
import { buildParentView } from '../../../src/modules/alevel/parentView';
import { ParentReportView } from '../../../src/modules/alevel/ParentReportView';
import { MemoryAlevel } from '../../../src/data/alevelMemory';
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
const html = (d: AlevelReportData, phone: string | null = null) =>
  renderToStaticMarkup(createElement(ParentReportView, { report: { learnerName: d.learner.name, phone, data: d } }));
const LABELS = Object.values(CARD_LABEL);
/** คำที่ไม่ควรมีในหน้าผู้ปกครอง: ชุดสำรอง/ชุด 6 · ระดับแบบไม่เป็นทางการ · การ์ดปูพื้น · จำนวนคาบที่ครูไม่ได้กำหนด */
function clean(h: string) {
  expect(h).not.toMatch(/ชุด(ที่)?\s*6/);
  expect(h).not.toContain('สำรอง');
  expect(h).not.toContain('การ์ด'); // คำภายในของครู
  for (const bad of ['อ่อน', 'แย่', 'เก่ง', 'สีแดง', 'ปูพื้น']) expect(h).not.toContain(bad);
  expect(h).not.toMatch(/[A-Z]\d-0/);
  expect(h).not.toMatch(/\d+\s*คาบ/);
}

const G: SkillGroup[] = [
  { code: 'X1', name: 'ทักษะน้ำหนักสูง', strand: 'หัวข้อ ก', weight: 10 },
  { code: 'X2', name: 'ทักษะน้ำหนักต่ำ', strand: 'หัวข้อ ก', weight: 3 },
  { code: 'X3', name: 'ทักษะข้อมูลน้อย', strand: 'หัวข้อ ข', weight: 2 },
  { code: 'X4', name: 'ทักษะอีกหัวข้อ', strand: 'หัวข้อ ค', weight: 4 },
];
const I: ItemSkillMap[] = [];
for (let s = 1; s <= 6; s++) for (let n = 1; n <= 6; n++)
  I.push({ setNo: s, itemNo: n, points: 2, groups: [{ code: n <= 2 ? 'X1' : n <= 4 ? 'X2' : 'X4', main: true }, ...(s === 1 && n === 4 ? [{ code: 'X3', main: false }] : [])] });
const set = (s: number, ok: (n: number) => boolean): ItemOutcome[] =>
  [1, 2, 3, 4, 5, 6].map((n) => ({ setNo: s, itemNo: n, answered: true, correct: ok(n), errorGroup: null }));
const weak = (n: number) => n >= 5;


describe('หน้าผู้ปกครอง (ข้อมูลสมมุติ)', () => {
  test('ยังไม่ครบชุด 1–2: แสดงว่ายังไม่มีผล ไม่แสดงระดับหรือคะแนนเรียกคืน', () => {
    const d = reportOf(G, I, set(1, () => true));
    const v = buildParentView(d);
    expect(v.waiting).toBe(true);
    const h = html(d);
    expect(h).toContain('parent-waiting');
    expect(h).not.toContain('parent-recoverable');
    clean(h);
  });
  test('หลังชุด 1–2: ตัวเลขตรงกับหน้าครู ลำดับ รายการรอประเมิน และแผน', () => {
    const d = reportOf(G, I, [...set(1, weak), ...set(2, weak)]);
    const v = buildParentView(d), t = buildTeacherView(d, analyzeLearner(d));
    expect(v.recoverable).toBe(t.recoverable);
    expect(v.counts).toEqual(t.counts);
    expect(v.ranked.map((c) => c.code)).toEqual(['X1', 'X2']);
    expect(v.redCount).toBe(1);
    expect(v.whites.map((c) => [c.code, c.pendingText])).toEqual([['X3', 'จะประเมินหลังชุดที่ 3–4']]);
    expect(buildParentView(reportOf(G, I, [...set(1, weak), ...set(2, weak), ...set(3, weak), ...set(4, weak)])).whites[0].pendingText)
      .toBe('ทำครบชุดที่ 1–4 แล้ว แต่ข้อสอบวัดทักษะนี้ยังไม่พอ');
    expect(v.stageTitle).toBe('หลังสอบชุดที่ 1–2');
    expect(v.avg).toEqual({ label: 'คะแนนเฉลี่ยชุดที่ 1–2', value: 4, max: 12 });
    expect(v.ranked[0].wrong).toBe('ชุดที่ 1 ข้อ 1, 2 · ชุดที่ 2 ข้อ 1, 2');
    expect(v.greens.map((c) => [c.code, c.wrong, c.perSet])).toEqual([['X4', '', [{ setNo: 1, correct: 2, answered: 2 }, { setNo: 2, correct: 2, answered: 2 }]]]);
    expect(v.plan.at(-1)!.text).toContain('ชุดที่ 3–4');
    expect(v.timeline.map((s) => s.k)).toEqual(['done', 'now', 'next', 'next', 'next', 'next']);
    expect(v.timeline[0].sub).toBe('เสร็จแล้ว · รายงานฉบับนี้');
    const h = html(d);
    expect(h).toContain('A-Level คณิตศาสตร์ประยุกต์ 1');
    expect(h).toContain('คณิตครูวรวุฒิ');
    expect(h).toContain('คะแนนที่คาดว่าจะเรียกคืนได้');
    expect(h).toContain('Created by Teacher Worawut Laowang');
    expect(h).not.toContain('tel:'); // ไม่มีเบอร์ = ไม่มีปุ่มโทร
    clean(h);
  });
  test('ชุดที่ 6 ไม่มีผลต่อสิ่งใดในหน้าผู้ปกครอง และไม่ปรากฏเลย', () => {
    const base = [...set(1, weak), ...set(2, weak), ...set(3, weak), ...set(4, weak), ...set(5, () => true)];
    const a = reportOf(G, I, base), b = reportOf(G, I, [...base, ...set(6, () => false)]);
    const va = buildParentView(a), vb = buildParentView(b);
    expect(vb).toEqual(va);
    expect(vb.scores.map((s) => s.setNo)).toEqual([1, 2, 3, 4, 5]);
    expect(vb.stageTitle).toBe('หลังสอบชุดที่ 5');
    expect(vb.timeline.map((s) => s.k)).toEqual(['done', 'done', 'done', 'done', 'done', 'now']);
    const h = html(b);
    expect(h).toBe(html(a));
    clean(h);
  });
  test('หน้าที่เรนเดอร์: ทุกทักษะชื่อตรงหัวการ์ด ระดับใช้ 5 ชื่อทางการเท่านั้น', () => {
    const d = reportOf(G, I, [...set(1, weak), ...set(2, (n) => n !== 1), ...set(3, weak), ...set(4, weak)]);
    const v = buildParentView(d);
    // เปิดทุกหัวข้อด้วยข้อมูล: ชื่อการ์ดอยู่ในหัวข้อ (render แบบปิด) — ตรวจจากข้อมูลพร้อมแสดง
    expect(v.topics.flatMap((t) => t.cards.map((c) => [c.code, c.name])).sort()).toEqual(G.map((g) => [g.code, g.name]).sort());
    for (const c of v.topics.flatMap((t) => t.cards)) if (c.level) expect(LABELS).toContain(c.label);
    expect(v.topics.map((t) => t.topic).sort()).toEqual(['หัวข้อ ก', 'หัวข้อ ข', 'หัวข้อ ค']);
    const h = html(d, '081-234-5678');
    expect(h).toContain('href="tel:0812345678"');
    for (const l of LABELS) expect(h.includes(l) || v.counts[(Object.entries(CARD_LABEL).find(([, x]) => x === l)![0]) as keyof typeof v.counts] === 0).toBe(true);
    for (const c of v.ranked) expect(h).toContain(c.name);
    clean(h);
  });
});

describe('ลิงก์รายงานผู้ปกครอง (โหมดสาธิต)', () => {
  test('สร้าง เปิดโดยไม่ต้องเป็นผู้ดูแล ต่ออายุ ยกเลิก · ไม่มีชุด 6 และไม่มีคำตอบจริง', async () => {
    let admin = true;
    const m = new MemoryAlevel(() => admin, false);
    const id = await m.learnerSave(null, 'นักเรียนทดสอบ', 1, null);
    for (const n of [1, 2, 6]) await m.submit({ learnerId: id, setCode: `S0${n}`, answers: Array(30).fill('1'), bubbledSet: String(n), seatRead: 1, remarks: [] });
    expect(await m.linkGet(id)).toBeNull();
    const k = await m.linkCreate(id);
    expect(k.token).toMatch(/^[0-9a-f]{64}$/);
    // เฟส 5: ผู้ปกครองเห็นผลหลังนักเรียนเห็นและครูยืนยันแล้วเท่านั้น
    expect((await m.parentReport(k.token)).data.results).toEqual([]);
    await m.markSeen(id, 1);
    await m.release(id, 1);
    admin = false;
    const r = await m.parentReport(k.token);
    expect(r.learnerName).toBe('นักเรียนทดสอบ');
    expect(r.data.sets.map((s) => s.setNo)).toEqual([1, 2, 3, 4, 5]);
    expect(r.data.results.map((x) => x.setNo)).toEqual([1, 2]);
    expect(r.data.items.every((i) => i.setNo <= 5)).toBe(true);
    expect(r.data.results.flatMap((x) => x.answers).every((a) => a === '' || a === null)).toBe(true);
    expect(r.data.results.flatMap((x) => x.errors).every((e) => !e || (e.errorId === '' && e.label === null))).toBe(true);
    await expect(m.linkGet(id)).rejects.toThrow();
    await expect(m.parentReport('xyz')).rejects.toThrow('ลิงก์รายงานไม่ถูกต้อง');
    admin = true;
    const k2 = await m.linkCreate(id);
    expect(k2.token).not.toBe(k.token);
    await expect(m.parentReport(k.token)).rejects.toThrow('ลิงก์รายงานนี้ใช้ไม่ได้แล้ว');
    await m.linkRevoke(id);
    await expect(m.parentReport(k2.token)).rejects.toThrow('ลิงก์รายงานนี้ใช้ไม่ได้แล้ว');
    const k3 = await m.linkCreate(id);
    await m.learnerDelete(id);
    await expect(m.parentReport(k3.token)).rejects.toThrow();
  });
});

const DIR = process.env.ALEVEL_PRIVATE ?? '';
const SRC = DIR && `${DIR}/cards_golden.json`, HAND = DIR && `${DIR}/phase2_handcheck.json`;
describe.skipIf(!DIR || !existsSync(SRC) || !existsSync(HAND))('หน้าผู้ปกครองตรงกับตัวเลขคิดมือ 4 แบบ (ข้อมูลจริง 37 การ์ด)', () => {
  const data = DIR && existsSync(SRC) ? JSON.parse(readFileSync(SRC, 'utf8')) : { cases: [], groups: [], items: [] };
  const hand: Record<string, any> = DIR && existsSync(HAND) ? JSON.parse(readFileSync(HAND, 'utf8')) : {};
  for (const [name, e] of Object.entries(hand)) test(name, () => {
    let outs: ItemOutcome[] = data.cases.find((c: any) => c.name === e.case).outcomes;
    if (name === 'ทำแค่ชุด1-2') outs = outs.filter((o) => o.setNo <= 2);
    const d = reportOf(data.groups, data.items, outs);
    const v = buildParentView(d);
    expect(v.total).toBe(37);
    expect(v.recoverable).toBe(e.recoverable);
    expect(v.ranked.map((c) => c.code)).toEqual(e.ranked);
    const all = v.topics.flatMap((t) => t.cards);
    expect(all).toHaveLength(37);
    for (const c of all) expect({ g: c.code, level: c.level, gain: c.gain, rank: c.rank, name: c.name })
      .toEqual({ g: c.code, level: e.cards[c.code].current, gain: e.cards[c.code].gain, rank: e.cards[c.code].rank,
        name: data.groups.find((g: SkillGroup) => g.code === c.code).name });
    expect(v.topics).toHaveLength(13);
    expect(v.scores.every((s) => s.setNo <= 5)).toBe(true);
    const h = html(d);
    for (const c of v.ranked) expect(h).toContain(c.name);
    for (const c of v.greens) expect(h).toContain(c.name);
    for (const c of v.whites) expect(h).toContain(c.name);
    clean(h);
  });
});
