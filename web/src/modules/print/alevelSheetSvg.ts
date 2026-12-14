// วาดกระดาษคำตอบ A-Level คณิตศาสตร์ประยุกต์ 1 แบบ AL1 (A4 แนวตั้ง 1 แผ่นต่อคน) เป็น SVG หน่วย มม.
// ตามรูปแบบกระดาษคำตอบ A-Level: ข้อที่ 0 ระบายชุดข้อสอบ · ตอนที่ 1 ปรนัย ①–⑤ 25 ข้อ
// · ตอนที่ 2 ระบายตัวเลข 4 หลัก + ทศนิยม 2 ตำแหน่ง (ข้อ 26–30) · ของเราเพิ่ม: มุมดำ 4 มุม, QR AL1:S0x:รุ่น, เลขที่ 2 หลัก
// รวมเป็นแผ่นเดียว (ของจริง 2 หน้า) เพื่อสแกนครั้งเดียวต่อคน · พิมพ์ขาวดำ ถ่ายเอกสารได้ · ไม่มีชื่อนักเรียนในข้อมูล
import { qrPath, SHEET_FONT } from './answerSheetSvg';
import { on1DigitBlock, on1DigitCenter, on1McqCenter, on1McqNumberPos, on1SetCodeCenter, setCodeCellW, type DigitBlockId } from './onetTemplate';
import { alAsOnet, alevelQrPayload, type AlevelTemplate } from './alevelTemplate';

export interface AlevelSheetInfo {
  /** รหัสชุด S01–S06 */
  setCode: string;
  /** บรรทัดรองบนหัวกระดาษ เช่น "คณิตครูวรวุฒิ · ข้อสอบคู่ขนาน ชุดที่ 1" */
  subtitle: string;
}

const r2 = (n: number) => Math.round(n * 1000) / 1000;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const INK = '#1a1a1a';
const SOFT = '#555';
const FILL = '#ececec';

function text(x: number, y: number, s: string, size: number, o: { anchor?: string; bold?: boolean; fill?: string; role?: string } = {}) {
  return `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}`
    + `${o.bold ? ' font-weight="700"' : ''}${o.fill ? ` fill="${o.fill}"` : ''}${o.role ? ` data-role="${o.role}"` : ''}>${esc(s)}</text>`;
}

function bubble(x: number, y: number, r: number, label: string) {
  return `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r}" fill="none" stroke="${INK}" stroke-width="0.28"/>`
    + `<text x="${r2(x)}" y="${r2(y + r * 0.45)}" font-size="${r2(r * 1.25)}" text-anchor="middle" fill="#9a9a9a">${label}</text>`;
}

function headedBox(x: number, y: number, w: number, h: number, headH: number, title: string, titleSize = 3.6) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.6" fill="none" stroke="${INK}" stroke-width="0.35"/>`
    + `<path d="M${x} ${y + headH}h${w}" stroke="${INK}" stroke-width="0.3"/>`
    + `<path d="M${x + 1.6} ${y}h${w - 3.2}a1.6 1.6 0 0 1 1.6 1.6v${headH - 1.6}h${-w}v${-(headH - 1.6)}a1.6 1.6 0 0 1 1.6 -1.6z" fill="${FILL}"/>`
    + text(x + 3, y + headH / 2 + titleSize * 0.36, title, titleSize, { bold: true });
}

function wrongMark(x: number, y: number, r: number, kind: string) {
  const c = `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${INK}" stroke-width="0.28"/>`;
  const s = `stroke="${INK}" stroke-width="0.45" stroke-linecap="round" fill="none"`;
  if (kind === 'slash') return c + `<path d="M${x - r * 0.75} ${y + r * 0.75}L${x + r * 0.75} ${y - r * 0.75}" ${s}/>`;
  if (kind === 'cross') return c + `<path d="M${x - r * 0.7} ${y - r * 0.7}L${x + r * 0.7} ${y + r * 0.7}M${x - r * 0.7} ${y + r * 0.7}L${x + r * 0.7} ${y - r * 0.7}" ${s}/>`;
  if (kind === 'check') return c + `<path d="M${x - r * 0.7} ${y}L${x - r * 0.15} ${y + r * 0.6}L${x + r * 0.8} ${y - r * 0.7}" ${s}/>`;
  return c + `<path d="M${x} ${y - r}A${r} ${r} 0 0 1 ${x} ${y + r}z" fill="${INK}"/>`;
}

/** บล็อกเลขที่ (2 หลัก) — แบบเดียวกับ ON1 */
function seatBlock(t: AlevelTemplate): string {
  const T = alAsOnet(t);
  const b = on1DigitBlock(T, 'seat');
  const db = t.digit_block;
  const P: string[] = [];
  P.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${db.h}" rx="1.2" fill="none" stroke="${INK}" stroke-width="0.35"/>`);
  P.push(`<rect x="${b.x + 0.2}" y="${b.y + 0.2}" width="${b.w - 0.4}" height="${db.header_h - 0.2}" rx="1" fill="${FILL}"/>`);
  P.push(`<path d="M${b.x} ${b.y + db.header_h}h${b.w}" stroke="${INK}" stroke-width="0.3"/>`);
  P.push(text(b.x + b.w / 2, b.y + db.header_h / 2 + 1.4, b.title, 3.9, { anchor: 'middle', bold: true }));
  const xm = b.x + (b.colDx[0] + b.colDx[1]) / 2;
  P.push(`<path d="M${r2(xm)} ${b.y + db.header_h}V${b.y + db.h}" stroke="#888" stroke-width="0.2"/>`);
  P.push(`<path d="M${b.x} ${b.y + db.write_y + db.write_h + 1.5}h${b.w}" stroke="#888" stroke-width="0.2"/>`);
  b.colDx.forEach((dx, col) => {
    const cx = b.x + dx;
    P.push(text(cx, b.y + db.label_y1, b.labels[col][0], 2.5, { anchor: 'middle' }));
    P.push(text(cx, b.y + db.label_y2, b.labels[col][1], 2.5, { anchor: 'middle' }));
    P.push(`<rect x="${r2(cx - 3.5)}" y="${b.y + db.write_y}" width="7" height="${db.write_h}" fill="none" stroke="${SOFT}" stroke-width="0.25"/>`);
    for (let d = 0; d <= 9; d++) {
      const p = on1DigitCenter(T, 'seat', col, d);
      P.push(bubble(p.x, p.y, 2.1, String(d)));
    }
  });
  return P.join('');
}

/** บล็อกตอนที่ 2: 4 หลักจำนวนเต็ม · จุดทศนิยม · 2 หลักทศนิยม */
function numericBlock(t: AlevelTemplate, n: number): string {
  const T = alAsOnet(t);
  const id = n as DigitBlockId;
  const b = on1DigitBlock(T, id);
  const db = t.digit_block, nm = t.numeric;
  const P: string[] = [];
  P.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${db.h}" rx="1.2" fill="none" stroke="${INK}" stroke-width="0.35"/>`);
  P.push(`<rect x="${b.x + 0.2}" y="${b.y + 0.2}" width="${b.w - 0.4}" height="${db.header_h - 0.2}" rx="1" fill="${FILL}"/>`);
  P.push(`<path d="M${b.x} ${b.y + db.header_h}h${b.w}" stroke="${INK}" stroke-width="0.3"/>`);
  P.push(text(b.x + b.w / 2, b.y + db.header_h / 2 + 1.4, b.title, 3.9, { anchor: 'middle', bold: true }));
  // ป้ายกลุ่ม: จำนวนเต็ม | ทศนิยม
  const xInt = b.x + (b.colDx[0] + b.colDx[3]) / 2, xDec = b.x + (b.colDx[4] + b.colDx[5]) / 2;
  P.push(text(xInt, b.y + db.label_y1, 'จำนวนเต็ม', 2.4, { anchor: 'middle' }));
  P.push(text(xDec, b.y + db.label_y1, 'ทศนิยม', 2.4, { anchor: 'middle' }));
  // เส้นแบ่งคอลัมน์ · เส้นจุดทศนิยมเข้มกว่า
  const px = b.x + nm.point_dx;
  for (let c = 1; c < b.colDx.length; c++) {
    if (c === 4) continue;
    const xm = b.x + (b.colDx[c - 1] + b.colDx[c]) / 2;
    P.push(`<path d="M${r2(xm)} ${b.y + db.write_y + db.write_h + 1.5}V${b.y + db.h}" stroke="#bbb" stroke-width="0.15"/>`);
  }
  P.push(`<path d="M${r2(px)} ${b.y + db.header_h}V${b.y + db.h}" stroke="${INK}" stroke-width="0.3" stroke-dasharray="1 0.7"/>`);
  P.push(`<path d="M${b.x} ${b.y + db.write_y + db.write_h + 1.5}h${b.w}" stroke="#888" stroke-width="0.2"/>`);
  // จุดทศนิยมพิมพ์ไว้ในแถวช่องเขียน
  P.push(`<circle cx="${r2(px)}" cy="${r2(b.y + db.write_y + db.write_h - 0.8)}" r="0.75" fill="${INK}"/>`);
  b.colDx.forEach((dx, col) => {
    const cx = b.x + dx;
    P.push(text(cx, b.y + db.label_y2, b.labels[col][1], 1.85, { anchor: 'middle' }));
    P.push(`<rect x="${r2(cx - db.write_w / 2)}" y="${b.y + db.write_y}" width="${db.write_w}" height="${db.write_h}" fill="none" stroke="${SOFT}" stroke-width="0.25"/>`);
    for (let d = 0; d <= 9; d++) {
      const p = on1DigitCenter(T, id, col, d);
      P.push(bubble(p.x, p.y, db.radius, String(d)));
    }
  });
  return P.join('');
}

export function alevelSheetSvg(t: AlevelTemplate, s: AlevelSheetInfo): string {
  const T = alAsOnet(t);
  const W = t.paper.width, H = t.paper.height;
  const P: string[] = [];
  P.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`);
  const k = t.corner_marks.size;
  t.corner_marks.top_left.forEach(([x, y]) => P.push(`<rect x="${x}" y="${y}" width="${k}" height="${k}" fill="#000"/>`));
  const q = t.qr;
  P.push(qrPath(alevelQrPayload({ setCode: s.setCode, template: t.version }), q.x, q.y, q.size, q.ecc));
  P.push(text(q.x + q.size / 2, q.y + q.size + 2.6, `AL${t.version} · ${s.setCode}`, 2.6, { anchor: 'middle', fill: '#888' }));

  // หัวกระดาษ
  const cx = t.header.center_x, hx = t.header.x;
  P.push(text(cx, 19, '** กระดาษคำตอบ A-Level **', 6.2, { anchor: 'middle', bold: true, role: 'title' }));
  P.push(text(cx, 25.5, 'รหัสวิชา 61 คณิตศาสตร์ประยุกต์ 1', 4.6, { anchor: 'middle', bold: true }));
  P.push(text(cx, 31.5, s.subtitle, 4.0, { anchor: 'middle', role: 'subtitle' }));
  P.push(text(hx, 39, 'คำชี้แจง : ระบายชุดข้อสอบที่ได้รับในข้อที่ 0 และระบายเลขที่ของตนเองให้ถูกต้อง', 3.5));
  P.push(text(hx, 47.5, 'ชื่อ-สกุล .............................................................. วันที่สอบ ..............', 3.8));

  // ข้อที่ 0 ระบายชุดข้อสอบ
  const sc = t.set_code, cw = setCodeCellW(T);
  P.push(`<rect x="${sc.x}" y="${sc.y}" width="${sc.w}" height="${sc.h}" rx="1.2" fill="none" stroke="${INK}" stroke-width="0.35"/>`);
  P.push(`<rect x="${sc.x + 0.2}" y="${sc.y + 0.2}" width="${sc.w - 0.4}" height="${sc.header_h - 0.2}" rx="1" fill="${FILL}"/>`);
  P.push(`<path d="M${sc.x} ${sc.y + sc.header_h}h${sc.w}" stroke="${INK}" stroke-width="0.3"/>`);
  P.push(text(sc.x + sc.w / 2, sc.y + sc.header_h / 2 + 1.3, 'ข้อที่ 0 : ระบายชุดข้อสอบที่ได้รับ', 3.6, { anchor: 'middle', bold: true }));
  sc.codes.forEach((code, i) => {
    if (i > 0) P.push(`<path d="M${r2(sc.x + i * cw)} ${sc.y + sc.header_h}V${sc.y + sc.h}" stroke="#888" stroke-width="0.2"/>`);
    const p = on1SetCodeCenter(T, i);
    P.push(bubble(p.x, p.y, sc.radius, String(code)));
    P.push(text(p.x + sc.radius + 2, p.y + 1.4, `ชุดที่ ${code}`, 3.8, { bold: true }));
  });

  P.push(seatBlock(t));

  // ตอนที่ 1
  const m = t.mcq, mb = m.box;
  P.push(headedBox(mb.x, mb.y, mb.w, mb.h, mb.header_h, `ตอนที่ 1 : แบบปรนัย 5 ตัวเลือก จำนวน 25 ข้อ (ข้อ ${m.first_item} – ${m.last_item}) ระบาย 1 คำตอบที่ถูกที่สุด`, 3.3));
  for (let c = 1; c < m.columns; c++) {
    const x = m.column_x[c] - 1;
    P.push(`<path d="M${x} ${mb.y + mb.header_h + 1.5}V${mb.y + mb.h - 1.5}" stroke="#bbb" stroke-width="0.2"/>`);
  }
  for (let n = m.first_item; n <= m.last_item; n++) {
    const np = on1McqNumberPos(T, n);
    P.push(text(np.x, np.y + 1.45, String(n), 4, { anchor: 'end', bold: true }));
    for (let c = 1; c <= m.choices; c++) {
      const p = on1McqCenter(T, n, c);
      P.push(bubble(p.x, p.y, m.radius, String(c)));
    }
  }

  // ตัวอย่างการระบาย
  const ex = { x: 20, y: 158, w: 170, h: 20 };
  P.push(`<rect x="${ex.x}" y="${ex.y}" width="${ex.w}" height="${ex.h}" rx="1.2" fill="none" stroke="#888" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>`);
  P.push(text(ex.x + 3, ex.y + 6, 'ตัวอย่างการระบาย   ถูก', 3.5, { bold: true }));
  P.push(`<circle cx="${ex.x + 41}" cy="${ex.y + 4.8}" r="2.3" fill="#111"/>`);
  P.push(text(ex.x + 50, ex.y + 6, 'ผิด', 3.5, { bold: true }));
  ['slash', 'cross', 'check', 'half'].forEach((kd, i) => P.push(wrongMark(ex.x + 60 + i * 7, ex.y + 4.8, 2.3, kd)));
  P.push(text(ex.x + 92, ex.y + 6, 'ใช้ดินสอ 2B ฝนให้เต็มวง', 3.3));
  P.push(text(ex.x + 3, ex.y + 12, 'เลขที่ : เขียนในช่องแล้วระบายให้ตรงกันทั้ง 2 หลัก เช่น เลขที่ 7 → 0 7 · เปลี่ยนคำตอบให้ลบรอยเดิมให้สะอาด', 3.2));
  P.push(text(ex.x + 3, ex.y + 17.2, 'ตอนที่ 2 : ระบายให้ครบ 6 หลักทุกข้อ เช่น 46.1 → 0046.10 · 2187 → 2187.00 · 0.75 → 0000.75', 3.2));

  // ตอนที่ 2
  const nm = t.numeric, nb = nm.box;
  P.push(headedBox(nb.x, nb.y, nb.w, nb.h, nb.header_h, `ตอนที่ 2 : แบบระบายตัวเลขที่เป็นคำตอบ จำนวน 5 ข้อ (ข้อ ${nm.items[0]} – ${nm.items[nm.items.length - 1]}) เขียนคำตอบในช่อง แล้วระบายให้ตรงกัน`, 3.3));
  nm.items.forEach((n) => P.push(numericBlock(t, n)));

  P.push(text(W / 2, t.credit.y, 'Created by Teacher Worawut Laowang', 2.6, { anchor: 'middle', fill: '#c4c4c4' }));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" `
    + `font-family="${SHEET_FONT.replace(/"/g, '')}" fill="${INK}" data-template="AL${t.version}" data-set="${s.setCode}">${P.join('')}</svg>`;
}
