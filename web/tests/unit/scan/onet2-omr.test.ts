// กระดาษคำตอบแบบใหม่ ON2 (หน้าเดียว ตามรายละเอียด Pre O-NET 2569): แบบกระดาษ · เลขที่นั่งสอบ · อ่านภาพ · กฎการถามครู
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { photograph, type MarkKind, type PhotoSpec } from './synth';
import { ON2, randomOnet, renderOnetSheet, type OnetMark } from './onetSynth';
import { readOnetSheet, readSheet } from '../../../src/modules/scan/omr';
import { interpretOnet } from '../../../src/modules/scan/onetGrade';
import { on1AllBubbles, ONET_CURRENT_TEMPLATE } from '../../../src/modules/print/onetTemplate';
import { onetSheetFor } from '../../../src/modules/print/onetSheets';
import { parseSeatNumber, roomCode, seatNumber } from '../../../src/modules/onet/seatNumber';
import { processRead, readKey, submitInput } from '../../../src/modules/onet/scanFlow';
import { makeRng } from '../../../src/modules/assembly/rng';
import { DEFAULT_SCAN } from '../../../src/modules/scan/grade';

const ROOM = 'c0ffee00-1111-4222-8333-444455556666';
const CODE = roomCode(ROOM);
const SETS = ['S01', 'S02', 'S03', 'S04', 'S05', 'S06'];
const seatMarks = (num: string, kind: MarkKind = 'normal'): OnetMark[] => [...num].map((d, i) => ({ key: `seat:c${i}:${d}`, kind }));

describe('แบบกระดาษ ON1 เดิมไม่เปลี่ยน', () => {
  test('ค่าเริ่มต้นยังเป็นรุ่น 1 และภาพที่วาดเหมือนเดิมทุกตัวอักษร', () => {
    expect(ONET_CURRENT_TEMPLATE).toBe(1);
    const h = createHash('sha256');
    for (const s of SETS) h.update(onetSheetFor(1, s));
    expect(h.digest('hex')).toBe('97deadbb553fca6fab0b26758d43e40176a8ea124209f4f400a8f31f128bbcf8');
  });
});

describe('แบบกระดาษ ON2', () => {
  test('จำนวนวง · ไม่ซ้อนกัน · ไม่ทับมุมดำ/QR', () => {
    const all = on1AllBubbles(ON2);
    expect(all).toHaveLength(6 + 44 + 80 + 120 + 2);
    expect(new Set(all.map((b) => b.key)).size).toBe(all.length);
    const k = ON2.corner_marks.size, q = ON2.qr;
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      for (let j = i + 1; j < all.length; j++)
        expect(Math.hypot(a.p.x - all[j].p.x, a.p.y - all[j].p.y), `${a.key} ชน ${all[j].key}`).toBeGreaterThan(a.r + all[j].r + 0.8);
      expect(a.p.x - a.r).toBeGreaterThan(18); expect(a.p.x + a.r).toBeLessThan(192);
      expect(a.p.y - a.r).toBeGreaterThan(18); expect(a.p.y + a.r).toBeLessThan(279);
      const hit = (x: number, y: number, s: number, pad: number) => a.p.x + a.r > x - pad && a.p.x - a.r < x + s + pad && a.p.y + a.r > y - pad && a.p.y - a.r < y + s + pad;
      for (const [x, y] of ON2.corner_marks.top_left) expect(hit(x, y, k, 2), `${a.key} ใกล้มุมดำ`).toBe(false);
      expect(hit(q.x, q.y, q.size, 1), `${a.key} ทับ QR`).toBe(false);
    }
  });
  test('รายละเอียดครบตามต้นฉบับ และไม่ใช้ชื่อหน่วยงานทางการ', () => {
    const svg = onetSheetFor(2, 'S03');
    for (const s of ['ประถมศึกษาปีที่ 6', 'เลขประจำตัวประชาชน 13 หลัก', 'สถานที่สอบ', 'ห้องสอบ', 'วันที่สอบ', 'เลขที่นั่งสอบ', 'กรณีขาดสอบ', 'กรณียกเลิกกระดาษ',
      'คำแนะนำ', 'ตัวอย่าง', 'รหัสวิชา 64', 'รหัสชุดข้อสอบวิชาคณิตศาสตร์', 'ตอนที่ 1 :', 'ตอนที่ 2 :', '052', 'Created by Teacher Worawut Laowang'])
      expect(svg, s).toContain(s);
    expect(svg).not.toMatch(/สทศ|NIETS|สถาบันทดสอบ/);
  });
});

describe('เลขที่นั่งสอบ 8 หลัก', () => {
  test('ถอดกลับได้ทุกเลขที่ · จับผิด 1 หลักและสลับหลักติดกันได้ทุกกรณี', () => {
    expect(roomCode(ROOM)).toBe(CODE);
    expect(roomCode('00000000-0000-4000-8000-000000000000')).toMatch(/^[1-9]\d{4}$/);
    for (let n = 1; n <= 99; n++) {
      const s = seatNumber(CODE, n);
      expect(parseSeatNumber(s)).toEqual({ room: CODE, seat: n, checkOk: true });
      for (let i = 0; i < 8; i++) {
        for (let d = 0; d <= 9; d++) if (String(d) !== s[i]) expect(parseSeatNumber(s.slice(0, i) + d + s.slice(i + 1))!.checkOk).toBe(false);
        if (i < 7 && s[i] !== s[i + 1]) expect(parseSeatNumber(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2))!.checkOk).toBe(false);
      }
    }
    expect(() => seatNumber(CODE, 0)).toThrow();
    expect(() => seatNumber(CODE, 100)).toThrow();
  });
});

describe('กฎการตีความเลขที่นั่งสอบ (ความเข้มสังเคราะห์)', () => {
  const base = (num: string | null, extra: Record<string, number> = {}) => {
    const d: Record<string, number> = Object.fromEntries(on1AllBubbles(ON2).map((b) => [b.key, 0.02]));
    for (const k of ['q1:1', 'q2:2', 'q3:3', 'q4:4', 'q5:1', 'q6:2', 'q7:3', 'q8:4', 'q9:1', 'q10:2', 'q11:3', 'q12:c0:0', 'q12:c1:5', 'q12:c2:2', 'set:200']) d[k] = 0.6;
    if (num) [...num].forEach((c, i) => { d[`seat:c${i}:${c}`] = 0.6; });
    return { ...d, ...extra };
  };
  const read = (d: Record<string, number>, room: string | undefined = CODE) => interpretOnet(ON2, d, 'S02', DEFAULT_SCAN, room);
  const S7 = seatNumber(CODE, 7);

  test('ถูกต้อง → บันทึกได้ทันที ไม่มี remark', () => {
    const it = read(base(S7));
    expect(it.seat).toMatchObject({ status: 'ok', value: 7 });
    expect(it.answers[11]).toBe('052');
    expect(it.remarks).toEqual([]);
  });
  test('เลขตรวจผิด → ครูพิมพ์ ไม่เดา', () => {
    const bad = S7.slice(0, 7) + ((Number(S7[7]) + 1) % 10);
    const it = read(base(bad));
    expect(it.seat).toMatchObject({ status: 'missing', value: null, suggested: null });
    expect(it.remarks[0].code).toBe('seat_check');
  });
  test('เลขของห้องอื่น → ครูพิมพ์', () => {
    const other = CODE === '12345' ? '54321' : '12345';
    const it = read(base(seatNumber(other, 7)));
    expect(it.seat).toMatchObject({ status: 'missing', value: null, suggested: null });
    expect(it.remarks[0].code).toBe('seat_room');
  });
  test('ไม่ระบายเลย / ระบายขาด 1 หลัก (เสนอค่า) / ระบายเกิน', () => {
    expect(read(base(null)).seat).toMatchObject({ status: 'missing', suggested: null });
    for (let i = 0; i < 8; i++) {
      expect(read(base(S7, { [`seat:c${i}:${S7[i]}`]: 0.02 })).seat).toMatchObject({ status: 'missing', value: null, suggested: 7 });
      expect(read(base(S7, { [`seat:c${i}:${(Number(S7[i]) + 1) % 10}`]: 0.6 })).seat).toMatchObject({ status: 'missing', value: null });
    }
    // ขาด 3 หลักท้าย → ไม่มีทางรู้ว่าเป็นใคร ต้องไม่เสนอค่า
    expect(read(base(S7, Object.fromEntries([5, 6, 7].map((i) => [`seat:c${i}:${S7[i]}`, 0.02])))).seat.suggested).toBeNull();
  });
  test('จาง 1 หลัก (เลขตรวจยืนยัน) → ใช้ได้ · จาง 2 หลักท้าย → ครูยืนยัน', () => {
    expect(read(base(S7, { [`seat:c6:${S7[6]}`]: 0.2 })).seat).toMatchObject({ status: 'ok', value: 7 });
    expect(read(base(S7, { [`seat:c6:${S7[6]}`]: 0.2, [`seat:c7:${S7[7]}`]: 0.2 })).seat).toMatchObject({ status: 'confirm', value: null, suggested: 7 });
  });
  test('กรรมการระบายขาดสอบ/ยกเลิก → ไม่บันทึกเอง ถามครูก่อน', () => {
    for (const [k, code] of [['absent', 'seat_absent'], ['void', 'seat_void']]) {
      const it = read(base(S7, { [`proctor:${k}`]: 0.6 }));
      expect(it.seat).toMatchObject({ status: 'confirm', value: null, suggested: 7 });
      expect(it.remarks[0].code).toBe(code);
    }
  });
});

const sets = SETS.map((code, i) => ({ code, setNo: i + 1, title: '', bubbleCode: `${(i + 1) * 100}`, subjectId: 'MATH', gradeId: 'P6', isFree: true, isTrial: false, usable: true, itemCount: 15 }));

/** สุ่มแผ่น ON2 จากตัวสุ่มเดิม เปลี่ยนเฉพาะเลขที่เป็น 8 หลัก */
function sheet2(setCode: string, seed: number, kinds?: MarkKind[]) {
  const { marks, truth } = randomOnet(setCode, seed, { kinds, seatTensBlank: 0, seatMulti: 0 });
  const seat = 1 + (seed * 37) % 99;
  const kind = kinds?.[seed % kinds.length] ?? 'normal';
  return { seat, truth, marks: [...marks.filter((m) => !m.key.startsWith('seat:')), ...seatMarks(seatNumber(CODE, seat), kind)] };
}
function fit(p: PhotoSpec): PhotoSpec {
  const W = p.outW ?? 1080, H = p.outH ?? 1920, a = Math.abs(((p.rotateDeg ?? 0) * Math.PI) / 180), k = 210 / 297, j = 1 + 2 * (p.perspective ?? 0);
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const h = Math.min((0.92 * W) / ((k * c + s) * j), (0.92 * H) / ((k * s + c) * j));
  return { outW: W, outH: H, ...p, fill: (h / H) * (p.fill ?? 1) };
}
function grade(setCode: string, seed: number, spec: PhotoSpec | null, kinds?: MarkKind[]) {
  const s = sheet2(setCode, seed, kinds);
  const g = renderOnetSheet({ setCode, marks: s.marks, seed, version: 2 });
  const r = readOnetSheet(spec ? photograph(g, { ...fit(spec), seed: seed * 3 }) : g);
  const p = processRead(r, sets, DEFAULT_SCAN, ROOM);
  const silent: string[] = [], noisy: string[] = [];
  if (p.kind === 'read') {
    s.truth.answers.forEach((e, i) => {
      const flagged = p.interp.items[i].ambiguous || p.interp.remarks.some((m) => m.item === i + 1);
      const want = e === 'multi' ? null : e;
      if (p.interp.answers[i] !== want) (flagged ? noisy : silent).push(`ข้อ ${i + 1}: คาด ${e} ได้ ${p.interp.answers[i]}`);
      else if (s.truth.partial.includes(i + 1) && !flagged) silent.push(`ข้อ ${i + 1}: ระบายไม่ครบแต่ไม่มี remark`);
    });
    const st = p.interp.seat;
    if (st.status === 'ok' && st.value !== s.seat) silent.push(`เลขที่: คาด ${s.seat} ได้ ${st.value}`);
    if (st.status !== 'ok') noisy.push(`เลขที่ ${s.seat}: ${st.status} ${p.interp.remarks[0]?.message}`);
    if (p.interp.bubbledSet !== s.truth.bubbledSet) noisy.push(`รหัสชุด: คาด ${s.truth.bubbledSet} ได้ ${p.interp.bubbledSet}`);
  }
  return { p, silent, noisy, seat: s.seat };
}

const PHOTOS: Record<string, PhotoSpec | null> = {
  'สแกนเนอร์': null, 'ถ่ายตรง': {}, 'เอียง 8° + มุมมอง': { rotateDeg: 8, perspective: 0.05 }, 'เอียงกลับ −10°': { rotateDeg: -10, perspective: 0.03 },
  'กลับหัว': { rotateDeg: 180, perspective: 0.02 }, 'ถือแนวนอน': { rotateDeg: 90, outW: 1920, outH: 1080 }, 'แสงน้อย': { light: 0.38, noise: 6, rotateDeg: -4 },
  'เงาพาด + แสงไล่': { shadow: 0.6, gradient: 0.4, rotateDeg: 3 }, 'เบลอ + noise': { blur: 2, noise: 5 }, 'กระดาษโค้ง': { curl: 1.5, perspective: 0.03 },
  'ไกล': { fill: 0.75, noise: 3 }, 'รวมหลายอย่าง': { light: 0.5, shadow: 0.5, blur: 1, noise: 4, rotateDeg: 12, perspective: 0.04 },
};

describe('อ่านภาพกระดาษ ON2 — ภาพชัดต้องถูก 100%', () => {
  let seed = 800;
  for (const [name, spec] of Object.entries(PHOTOS)) test(name, () => {
    for (let k = 0; k < 2; k++) {
      seed++;
      const { p, silent, noisy } = grade(SETS[seed % 6], seed, spec);
      expect(p.kind, (p as any).message).toBe('read');
      expect(silent).toEqual([]);
      expect(noisy).toEqual([]);
    }
  }, 60_000);

  test('ฝนจาง — ผิดเงียบ 0', () => {
    const all: string[] = [];
    for (let k = 0; k < 8; k++) {
      const { p, silent } = grade(SETS[k % 6], 900 + k, { rotateDeg: k - 4, perspective: 0.02, shadow: 0.3 }, ['faint', 'scribble']);
      expect(p.kind).toBe('read');
      all.push(...silent);
    }
    expect(all).toEqual([]);
  }, 120_000);

  test('วงกรรมการคุมสอบอ่านจากภาพได้', () => {
    const g = renderOnetSheet({ setCode: 'S01', version: 2, marks: [...seatMarks(seatNumber(CODE, 12)), { key: 'proctor:absent', kind: 'normal' }] });
    const p = processRead(readOnetSheet(photograph(g, fit({ rotateDeg: 3 }))), sets, DEFAULT_SCAN, ROOM);
    if (p.kind !== 'read') throw new Error(p.message);
    expect(p.interp.seat).toMatchObject({ status: 'confirm', suggested: 12 });
    expect(p.interp.remarks.map((r) => r.code)).toContain('seat_absent');
    // ครูยืนยันแล้ว: เรื่องเลขที่ไม่ติดไปกับผลที่บันทึก
    expect(submitInput('r', p, 12).remarks.some((m) => m.code.startsWith('seat_'))).toBe(false);
    expect(readKey(p)).toContain('confirm|12');
  }, 60_000);

  test('ตัวอ่านคลังข้อสอบหลักไม่รับกระดาษ ON2', () => {
    expect(readSheet(renderOnetSheet({ setCode: 'S01', marks: [], version: 2 }))).toMatchObject({ ok: false, reason: 'onet_sheet' });
  });
});

// ทดสอบหนัก (ไม่รันใน CI): ONET_STRESS=200 npx vitest run tests/unit/scan/onet2-omr.test.ts
const N = Number(process.env.ONET_STRESS ?? 0);
const FROM = Number(process.env.ONET_STRESS_FROM ?? 0);
test.skipIf(!N)('stress ON2', () => {
  const rnd = makeRng(2570 + FROM);
  let fails = 0, silent = 0, noisy = 0;
  const kinds = process.env.ONET_STRESS_KINDS?.split(',') as MarkKind[] | undefined;
  for (let k = 0; k < N; k++) {
    const spec: PhotoSpec = { rotateDeg: (rnd() - 0.5) * 30 + (rnd() < 0.15 ? 180 : 0), perspective: rnd() * 0.05, light: rnd() < 0.3 ? 0.35 + rnd() * 0.3 : 1,
      shadow: rnd() < 0.4 ? rnd() * 0.6 : 0, gradient: rnd() * 0.4, noise: rnd() * 6, blur: rnd() < 0.3 ? 1 + Math.floor(rnd() * 2) : 0, curl: rnd() < 0.3 ? rnd() * 1.5 : 0, fill: 0.85 + rnd() * 0.15 };
    const r = grade(SETS[k % 6], 30000 + FROM + k, spec, kinds);
    if (r.p.kind !== 'read') { fails++; console.log('FAIL', k, r.p.message); continue; }
    silent += r.silent.length; noisy += r.noisy.length;
    r.silent.forEach((s) => console.log('SILENT', k, s, JSON.stringify(spec)));
  }
  console.log(`ON2 STRESS ${N} แผ่น: อ่านไม่ได้ ${fails}, ผิดเงียบ ${silent}, ถามครูเกิน ${noisy}`);
  expect(silent).toBe(0);
}, 3_600_000);
