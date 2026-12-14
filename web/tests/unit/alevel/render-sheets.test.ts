// สร้างไฟล์ SVG/PNG กระดาษคำตอบ AL1 ชุด S01–S06 ไว้ดู (ไม่ใช่การทดสอบตรรกะ) — ใช้เมื่อ ALEVEL_OUT ตั้งไว้
import { test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { alevelSheetSvg } from '../../../src/modules/print/alevelSheetSvg';
import { getAlevelTemplate } from '../../../src/modules/print/alevelTemplate';

const OUT = process.env.ALEVEL_OUT;
test.skipIf(!OUT)('เขียนไฟล์กระดาษคำตอบ AL1', () => {
  const t = getAlevelTemplate(1);
  mkdirSync(OUT!, { recursive: true });
  for (let i = 1; i <= 6; i++) {
    const code = `S0${i}`;
    const svg = alevelSheetSvg(t, { setCode: code, subtitle: `คณิตครูวรวุฒิ · ข้อสอบคู่ขนาน ชุดที่ ${i}${i === 6 ? ' (สำรอง)' : ''}` });
    writeFileSync(`${OUT}/AL1_${code}.svg`, svg);
    // resvg จัดสระอำผิดในฟอนต์ Sarabun → แยกเป็นนิคหิต+สระอา เฉพาะตอนวาดภาพ (หน้าตาเหมือนเดิม)
    const png = new Resvg(svg.replace(/\u0e33/g, '\u0e4d\u0e32'), { fitTo: { mode: 'width', value: 2480 }, background: 'white', font: { loadSystemFonts: true } }).render().asPng();
    writeFileSync(`${OUT}/AL1_${code}.png`, png);
  }
});
