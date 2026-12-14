// กระดาษคำตอบ A-Level (AL1): ตรวจตำแหน่งวง + QR + ให้ตัวอ่านของแอปอ่านแผ่นจำลองจากภาพถ่าย
import { describe, expect, test } from 'vitest';
import { Resvg } from '@resvg/resvg-js';
import { photograph, type PhotoSpec } from '../scan/synth';
import { alevelSheetSvg } from '../../../src/modules/print/alevelSheetSvg';
import { getAlevelTemplate, alAsOnet, alevelQrPayload, parseAlevelQrPayload, alevelNumericValue } from '../../../src/modules/print/alevelTemplate';
import { on1AllBubbles } from '../../../src/modules/print/onetTemplate';
import { readAlevelSheet, readOnetSheet } from '../../../src/modules/scan/omr';
import { toGray } from '../../../src/modules/scan/image';
import { makeRng } from '../../../src/modules/assembly/rng';
import { interpretAlevel } from '../../../src/modules/scan/alevelGrade';

const T = getAlevelTemplate(1);
const B = on1AllBubbles(alAsOnet(T));
const BY = new Map(B.map((b) => [b.key, b]));

function render(setCode: string, keys: string[], seed = 1, pxPerMm = 5) {
  const rnd = makeRng(seed);
  let svg = alevelSheetSvg(T, { setCode, subtitle: 'ทดสอบ' });
  const marks = keys.map((k) => {
    const b = BY.get(k)!; const g = Math.round((0.1 + 0.25 * rnd()) * 255);
    return `<ellipse cx="${b.p.x + (rnd() - 0.5) * 0.4}" cy="${b.p.y + (rnd() - 0.5) * 0.4}" rx="${b.r * 0.85}" ry="${b.r * 0.8}" fill="rgb(${g},${g},${g})"/>`;
  }).join('');
  svg = svg.replace(/<\/svg>\s*$/, `${marks}</svg>`);
  const img = new Resvg(svg, { fitTo: { mode: 'width', value: Math.round(T.paper.width * pxPerMm) }, background: 'white', font: { loadSystemFonts: true } }).render();
  return toGray(img.pixels, img.width, img.height);
}

/** ตีความอย่างง่าย: กลุ่มละ 1 คำตอบ = วงที่เข้มสุด ถ้าเข้มกว่าวงอันดับ 2 ชัดเจน */
function pickIn(dark: Record<string, number>, keys: string[]) {
  const v = keys.map((k) => [k, dark[k]] as const).sort((a, b) => b[1] - a[1]);
  return v[0][1] > 0.35 && v[0][1] - v[1][1] > 0.2 ? v[0][0] : null;
}
function interpret(dark: Record<string, number>) {
  const set = pickIn(dark, T.set_code.codes.map((c: number) => `set:${c}`));
  const mcq = Array.from({ length: 25 }, (_, i) => pickIn(dark, [1, 2, 3, 4, 5].map((c) => `q${i + 1}:${c}`)));
  const col = (id: string, c: number) => pickIn(dark, Array.from({ length: 10 }, (_, d) => `${id}:c${c}:${d}`));
  const seat = [0, 1].map((c) => col('seat', c));
  const num = T.numeric.items.map((n: number) => Array.from({ length: 6 }, (_, c) => col(`q${n}`, c)));
  return { set, mcq, seat, num };
}

describe('AL1 รูปแบบแผ่น', () => {
  test('QR เข้ารหัส/ถอดรหัสได้', () => {
    for (const s of ['S01', 'S06']) expect(parseAlevelQrPayload(alevelQrPayload({ setCode: s, template: 1 }))).toEqual({ setCode: s, template: 1 });
    expect(alevelNumericValue([0, 0, 4, 6, 1, 0])).toBe('46.1');
  });
  test('จำนวนวงครบ ไม่ซ้อนกัน อยู่ในกระดาษ ไม่ทับ QR/มุมดำ', () => {
    expect(B.length).toBe(6 + 25 * 5 + 2 * 10 + 5 * 6 * 10);
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const d = Math.hypot(B[i].p.x - B[j].p.x, B[i].p.y - B[j].p.y);
      expect(d, `${B[i].key} vs ${B[j].key}`).toBeGreaterThan(B[i].r + B[j].r + 0.4);
    }
    const qr = T.qr;
    for (const b of B) {
      expect(b.p.x - b.r).toBeGreaterThan(18); expect(b.p.x + b.r).toBeLessThan(192);
      expect(b.p.y - b.r).toBeGreaterThan(20); expect(b.p.y + b.r).toBeLessThan(279);
      const inQr = b.p.x > qr.x - 3 && b.p.x < qr.x + qr.size + 3 && b.p.y > qr.y - 3 && b.p.y < qr.y + qr.size + 3;
      expect(inQr, b.key).toBe(false);
    }
  });
});

const SHOTS: Record<string, PhotoSpec> = {
  'ถ่ายตรง': { outW: 1080, outH: 1920, fill: 0.78 },
  'เอียง 7° + มุมมอง': { outW: 1080, outH: 1920, fill: 0.68, rotateDeg: 7, perspective: 0.04 },
  'กลับหัว + แสงน้อย': { outW: 1080, outH: 1920, fill: 0.76, rotateDeg: 180, light: 0.45, noise: 5 },
  'เงา + เบลอ': { outW: 1080, outH: 1920, fill: 0.76, shadow: 0.5, blur: 1.5, noise: 4 },
};

describe('ตัวอ่านของแอปอ่านกระดาษ AL1 ได้', () => {
  let seed = 40;
  for (const [name, spec] of Object.entries(SHOTS)) {
    test(name, () => {
      seed++;
      const rnd = makeRng(seed);
      const setNo = 1 + (seed % 6), setCode = `S0${setNo}`;
      const mcq = Array.from({ length: 25 }, () => (rnd() < 0.08 ? 0 : 1 + Math.floor(rnd() * 5)));
      const seat = [Math.floor(rnd() * 4), Math.floor(rnd() * 10)];
      const num = Array.from({ length: 5 }, () => Array.from({ length: 6 }, () => Math.floor(rnd() * 10)));
      const keys = [`set:${setNo}`, `seat:c0:${seat[0]}`, `seat:c1:${seat[1]}`,
        ...mcq.flatMap((c, i) => (c ? [`q${i + 1}:${c}`] : [])),
        ...num.flatMap((ds, k) => ds.map((d, c) => `q${26 + k}:c${c}:${d}`))];
      const g = photograph(render(setCode, keys, seed), { ...spec, seed: seed * 7 });
      const r = readAlevelSheet(g);
      expect(r.ok, (r as any).message).toBe(true);
      if (!r.ok) return;
      expect(r.qr).toEqual({ setCode, template: 1 });
      const it = interpret(r.darkness);
      expect(it.set).toBe(`set:${setNo}`);
      expect(it.mcq).toEqual(mcq.map((c, i) => (c ? `q${i + 1}:${c}` : null)));
      expect(it.seat).toEqual(seat.map((d, c) => `seat:c${c}:${d}`));
      expect(it.num).toEqual(num.map((ds, k) => ds.map((d, c) => `q${26 + k}:c${c}:${d}`)));
      // ตัวตีความของแอป (เกณฑ์ปรับตามแผ่น) ต้องได้ผลเดียวกัน ไม่มี remark
      const ip = interpretAlevel(T, r.darkness, setCode);
      expect(ip.answers.slice(0, 25)).toEqual(mcq.map((c) => (c ? String(c) : null)));
      expect(ip.answers.slice(25)).toEqual(num.map((ds) => String(Number(`${ds.slice(0, 4).join('')}.${ds.slice(4).join('')}`))));
      expect(ip.seat).toMatchObject({ value: seat[0] * 10 + seat[1] || null, status: seat[0] * 10 + seat[1] ? 'ok' : 'missing' });
      expect(ip.bubbledSet).toBe(String(setNo));
      expect(ip.setMismatch).toBe(false);
      expect(ip.remarks.filter((m) => m.code !== 'seat_zero')).toEqual([]);
    }, 60_000);
  }
  test('กระดาษ AL1 ไม่ถูกอ่านเป็นกระดาษ O-NET', () => {
    const r = readOnetSheet(render('S01', [], 3));
    expect(r.ok).toBe(false);
  });
});
