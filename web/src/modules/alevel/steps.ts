// วิเคราะห์รายขั้น (migration 0021): รวมผลที่ครูติ๊กจากรอยทด — ใช้ทั้งหน้าครูและหน้าผู้ปกครอง
//   ใช้คิดผลเฉพาะชุดที่ครูกด "วิเคราะห์ครบแล้ว" · ขั้นที่เว้นไว้ = ยังไม่รู้ ไม่นับว่าทำไม่ได้
import type { StepOutcome } from './cards';
import type { AlevelReportData, StepMark } from './types';

export const MARK_TEXT: Record<Exclude<StepMark, null>, string> = { ok: 'ทำได้', fix: 'ต้องทบทวน', slip: 'คำนวณพลาด' };

export interface StepItem { setNo: number; itemNo: number; correct: boolean; steps: Array<{ label: string; group: string; mark: StepMark }>; ok: number }
export interface StepTotals { sets: number[]; total: number; ok: number; fix: number; slip: number; unknown: number }

export const stepsOfSet = (d: AlevelReportData, setNo: number) =>
  (d.steps ?? []).filter((s) => s.setNo === setNo).sort((a, b) => a.itemNo - b.itemNo);
export const doneSets = (d: AlevelReportData) => (d.marks ?? []).filter((m) => m.doneAt && d.results.some((r) => r.setNo === m.setNo)).map((m) => m.setNo).sort();

/** รายข้อพร้อมผลรายขั้นของชุดที่วิเคราะห์ครบ */
export function stepItems(d: AlevelReportData, sets: number[] = doneSets(d)): StepItem[] {
  const done = new Set(doneSets(d));
  return sets.filter((s) => done.has(s)).flatMap((s) => {
    const marks = d.marks!.find((m) => m.setNo === s)!.marks;
    const correct = d.results.find((r) => r.setNo === s)!.correct;
    return stepsOfSet(d, s).map((it) => {
      const steps = it.steps.map((x, k) => ({ ...x, mark: marks[it.itemNo - 1]?.[k] ?? null }));
      return { setNo: s, itemNo: it.itemNo, correct: !!correct[it.itemNo - 1], steps, ok: steps.filter((x) => x.mark === 'ok').length };
    });
  });
}

export const stepOutcomesOf = (d: AlevelReportData): StepOutcome[] =>
  stepItems(d).flatMap((i) => i.steps.map((s) => ({ setNo: i.setNo, group: s.group, mark: s.mark })));

/** ผลรวมขั้นของรอบ — ต้องวิเคราะห์ครบทุกชุดในรอบ ไม่เช่นนั้น null */
export function stepTotals(d: AlevelReportData, sets: number[]): StepTotals | null {
  const done = new Set(doneSets(d));
  if (!sets.every((s) => done.has(s))) return null;
  const all = stepItems(d, sets).flatMap((i) => i.steps.map((s) => s.mark));
  const n = (m: StepMark) => all.filter((x) => x === m).length;
  return { sets, total: all.length, ok: n('ok'), fix: n('fix'), slip: n('slip'), unknown: n(null) };
}

/** ข้อที่ยังไม่ได้คะแนนแต่เหลืออีกขั้นเดียว — ซ่อมก่อนในรอบสอง */
export const nearlyDone = (items: StepItem[]) => items.filter((i) => !i.correct && i.steps.length > 1 && i.steps.length - i.ok === 1);

/** ขั้นที่ยังไม่ได้ เรียงตามจำนวนข้อที่เจอ — จุดเดียวที่ซ่อมแล้วได้หลายข้อ */
export function commonGaps(items: StepItem[]) {
  const m = new Map<string, { label: string; group: string; items: StepItem[] }>();
  for (const i of items) for (const s of i.steps) if (s.mark === 'fix') {
    const k = `${s.group}|${s.label}`;
    if (!m.has(k)) m.set(k, { label: s.label, group: s.group, items: [] });
    m.get(k)!.items.push(i);
  }
  return [...m.values()].sort((a, b) => b.items.length - a.items.length);
}

export const itemName = (i: { setNo: number; itemNo: number }) => `ชุด ${i.setNo} ข้อ ${i.itemNo}`;
