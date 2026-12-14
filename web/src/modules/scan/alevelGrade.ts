// ตีความรอยฝนกระดาษคำตอบ A-Level (AL1) — กฎเดียวกับ ON1 (onetGrade.ts)
//   ปรนัย 25 ข้อ × 5 ตัวเลือก: ฝนหลายช่อง/ไม่ฝน = ไม่มีคำตอบ · จาง/ลบไม่สะอาด = ใช้ช่องเข้มสุด + remark
//   ตอนที่ 2 (ข้อ 26–30) ระบาย 6 หลัก (จำนวนเต็ม 4 + ทศนิยม 2) ทุกคอลัมน์ต้องฝน 1 วง · ไม่ครบ/ฝนเกิน = ไม่มีคำตอบ + remark
//   เลขที่ 2 หลัก: อ่านไม่ได้/ฝนเกิน/จาง → ครูต้องพิมพ์หรือยืนยัน · 00 ไม่ใช่เลขที่
//   ข้อที่ 0 ระบายชุด 1–6: ระบบเชื่อ QR · ระบายไม่ตรง/ไม่ระบาย → เตือนอย่างเดียว
// คำตอบส่งให้ RPC alevel_submit เป็นข้อความ: "1"–"5" (ปรนัย) · "46.1" (ค่าตัวเลข) · null = ไม่มีคำตอบ — ตรวจคะแนนบนเซิร์ฟเวอร์
import { DEFAULT_SCAN, type ItemCall, type ScanConfig } from './grade';
import { on1DigitBlock, type DigitBlockId } from '../print/onetTemplate';
import { alAsOnet, alevelNumericValue, type AlevelTemplate } from '../print/alevelTemplate';
import type { OnetRemark, SeatStatus } from './onetGrade';

export type AlevelRemark = OnetRemark;

export interface AlevelItemReading {
  item: number;
  kind: 'mcq5' | 'numeric';
  answer: string | null;
  /** ตัวเลขรายหลักที่อ่านได้ (ตอนที่ 2) */
  digits?: Array<number | null>;
  calls: ItemCall[];
  ambiguous: boolean;
}

export interface AlevelInterpretation {
  seat: { value: number | null; status: SeatStatus; suggested: number | null; digits: Array<number | null>; calls: ItemCall[] };
  items: AlevelItemReading[];
  /** คำตอบ 30 ข้อเรียงตามข้อ สำหรับ alevel_submit */
  answers: Array<string | null>;
  ambiguous: number[];
  /** เลขชุดที่เด็กระบาย ("1"…"6") · null = ไม่ระบาย/ระบายหลายช่อง */
  bubbledSet: string | null;
  setMismatch: boolean;
  remarks: AlevelRemark[];
  calibration: { baseline: number; markLevel: number; threshold: number };
}

interface Row { values: number[]; labels: number[] }
interface RowCall { call: ItemCall; value: number | null }

function callRow(adj: number[], labels: number[], T: number, cfg: ScanConfig): RowCall {
  const order = adj.map((v, i) => ({ v, label: labels[i] })).sort((a, b) => b.v - a.v);
  const top = order[0], second = order[1];
  if (top.v < T) return { call: 'blank', value: null };
  if (second.v >= T && second.v >= cfg.multiRatio * top.v) return { call: 'multi', value: null };
  if (second.v >= T && second.v >= cfg.residueRatio * top.v) return { call: 'residue', value: top.label };
  if (top.v < cfg.faintBand * T) return { call: 'faint', value: top.label };
  return { call: 'clean', value: top.label };
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const NUM_COL_TH = ['หลักพัน', 'หลักร้อย', 'หลักสิบ', 'หลักหน่วย', 'ทศนิยมตำแหน่งที่ 1', 'ทศนิยมตำแหน่งที่ 2'];
const SEAT_COL_TH = ['หลักสิบ', 'หลักหน่วย'];

/** เลขชุด S01 → "1" */
export const alevelSetBubble = (setCode: string) => String(Number(setCode.slice(1)));

export function interpretAlevel(tpl: AlevelTemplate, darkness: Record<string, number>, setCode: string, cfg: ScanConfig = DEFAULT_SCAN): AlevelInterpretation {
  const t = alAsOnet(tpl);
  const digitRows = (id: DigitBlockId): Row[] => {
    const prefix = id === 'seat' ? 'seat' : `q${id}`;
    const cols = on1DigitBlock(t, id).colDx.length;
    return Array.from({ length: cols }, (_, col) => ({ values: DIGITS.map((n) => darkness[`${prefix}:c${col}:${n}`] ?? 0), labels: DIGITS }));
  };
  const labels = Array.from({ length: t.mcq.choices }, (_, i) => i + 1);
  const mcqRows: Row[] = [];
  for (let n = t.mcq.first_item; n <= t.mcq.last_item; n++)
    mcqRows.push({ values: labels.map((c) => darkness[`q${n}:${c}`] ?? 0), labels });
  const seatRows = digitRows('seat');
  const numRows = t.numeric.items.map((n) => digitRows(n));
  const setRow: Row = { values: t.set_code.codes.map((c) => darkness[`set:${c}`] ?? 0), labels: t.set_code.codes };

  const all: Row[] = [...mcqRows, ...seatRows, ...numRows.flat(), setRow];
  const vals = all.flatMap((r) => r.values).sort((a, b) => a - b);
  const baseline = vals.length ? Math.min(0.25, vals[Math.floor(vals.length * 0.35)]) : 0;
  const maxima = all.map((r) => Math.max(...r.values) - baseline).filter((m) => m >= 2 * cfg.markFloor).sort((a, b) => a - b);
  const markLevel = maxima.length ? maxima[Math.floor((maxima.length - 1) / 2)] : 0.3;
  const T = Math.max(cfg.markFloor, cfg.markRatio * markLevel);
  const call = (r: Row) => callRow(r.values.map((v) => v - baseline), r.labels, T, cfg);

  const remarks: AlevelRemark[] = [];
  const items: AlevelItemReading[] = [];

  mcqRows.forEach((r, i) => {
    const item = t.mcq.first_item + i;
    const c = call(r);
    const ambiguous = c.call === 'faint' || c.call === 'residue';
    if (c.call === 'multi') remarks.push({ code: 'multi', item, message: `ข้อ ${item}: ฝนหลายช่อง (ไม่ได้คะแนน)` });
    if (c.call === 'faint') remarks.push({ code: 'faint', item, message: `ข้อ ${item}: รอยฝนจาง อ่านได้ ${c.value} — ครูควรตรวจ` });
    if (c.call === 'residue') remarks.push({ code: 'residue', item, message: `ข้อ ${item}: ลบไม่สะอาด อ่านได้ ${c.value} — ครูควรตรวจ` });
    items.push({ item, kind: 'mcq5', answer: c.value === null ? null : String(c.value), calls: [c.call], ambiguous });
  });

  const decimals = (tpl.numeric as { decimals?: number }).decimals ?? 2;
  numRows.forEach((rows, k) => {
    const item = t.numeric.items[k];
    const cs = rows.map(call);
    const allBlank = cs.every((c) => c.call === 'blank');
    let ambiguous = false;
    if (!allBlank) cs.forEach((c, col) => {
      if (c.call === 'blank') remarks.push({ code: 'digit_blank', item, col, message: `ข้อ ${item}: ${NUM_COL_TH[col]}ไม่ได้ระบาย (ไม่ได้คะแนน — ต้องระบายครบ 6 ช่อง ช่องที่ไม่มีค่าให้ระบาย 0)` });
      if (c.call === 'multi') remarks.push({ code: 'digit_multi', item, col, message: `ข้อ ${item}: ${NUM_COL_TH[col]}ระบายเกิน 1 วง (ไม่ได้คะแนน)` });
      if (c.call === 'faint' || c.call === 'residue') {
        ambiguous = true;
        remarks.push({ code: 'digit_faint', item, col, message: `ข้อ ${item}: ${NUM_COL_TH[col]}${c.call === 'faint' ? 'รอยฝนจาง' : 'ลบไม่สะอาด'} อ่านได้ ${c.value} — ครูควรตรวจ` });
      }
    });
    const digits = cs.map((c) => c.value);
    const complete = digits.every((d) => d !== null);
    items.push({ item, kind: 'numeric', answer: complete ? alevelNumericValue(digits as number[], decimals) : null, digits, calls: cs.map((c) => c.call), ambiguous });
  });

  const seatCalls = seatRows.map(call);
  const digits = seatCalls.map((c) => c.value);
  const seatAmb = seatCalls.some((c) => c.call === 'faint' || c.call === 'residue');
  const seatComplete = digits.every((d) => d !== null);
  const seatNum = seatComplete ? digits[0]! * 10 + digits[1]! : null;
  let seatStatus: SeatStatus;
  let suggested: number | null = null;
  if (!seatComplete) {
    seatStatus = 'missing';
    if (seatCalls[0].call === 'blank' && digits[1] !== null && digits[1] !== 0) suggested = digits[1];
    const why = seatCalls.map((c, i) => c.call === 'blank' ? `${SEAT_COL_TH[i]}ไม่ได้ระบาย` : c.call === 'multi' ? `${SEAT_COL_TH[i]}ระบายเกิน 1 วง` : '').filter(Boolean).join(', ');
    remarks.push({ code: 'seat_unreadable', message: `อ่านเลขที่ไม่ได้ (${why}) — ครูต้องพิมพ์เลขที่` });
  } else if (seatNum === 0) {
    seatStatus = 'missing';
    remarks.push({ code: 'seat_zero', message: 'ระบายเลขที่ 00 — ครูต้องพิมพ์เลขที่' });
  } else if (seatAmb) {
    seatStatus = 'confirm';
    suggested = seatNum;
    remarks.push({ code: 'seat_confirm', message: `เลขที่ระบายไม่ชัด อ่านได้ ${seatNum} — ครูต้องยืนยัน` });
  } else seatStatus = 'ok';

  const sc = call(setRow);
  const expected = alevelSetBubble(setCode);
  const bubbledSet = sc.call === 'multi' || sc.value === null ? null : String(sc.value);
  if (sc.call === 'blank') remarks.push({ code: 'set_not_bubbled', message: `ไม่ได้ระบายข้อที่ 0 ชุดข้อสอบ (ชุดนี้คือชุดที่ ${expected})` });
  else if (sc.call === 'multi') remarks.push({ code: 'set_multi', message: `ระบายข้อที่ 0 ชุดข้อสอบเกิน 1 ช่อง (ชุดนี้คือชุดที่ ${expected})` });
  else if (bubbledSet !== expected) remarks.push({ code: 'set_mismatch', message: `ระบายชุดข้อสอบผิด: ระบายชุดที่ ${bubbledSet} แต่กระดาษนี้คือชุดที่ ${expected}` });

  items.sort((a, b) => a.item - b.item);
  return {
    seat: { value: seatStatus === 'ok' ? seatNum : null, status: seatStatus, suggested, digits, calls: seatCalls.map((c) => c.call) },
    items,
    answers: items.map((i) => i.answer),
    ambiguous: items.filter((i) => i.ambiguous).map((i) => i.item),
    bubbledSet,
    setMismatch: bubbledSet !== expected,
    remarks,
    calibration: { baseline, markLevel, threshold: T },
  };
}
