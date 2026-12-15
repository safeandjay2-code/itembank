// เฟส 5 ขั้นส่งรายงาน (โหมดสาธิต ซึ่งทำงานเหมือน migration 0020)
//   นักเรียนเห็นรอบล่าสุดที่สอบครบก่อน → กดรับทราบ/ครูบันทึกว่าดูด้วยกัน → ครูยืนยันทีละรอบ → ผู้ปกครองเห็นฉบับที่ยืนยัน
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { MemoryAlevel } from '../../../src/data/alevelMemory';
import { ParentReportView } from '../../../src/modules/alevel/ParentReportView';
import { ROUND_TITLE, thaiDateTime } from '../../../src/modules/alevel/sendFlow';

async function setup() {
  let admin = true;
  const m = new MemoryAlevel(() => admin, false);
  const id = await m.learnerSave(null, 'นักเรียนส่งรายงาน', 1, null);
  const scan = (n: number, ans = '1') => m.submit({ learnerId: id, setCode: `S0${n}`, answers: Array(30).fill(ans), bubbledSet: String(n), seatRead: 1, remarks: [], replace: true });
  return { m, id, scan, as: (a: boolean) => { admin = a; } };
}

describe('ขั้นส่งรายงาน (โหมดสาธิต)', () => {
  test('ลำดับ: สอบครบ → นักเรียนรับทราบ → ครูยืนยัน → ผู้ปกครองเห็น · ไม่มีอะไรถึงผู้ปกครองเอง', async () => {
    const { m, id, scan, as } = await setup();
    const st = (await m.studentLinkCreate(id)).token, pt = (await m.linkCreate(id)).token;
    expect(st).not.toBe(pt);
    let s = await m.sendState(id);
    expect(s.readyRound).toBeNull();
    expect(s.rounds.map((r) => r.ready)).toEqual([false, false, false]);
    await expect(m.release(id, 1)).rejects.toThrow('ยังสอบไม่ครบ');
    await expect(m.markSeen(id, 1)).rejects.toThrow('ยังสอบไม่ครบ');

    await scan(1); await scan(6);
    expect((await m.sendState(id)).readyRound).toBeNull();
    await scan(2);
    expect((await m.sendState(id)).readyRound).toBe(1);
    await expect(m.release(id, 1)).rejects.toThrow('นักเรียนยังไม่ได้ดู');

    as(false); // นักเรียน/ผู้ปกครองไม่ได้ล็อกอิน
    expect((await m.parentReport(pt)).data.results).toEqual([]);
    expect((await m.parentReport(pt)).round).toBeNull();
    let sr = await m.studentReport(st);
    expect(sr.round).toBe(1);
    expect(sr.seenAt).toBeNull();
    expect(sr.data.results.map((r) => r.setNo)).toEqual([1, 2]);
    await expect(m.studentAck(st, 2)).rejects.toThrow('ยังไม่มีรายงานรอบนี้');
    await expect(m.studentReport(pt)).rejects.toThrow('ใช้ไม่ได้แล้ว');
    await expect(m.parentReport(st)).rejects.toThrow('ใช้ไม่ได้แล้ว');
    await m.studentAck(st, 1);
    sr = await m.studentReport(st);
    expect(sr.seenAt).not.toBeNull();
    await expect(m.release(id, 1)).rejects.toThrow('เฉพาะผู้ดูแล');
    expect((await m.parentReport(pt)).data.results).toEqual([]);

    as(true);
    s = await m.sendState(id);
    expect(s.rounds[0]).toMatchObject({ ready: true, seenVia: 'link', releasedAt: null });
    await m.release(id, 1);
    as(false);
    const p1 = await m.parentReport(pt);
    expect(p1.round).toBe(1);
    expect(p1.releasedAt).not.toBeNull();
    expect(p1.data.results.map((r) => r.setNo)).toEqual([1, 2]);
    const score1 = p1.data.results[0].score;

    // สอบชุด 3–4 และแก้ผลชุด 1: ผู้ปกครองยังเห็นฉบับที่ยืนยัน · นักเรียนเห็นรอบใหม่ก่อน
    as(true);
    await scan(3); await scan(4); await scan(1, '2');
    s = await m.sendState(id);
    expect(s.readyRound).toBe(2);
    expect(s.rounds[0].changed).toBe(true);
    as(false);
    const p2 = await m.parentReport(pt);
    expect(p2.round).toBe(1);
    expect(p2.data.results.map((r) => r.setNo)).toEqual([1, 2]);
    expect(p2.data.results[0].score).toBe(score1);
    sr = await m.studentReport(st);
    expect([sr.round, sr.seenAt, sr.data.results.map((r) => r.setNo)]).toEqual([2, null, [1, 2, 3, 4]]);

    as(true);
    await m.release(id, 1);
    expect((await m.sendState(id)).rounds[0].changed).toBe(false);
    await m.markSeen(id, 2);
    expect((await m.sendState(id)).rounds[1].seenVia).toBe('teacher');
    await m.release(id, 2);
    as(false);
    const p3 = await m.parentReport(pt);
    expect(p3.round).toBe(2);
    expect(p3.data.results.map((r) => r.setNo)).toEqual([1, 2, 3, 4]);
    expect(p3.data.results.flatMap((r) => r.answers).every((a) => a === '' || a === null)).toBe(true);
    expect(p3.data.results.flatMap((r) => r.errors).every((e) => !e || (e.errorId === '' && e.label === null))).toBe(true);
    expect(JSON.stringify(p3)).not.toContain('สำรอง');

    as(true);
    await m.unrelease(id, 2);
    expect((await m.parentReport(pt)).round).toBe(1);
    await m.studentLinkRevoke(id);
    await expect(m.studentReport(st)).rejects.toThrow('ใช้ไม่ได้แล้ว');
    await m.learnerDelete(id);
    await expect(m.parentReport(pt)).rejects.toThrow();
  });

  test('ชุดที่ 6 ไม่ทำให้ครบรอบใด และไม่ไปถึงนักเรียน/ผู้ปกครอง', async () => {
    const { m, id, scan } = await setup();
    const st = (await m.studentLinkCreate(id)).token;
    for (const n of [1, 2, 3, 4, 5, 6]) await scan(n);
    expect((await m.sendState(id)).readyRound).toBe(3);
    const sr = await m.studentReport(st);
    expect(sr.data.results.map((r) => r.setNo)).toEqual([1, 2, 3, 4, 5]);
    expect(sr.data.sets.every((x) => x.setNo <= 5) && sr.data.items.every((x) => x.setNo <= 5)).toBe(true);
  });
});

describe('หน้าตาเฟส 5', () => {
  test('หน้านักเรียนบอกว่าเป็นฉบับนักเรียน · ผู้ปกครองก่อนครูยืนยันเห็นข้อความรอ', async () => {
    const { m, id, scan } = await setup();
    const st = (await m.studentLinkCreate(id)).token, pt = (await m.linkCreate(id)).token;
    await scan(1); await scan(2);
    const sr = await m.studentReport(st);
    const hs = renderToStaticMarkup(createElement(ParentReportView, { report: sr, audience: 'student', after: createElement('div', null, 'กล่องรับทราบ') }));
    expect(hs).toContain('ฉบับนักเรียน');
    expect(hs).toContain('กล่องรับทราบ');
    expect(hs).toContain('คะแนนที่คาดว่าจะเรียกคืนได้');
    const hp = renderToStaticMarkup(createElement(ParentReportView, { report: await m.parentReport(pt) }));
    expect(hp).toContain('รายงานฉบับแรกจะแสดงเมื่อครูวรวุฒิยืนยันผลการประเมินหลังสอบชุดที่ 1–2 แล้ว');
    expect(hp).not.toContain('ฉบับนักเรียน');
    expect(hp).not.toContain('คะแนนที่คาดว่าจะเรียกคืนได้');
  });

  test('ชื่อรอบและวันเวลาไทย', () => {
    expect(Object.values(ROUND_TITLE)).toEqual(['หลังสอบชุดที่ 1–2', 'หลังสอบชุดที่ 3–4', 'หลังสอบชุดที่ 5']);
    expect(thaiDateTime('2026-12-14T08:40:00Z')).toBe('14 ธ.ค. 2569 เวลา 15:40 น.');
    expect(thaiDateTime(null)).toBe('–');
  });
});
