// วาดกระดาษคำตอบ O-NET แบบ ON2 (A4 หน้าเดียว) เป็น SVG หน่วย มม.
// รายละเอียดตามกระดาษคำตอบ Pre O-NET ปีการศึกษา 2569 (ต้นฉบับ 2 หน้า) ย่อรวมหน้าเดียว: เลขที่นั่งสอบ 8 หลัก · รหัสวิชา 64
//   · เลขประจำตัวประชาชน · ช่องกรรมการคุมสอบ · คำแนะนำและตัวอย่างการระบาย · รหัสชุด 100–600 · ตอนที่ 1–2 · ตัวอย่าง 052
// ของเราเอง: หัวกระดาษ (ไม่ใช้ตราหน่วยงาน) · มุมดำ 4 มุม · QR · พิมพ์ขาวดำ ถ่ายเอกสารได้
import { qrPath, SHEET_FONT } from './answerSheetSvg';
import {
  digitGeom, on1DigitBlock, on1DigitCenter, on1McqCenter, on1McqNumberPos, on1SetCodeCenter, onetQrPayload, setCodeCellW,
  type OnetTemplate,
} from './onetTemplate';
import type { OnetSheetInfo } from './onetSheetSvg';

const r2 = (n: number) => Math.round(n * 1000) / 1000;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const INK = '#1a1a1a';
const LINE = '#777';
const FILL = '#ececec';

function text(x: number, y: number, s: string, size: number, o: { anchor?: string; bold?: boolean; fill?: string; under?: boolean; role?: string } = {}) {
  return `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.bold ? ' font-weight="700"' : ''}`
    + `${o.under ? ' text-decoration="underline"' : ''}${o.fill ? ` fill="${o.fill}"` : ''}${o.role ? ` data-role="${o.role}"` : ''}>${esc(s)}</text>`;
}
const rect = (x: number, y: number, w: number, h: number, o: { fill?: string; sw?: number; stroke?: string } = {}) =>
  `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" fill="${o.fill ?? 'none'}" stroke="${o.stroke ?? INK}" stroke-width="${o.sw ?? 0.3}"/>`;
const hline = (x: number, y: number, w: number, sw = 0.25, c = LINE) => `<path d="M${r2(x)} ${r2(y)}h${r2(w)}" stroke="${c}" stroke-width="${sw}" fill="none"/>`;
const vline = (x: number, y0: number, y1: number, sw = 0.25, c = LINE) => `<path d="M${r2(x)} ${r2(y0)}V${r2(y1)}" stroke="${c}" stroke-width="${sw}" fill="none"/>`;
const dots = (x: number, y: number, w: number) => `<path d="M${r2(x)} ${r2(y)}h${r2(w)}" stroke="${INK}" stroke-width="0.3" stroke-dasharray="0.3 0.9" fill="none"/>`;

function bubble(x: number, y: number, r: number, label: string, filled = false) {
  if (filled) return `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r}" fill="#111"/>`;
  return `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r}" fill="none" stroke="${INK}" stroke-width="0.26"/>`
    + `<text x="${r2(x)}" y="${r2(y + r * 0.45)}" font-size="${r2(r * 1.25)}" text-anchor="middle" fill="#9a9a9a">${label}</text>`;
}

function header(t: OnetTemplate, s: OnetSheetInfo): string {
  const P: string[] = [];
  const top = t.header.y, L = t.header.x, bottom = top + digitGeom(t, 'seat').h;
  const xSign = 48, xName = 76, xSub = t.subject!.x, xSeat = t.seat.x;
  P.push(rect(L, top, xSub + t.subject!.w - L, bottom - top));

  // หัวกระดาษของเราเอง
  P.push(text((L + xName) / 2, top + 7, 'ห้อง O-NET', 6.4, { anchor: 'middle', bold: true, role: 'title' }));
  P.push(text((L + xName) / 2, top + 11.6, 'กระดาษฝึกทำข้อสอบ คณิตศาสตร์', 3.3, { anchor: 'middle' }));
  P.push(text((L + xName) / 2, top + 15.7, s.short ?? s.subtitle, 3.3, { anchor: 'middle', role: 'subtitle' }));

  // กรรมการคุมสอบ
  const yA = 28.6, yV = 48.6;
  P.push(hline(L, yA, xName - L, 0.3, INK), hline(L, yV, xName - L, 0.3, INK), vline(xSign, yA, bottom, 0.3, INK), vline(xName, top, bottom, 0.3, INK));
  const pr = t.proctor!;
  ([['absent', yA, 'กรณีขาดสอบ'], ['void', yV, 'กรณียกเลิกกระดาษ']] as const).forEach(([k, y, label]) => {
    P.push(text(34, y + 4, 'กรรมการคุมสอบระบาย', 2.5, { anchor: 'middle', bold: true }), text(34, y + 7.6, label, 2.5, { anchor: 'middle', bold: true }));
    P.push(bubble(pr[k].x, pr[k].y, pr.radius, pr[k].label));
    P.push(text(34, y + 17.6, '(ใช้ดินสอ 2B เท่านั้น)', 2.5, { anchor: 'middle' }));
  });
  const sign = (y: number, cap: string | null) => {
    P.push(text(xSign + 1, y, '(ลงชื่อ)', 2.4), dots(xSign + 8, y, 18.5));
    if (cap) P.push(text((xSign + xName) / 2, y + 3.8, cap, 2.35, { anchor: 'middle' }));
  };
  sign(yA + 10, 'ลายมือชื่อผู้เข้าสอบ');
  sign(yV + 5, null);
  sign(yV + 10.4, 'ลายมือชื่อกรรมการคุมสอบ');
  P.push(text((xSign + xName) / 2, yV + 18.4, '(ใช้ปากกาเท่านั้น)', 2.5, { anchor: 'middle' }));

  // ข้อมูลผู้เข้าสอบ
  P.push(rect(xName, top, xSub - xName, 5, { fill: FILL }), text((xName + xSub) / 2, top + 3.7, 'ประถมศึกษาปีที่ 6', 3.6, { anchor: 'middle', bold: true }));
  const field = (y: number, label: string, w: number) => P.push(text(xName + 1.6, y, label, 3.1, { bold: true }), dots(xName + 1.6 + w, y + 0.2, xSub - xName - 3.2 - w));
  field(24, 'ชื่อ-สกุล', 11.5);
  P.push(text(xName + 1.6, 31.2, 'เลขประจำตัวประชาชน 13 หลัก', 3.1, { bold: true }));
  const cw = (xSub - xName - 3.2) / 13;
  P.push(rect(xName + 1.6, 33, cw * 13, 6.6));
  for (let i = 1; i < 13; i++) P.push(vline(xName + 1.6 + i * cw, 33, 39.6, 0.22, INK));
  field(48, 'สถานที่สอบ', 15.5);
  field(56.2, 'ห้องสอบ', 12);
  field(64.4, 'วันที่สอบ', 12.5);

  // รหัสวิชา (พิมพ์ระบายไว้แล้ว) + เลขที่นั่งสอบ
  const g = digitGeom(t, 'seat');
  const column = (x: number, w: number, dx: number[], title: string, code: string | null) => {
    P.push(rect(x, top, w, g.h), rect(x, top, w, g.header_h, { fill: FILL }));
    P.push(text(x + w / 2, top + 3.7, title, 3.4, { anchor: 'middle', bold: true }));
    P.push(hline(x, top + g.write_y + g.write_h, w, 0.3, INK));
    dx.forEach((d, i) => {
      if (i) P.push(vline(x + (dx[i - 1] + d) / 2, top + g.header_h, bottom, 0.2));
      if (code) P.push(text(x + d, top + g.write_y + 3.8, code[i], 3.6, { anchor: 'middle', bold: true }));
      for (let n = 0; n <= 9; n++) {
        const y = code ? t.seat.y + g.first_bubble_dy + n * g.pitch_y : on1DigitCenter(t, 'seat', i, n).y;
        P.push(bubble(x + d, y, g.radius, String(n), code?.[i] === String(n)));
      }
    });
  };
  column(xSub, t.subject!.w, t.subject!.col_dx, t.subject!.title, t.subject!.code);
  column(xSeat, t.seat.w, t.seat.col_dx, t.seat.title, null);
  return P.join('');
}

function instructions(): string {
  const P: string[] = [];
  const x = 20, y = 77.6, w = 170, h = 27;
  P.push(text(x + 1, 73, 'กระดาษคำตอบแผ่นนี้มี 1 หน้า เป็นกระดาษคำตอบวิชาคณิตศาสตร์', 3.1, { bold: true }));
  P.push(vline(130, 69.6, 74.8, 0.3, INK), text(133, 73, 'ห้ามขีดเขียนบน QR และมุมดำทั้ง 4 มุม', 3.1));
  P.push(`<rect x="${x}" y="75.4" width="${w}" height="0.9" fill="${INK}"/>`);
  P.push(rect(x, y, w, h));
  P.push(text(68, y + 5, 'คำแนะนำ', 4.2, { anchor: 'middle', bold: true, under: true }));
  ['ผู้เข้าสอบและกรรมการคุมสอบ ลงลายมือชื่อด้วยปากกา',
    'ใช้ดินสอดำ 2B เท่านั้น ระบายวงกลมทุกวงที่ต้องการให้ดำเต็มวง',
    'ถ้าต้องการแก้ไข ให้ใช้ยางลบลบให้สะอาดก่อน จึงระบายวงใหม่',
    'ห้ามขีดเขียนสิ่งอื่นใดนอกเหนือจากที่ระบุไว้',
    'แบบทดสอบนี้มี 6 ชุด ให้ใช้ดินสอดำ 2B ระบายวงกลมหน้าตัวเลขที่เป็นรหัสชุดข้อสอบตามคำสั่งด้านล่าง',
  ].forEach((s, i) => P.push(`<circle cx="${x + 4}" cy="${r2(y + 8.6 + i * 4)}" r="0.55" fill="${INK}"/>`, text(x + 6.2, y + 9.6 + i * 4, s, 3.1)));
  P.push(text(171, y + 5, 'ตัวอย่าง', 4.2, { anchor: 'middle', bold: true, under: true }));
  const r = 1.6;
  ['ถูกวิธี', 'ผิดวิธี', 'ผิดวิธี', 'ผิดวิธี'].forEach((label, i) => {
    const cy = y + 9 + i * 4.3, bx = (k: number) => 157 + k * 3.9;
    const st = `stroke="${INK}" stroke-width="0.45" stroke-linecap="round" fill="none"`;
    for (let k = 0; k < 4; k++) {
      const c = bx(k);
      const full = (i === 0 && k === 3) || (i === 2 && k === 3);
      P.push(bubble(c, cy, r, String(k + 1), full));
      if (i === 1 && k === 3) P.push(`<path d="M${c} ${r2(cy - r)}A${r} ${r} 0 0 1 ${c} ${r2(cy + r)}z" fill="${INK}"/>`);
      if (i === 2 && k === 1) P.push(`<path d="M${r2(c - 1.2)} ${r2(cy - 1.2)}L${r2(c + 1.2)} ${r2(cy + 1.2)}M${r2(c - 1.2)} ${r2(cy + 1.2)}L${r2(c + 1.2)} ${r2(cy - 1.2)}" ${st}/>`);
      if (i === 3 && k === 3) P.push(`<path d="M${r2(c - 1.1)} ${r2(cy)}L${r2(c - 0.2)} ${r2(cy + 1)}L${r2(c + 1.4)} ${r2(cy - 1.2)}" ${st}/>`);
    }
    P.push(hline(172.6, cy, 5.4, 0.3, INK), `<path d="M172 ${r2(cy)}l1.6 -0.8v1.6z" fill="${INK}"/>`, text(179.6, cy + 1.1, label, 3.1));
  });
  return P.join('');
}

function numericBlock(t: OnetTemplate, id: number): string {
  const b = on1DigitBlock(t, id), g = digitGeom(t, id);
  const P: string[] = [rect(b.x, b.y, b.w, g.h), rect(b.x, b.y, b.w, g.header_h, { fill: FILL })];
  P.push(text(b.x + b.w / 2, b.y + 3.6, b.title, 3.6, { anchor: 'middle', bold: true }));
  P.push(hline(b.x, b.y + g.write_y - 0.3, b.w, 0.25, INK), hline(b.x, b.y + g.write_y + g.write_h, b.w, 0.25, INK));
  b.colDx.forEach((dx, col) => {
    if (col) P.push(vline(b.x + (b.colDx[col - 1] + dx) / 2, b.y + g.header_h, b.y + g.h, 0.25, INK));
    P.push(text(b.x + dx, b.y + g.label_y1, b.labels[col][0], 2.7, { anchor: 'middle' }), text(b.x + dx, b.y + g.label_y2, b.labels[col][1], 2.7, { anchor: 'middle' }));
    for (let d = 0; d <= 9; d++) { const p = on1DigitCenter(t, id, col, d); P.push(bubble(p.x, p.y, g.radius, String(d))); }
  });
  return P.join('');
}

/** ตัวอย่างระบาย 52 → 052 (ภาพประกอบ ระบบไม่อ่าน) */
function numericExample(t: OnetTemplate): string {
  const x = 172, y = 205, w = 18, cx = [175, 181, 187], ans = [0, 5, 2], r = 1.25;
  const P: string[] = [rect(x, y, w, 49), rect(x, y, w, 5, { fill: FILL }), text(x + w / 2, y + 3.7, 'ตัวอย่าง', 3.4, { anchor: 'middle', bold: true })];
  P.push(hline(x, y + 11, w, 0.25, INK), hline(x, y + 15.4, w, 0.25, INK), vline(178, y + 5, y + 49, 0.25, INK), vline(184, y + 5, y + 49, 0.25, INK));
  cx.forEach((c, i) => {
    P.push(text(c, y + 7.6, t.numeric.labels[i][0], 2.2, { anchor: 'middle' }), text(c, y + 10.1, t.numeric.labels[i][1], 2.2, { anchor: 'middle' }));
    P.push(text(c, y + 14.4, String(ans[i]), 3.6, { anchor: 'middle', bold: true }));
    for (let d = 0; d <= 9; d++) P.push(bubble(c, y + 17.6 + d * 3.2, r, String(d), d === ans[i]));
  });
  return P.join('');
}

export function onet2SheetSvg(t: OnetTemplate, s: OnetSheetInfo): string {
  if (!t.proctor || !t.subject) throw new Error('แบบกระดาษนี้ไม่ใช่รุ่น ON2');
  const W = t.paper.width, H = t.paper.height;
  const P: string[] = [`<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`];
  const k = t.corner_marks.size;
  t.corner_marks.top_left.forEach(([x, y]) => P.push(`<rect x="${x}" y="${y}" width="${k}" height="${k}" fill="#000"/>`));
  // แถบดำข้างซ้ายแบบกระดาษจริง (ภาพประกอบ ตัวอ่านของเราใช้มุมดำกับ QR)
  for (let y = 25; y <= 272; y += 5) P.push(`<rect x="11.4" y="${y}" width="4.2" height="1.6" fill="#000"/>`);

  P.push(header(t, s), instructions());

  // แถบวิชา + คำสั่ง + รหัสชุด
  P.push(rect(20, 106.2, 170, 6.6, { fill: FILL }), text(105, 111, '** กระดาษคำตอบ รหัสวิชา 64 คณิตศาสตร์ **', 4.6, { anchor: 'middle', bold: true }));
  P.push(text(20, 117.4, 'คำสั่ง :', 3.1, { bold: true, under: true }));
  P.push(text(29.5, 117.4, 'ให้นักเรียนระบายรหัสชุดข้อสอบที่ปรากฏบนหน้าปกแบบทดสอบวิชาคณิตศาสตร์ ลงบนกระดาษคำตอบนี้ให้ถูกต้อง จึงจะได้คะแนน', 2.95));
  const sc = t.set_code, cw = setCodeCellW(t);
  P.push(rect(sc.x, sc.y, sc.w, sc.h), rect(sc.x, sc.y, sc.w, sc.header_h, { fill: FILL }));
  P.push(text(sc.x + sc.w / 2, sc.y + 3.7, 'รหัสชุดข้อสอบวิชาคณิตศาสตร์', 3.4, { anchor: 'middle', bold: true }));
  sc.codes.forEach((code, i) => {
    if (i) P.push(vline(sc.x + i * cw, sc.y + sc.header_h, sc.y + sc.h, 0.25, INK));
    const p = on1SetCodeCenter(t, i);
    P.push(`<circle cx="${r2(p.x)}" cy="${p.y}" r="${sc.radius}" fill="none" stroke="${INK}" stroke-width="0.26"/>`, text(p.x + sc.radius + 1.4, p.y + 1.35, String(code), 3.8, { bold: true }));
  });

  // QR
  const q = t.qr;
  P.push(text(q.x + q.size / 2, q.y - 1.2, 'ห้ามขีดเขียนบน QR', 3.1, { anchor: 'middle', bold: true }));
  P.push(qrPath(onetQrPayload({ setCode: s.setCode, template: t.version }), q.x, q.y, q.size, q.ecc));
  P.push(text(q.x + q.size / 2, q.y + q.size + 2.4, `ON${t.version} · ${s.setCode}`, 2.8, { anchor: 'middle', fill: '#888' }));

  // ตอนที่ 1
  const m = t.mcq, mb = m.box;
  P.push(text(20, 137.2, 'ตอนที่ 1 :', 3.5, { bold: true, under: true }), text(35, 137.2, `แบบปรนัย 4 ตัวเลือก จำนวน ${m.last_item - m.first_item + 1} ข้อ`, 3.5, { bold: true }));
  P.push(text(24, 142, 'วิธีการตอบ', 3.1, { bold: true, under: true }), text(40, 142, 'ระบาย 1 คำตอบที่เป็นคำตอบที่ถูกที่สุดในแต่ละข้อ', 3.1));
  P.push(rect(mb.x, mb.y, mb.w, mb.h), hline(mb.x, mb.y + mb.header_h, mb.w, 0.3, INK), text(mb.x + 4, mb.y + 3.7, `ข้อ ${m.first_item} – ${m.last_item}`, 3.4, { bold: true }));
  for (let n = m.first_item; n <= m.last_item; n++) {
    const np = on1McqNumberPos(t, n);
    P.push(text(np.x, np.y + 1.35, String(n), 3.8, { anchor: 'end', bold: true }));
    for (let c = 1; c <= m.choices; c++) { const p = on1McqCenter(t, n, c); P.push(bubble(p.x, p.y, m.radius, String(c))); }
  }

  // ตอนที่ 2
  const nm = t.numeric, nb = nm.box;
  P.push(text(20, 181.4, 'ตอนที่ 2 :', 3.5, { bold: true, under: true }), text(35, 181.4, `แบบระบายตัวเลขที่เป็นคำตอบ จำนวน ${nm.items.length} ข้อ`, 3.5, { bold: true }));
  P.push(text(24, 186.2, 'วิธีการตอบ', 3.1, { bold: true, under: true }));
  const li = (y: number, s1: string, dot = true) => P.push(dot ? `<circle cx="26" cy="${r2(y - 1)}" r="0.55" fill="${INK}"/>` : '', text(28.2, y, s1, 3.1));
  li(190.4, 'ให้ใช้ปากกาหรือดินสอเขียนตัวเลขที่เป็นคำตอบลงในช่องว่าง ให้ตรงกับหลักเลข ให้ครบทั้งสามหลัก');
  li(194.5, 'ใช้ดินสอดำ 2B ระบายในวงกลมให้ตรงกับหลักเลขครบทุกหลัก เช่น คำตอบคือ 52 ต้องระบาย 052');
  li(198.5, 'คือระบายเลข 0 ที่หลักร้อย เลข 5 ที่หลักสิบ เลข 2 ที่หลักหน่วย', false);
  li(202.6, 'ต้องระบายคำตอบให้ถูกต้องจึงจะได้คะแนน');
  P.push(rect(nb.x, nb.y, nb.w, nb.h), hline(nb.x, nb.y + nb.header_h, nb.w, 0.3, INK), text(nb.x + 4, nb.y + 3.7, `ข้อ ${nm.items[0]} – ${nm.items[nm.items.length - 1]}`, 3.4, { bold: true }));
  nm.items.forEach((n) => P.push(numericBlock(t, n)));
  P.push(numericExample(t));

  // ท้ายกระดาษ
  P.push(rect(26, 281, 56, 5.6, { fill: '#555', stroke: '#555' }), text(54, 285, 'เครื่องจะตรวจข้อมูลตามที่ท่านระบาย', 3.1, { anchor: 'middle', bold: true, fill: '#fff' }));
  P.push(text(105, t.credit.y, 'กระดาษคำตอบ หน้าเดียว', 3.1, { anchor: 'middle', bold: true }));
  P.push(text(184, t.credit.y, 'Created by Teacher Worawut Laowang', 2.6, { anchor: 'end', fill: '#b4b4b4' }));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" `
    + `font-family="${SHEET_FONT.replace(/"/g, '')}" fill="${INK}" data-template="ON${t.version}" data-set="${s.setCode}">${P.join('')}</svg>`;
}
