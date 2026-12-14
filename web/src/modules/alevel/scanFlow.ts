// ขั้นตอนสแกนห้อง A-Level (ไม่มี UI — ทดสอบหน่วยได้)
//   ผลอ่าน AL1 → ชุดจาก QR → ตีความ (interpretAlevel) → หาผู้เรียนจากเลขที่ → "ส่งได้เลย" หรือ "ต้องถามครู"
import { FAIL_TH, type AlevelReadResult } from '../scan/omr';
import { interpretAlevel, type AlevelInterpretation, type AlevelRemark } from '../scan/alevelGrade';
import { DEFAULT_SCAN, type ScanConfig } from '../scan/grade';
import { getAlevelTemplate } from '../print/alevelTemplate';
import type { AlevelLearner, AlevelSetSummary, AlevelSubmitInput } from './types';

export type AlevelRead =
  | { kind: 'fail'; message: string }
  | { kind: 'read'; setCode: string; setNo: number; interp: AlevelInterpretation };
export type AlevelOkRead = Extract<AlevelRead, { kind: 'read' }>;

export function processAlevelRead(r: AlevelReadResult | null, sets: AlevelSetSummary[], cfg: ScanConfig = DEFAULT_SCAN): AlevelRead {
  if (!r) return { kind: 'fail', message: FAIL_TH.no_qr };
  if (!r.ok) return { kind: 'fail', message: r.message };
  const set = sets.find((s) => s.code === r.qr.setCode);
  if (!set) return { kind: 'fail', message: `ไม่รู้จักชุด ${r.qr.setCode} ในห้อง A-Level` };
  const interp = interpretAlevel(getAlevelTemplate(r.qr.template), r.darkness, set.code, cfg);
  return { kind: 'read', setCode: set.code, setNo: set.setNo, interp };
}

/** ผู้เรียนที่ตรงกับเลขที่ที่ระบาย (อ่านชัดเท่านั้น) — ไม่พบ/ไม่ชัด = ถามครู */
export function learnerForRead(r: AlevelOkRead, learners: AlevelLearner[]): AlevelLearner | null {
  if (r.interp.seat.status !== 'ok' || r.interp.seat.value == null) return null;
  return learners.find((l) => l.seatNo === r.interp.seat.value) ?? null;
}

export function alevelReadKey(r: AlevelOkRead): string {
  const s = r.interp.seat;
  return `${r.setCode}|${s.status}|${s.value ?? s.suggested ?? '-'}|${r.interp.answers.map((a) => a ?? '_').join(',')}`;
}

/** remark เรื่องเลขที่ — ครูเลือกผู้เรียนเองแล้วถือว่าแก้แล้ว */
const SEAT_CODES = new Set(['seat_unreadable', 'seat_confirm', 'seat_zero']);

export function alevelSubmitInput(learnerId: string, r: AlevelOkRead, replace = false): AlevelSubmitInput {
  const remarks: AlevelRemark[] = r.interp.remarks.filter((m) => !SEAT_CODES.has(m.code));
  return { learnerId, setCode: r.setCode, answers: r.interp.answers, bubbledSet: r.interp.bubbledSet,
    seatRead: r.interp.seat.value, remarks, replace };
}

/** กล้อง: รับผลเมื่อได้ค่าเดียวกัน need เฟรมติดกัน · แผ่นที่รับแล้วไม่รับซ้ำจนกว่าจะหายจากกล้องเกิน forgetMs */
export class AlevelStabilizer {
  private cand: { key: string; count: number } | null = null;
  private accepted: { key: string; lastSeen: number } | null = null;
  constructor(private need = 2, private forgetMs = 1500) {}

  push(r: AlevelOkRead | null, now: number): AlevelOkRead | null {
    if (this.accepted && now - this.accepted.lastSeen > this.forgetMs) this.accepted = null;
    if (!r) { this.cand = null; return null; }
    const k = alevelReadKey(r);
    if (this.accepted && this.accepted.key === k) { this.accepted.lastSeen = now; this.cand = null; return null; }
    this.cand = this.cand?.key === k ? { key: k, count: this.cand.count + 1 } : { key: k, count: 1 };
    if (this.cand.count < this.need) return null;
    this.cand = null;
    this.accepted = { key: k, lastSeen: now };
    return r;
  }
  reset() { this.cand = null; this.accepted = null; }
}

export function scoreText(score: number) { return `${Math.round(score * 100) / 100}`; }
