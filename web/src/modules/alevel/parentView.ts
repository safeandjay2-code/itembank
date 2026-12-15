// เฟส 4 หน้าผู้ปกครอง: จัดผลวิเคราะห์ให้พร้อมแสดง — ใช้ตัวคำนวณเดียวกับหน้าครู (analyze → cards/topics → teacherView)
//   ข้อตกลงกับครูวรวุฒิ: ภาษาทางการ · ระดับ 5 ชื่อจาก CARD_LABEL เท่านั้น · ชื่อทักษะตรงหัวการ์ด · ไม่แสดงชุดที่ 6 เลย
//   ไม่แนะนำการ์ดปูพื้น · ไม่ใส่จำนวนคาบหรือตัวเลขที่ครูไม่ได้กำหนด · ไม่มีเฉลย/ตัวลวง (สาเหตุบอกได้แค่จำนวนครั้งที่เลือกตัวเลือกที่สะท้อนความคลาดเคลื่อน)
import { analyzeLearner, outcomesOf } from './analyze';
import { CARD_LABEL, type CardLevel } from './cards';
import { doneSets, itemName, nearlyDone, stepItems, stepTotals, type StepItem, type StepTotals } from './steps';
import { buildTeacherView, LEVELS, PENDING_TEXT } from './teacherView';

/** ข้อความรอประเมินสำหรับผู้ปกครอง (ไม่ใช้คำภายในว่า "การ์ด") */
const PARENT_PENDING: Record<string, string> = { [PENDING_TEXT.after34]: PENDING_TEXT.after34,
  [PENDING_TEXT.insufficient]: 'ทำครบชุดที่ 1–4 แล้ว แต่ข้อสอบวัดทักษะนี้ยังไม่พอ' };
const pendingOf = (t: string | null) => (t ? PARENT_PENDING[t] ?? t : null);
import type { AlevelReportData } from './types';

export interface ParentCard {
  code: string;
  name: string;
  topic: string;
  weight: number;
  level: CardLevel | null;
  label: string;
  /** ร้อยละที่ทำได้ในรอบล่าสุด (null = ยังไม่มีข้อวัด) */
  pct: number | null;
  gain: number | null;
  rank: number | null;
  /** ข้อที่ตอบผิดในชุดของรอบล่าสุด เช่น "ชุดที่ 1 ข้อ 2, 12 · ชุดที่ 2 ข้อ 11" */
  wrong: string;
  /** ข้อที่ไม่ได้ตอบในชุดของรอบล่าสุด */
  blank: string;
  /** จำนวนครั้งที่เลือกตัวเลือกที่สะท้อนความคลาดเคลื่อนของทักษะนี้ (รอบล่าสุด) */
  distractor: number;
  /** ถูก/ตอบ รายชุดของรอบล่าสุด */
  perSet: Array<{ setNo: number; correct: number; answered: number }>;
  pendingText: string | null;
  /** ผลรายขั้นของทักษะนี้ในรอบล่าสุด (null = รอบนี้ใช้ผลรายข้อ) · seen = ขั้นที่เห็นวิธีคิดแล้ว */
  steps: { ok: number; slip: number; seen: number; fix: Array<{ label: string; at: string }> } | null;
}

/** ผลรายขั้นจากรอยทด — มีเมื่อครูวิเคราะห์ครบทั้งรอบ */
export interface ParentSteps {
  now: StepTotals;
  /** รอบแรก (มีเมื่อรอบล่าสุดคือรอบวัดซ้ำ) */
  first: StepTotals | null;
  sets: Array<{ setNo: number; items: StepItem[] }>;
  near: string[];
}

export interface ParentTopic { topic: string; level: CardLevel | null; label: string; recoverable: number; cards: ParentCard[]; pendingText: string | null }
export interface PlanStep { tone: 'red' | 'yellow' | 'orange' | 'exam'; text: string }
export interface TimelineStep { title: string; sub: string; k: 'done' | 'now' | 'next' }

export interface ParentView {
  name: string;
  /** วันที่ออกรายงาน = วันที่สแกนผลชุดล่าสุด (ISO) */
  issuedAt: string | null;
  /** ยังไม่มีผลชุดที่ 1 และ 2 ครบ */
  waiting: boolean;
  roundB: boolean;
  set5Done: boolean;
  /** "หลังสอบชุดที่ 1–2" */
  stageTitle: string;
  scores: Array<{ setNo: number; score: number; max: number }>;
  avg: { label: string; value: number; max: number } | null;
  recoverable: number;
  redCount: number;
  total: number;
  counts: Record<CardLevel, number>;
  topics: ParentTopic[];
  ranked: ParentCard[];
  yellows: ParentCard[];
  greens: ParentCard[];
  whites: ParentCard[];
  roundSets: number[];
  plan: PlanStep[];
  timeline: TimelineStep[];
  steps: ParentSteps | null;
  /** มีผลรายขั้นแล้ว: ไม่แสดงคะแนนที่คาดว่าจะเรียกคืนได้ (ไม่สัญญาเรื่องคะแนน) */
  stepMode: boolean;
}

const range = (s: number[]) => (s.length > 1 ? `${s[0]}–${s[s.length - 1]}` : String(s[0]));

export function buildParentView(raw: AlevelReportData): ParentView {
  // กันไว้อีกชั้น: ชุดที่ 6 ไม่เข้าการคิดและไม่แสดงในหน้าผู้ปกครอง แม้ข้อมูลจะหลุดมา
  const d: AlevelReportData = { ...raw, sets: raw.sets.filter((s) => s.setNo <= 5), items: raw.items.filter((i) => i.setNo <= 5),
    results: raw.results.filter((r) => r.setNo <= 5), steps: raw.steps?.filter((s) => s.setNo <= 5), marks: raw.marks?.filter((m) => m.setNo <= 5) };
  const an = analyzeLearner(d);
  const tv = buildTeacherView(d, an);
  const outs = outcomesOf(d);
  const roundSets = tv.roundB ? [3, 4] : [1, 2];
  const set5Done = tv.set5.done;
  const stepMode = doneSets(d).length > 0;
  const now = tv.hasLevels ? stepTotals(d, roundSets) : null;
  const roundItems = now ? stepItems(d, roundSets) : [];
  const steps: ParentSteps | null = now && {
    now, first: tv.roundB ? stepTotals(d, [1, 2]) : null,
    sets: roundSets.map((s) => ({ setNo: s, items: roundItems.filter((i) => i.setNo === s) })),
    near: nearlyDone(roundItems).map(itemName),
  };

  const out = new Map(outs.map((o) => [`${o.setNo}:${o.itemNo}`, o]));
  const itemsOf = (code: string) => d.items.filter((i) => roundSets.includes(i.setNo) && i.groups.some((g) => g.code === code))
    .sort((a, b) => a.setNo - b.setNo || a.itemNo - b.itemNo);
  const listBySet = (xs: Array<{ setNo: number; itemNo: number }>) =>
    roundSets.map((s) => ({ s, ns: xs.filter((x) => x.setNo === s).map((x) => x.itemNo) })).filter((x) => x.ns.length)
      .map((x) => `ชุดที่ ${x.s} ข้อ ${x.ns.join(', ')}`).join(' · ');

  const cards: ParentCard[] = tv.cards.map((c) => {
    const its = itemsOf(c.code);
    const o = (i: { setNo: number; itemNo: number }) => out.get(`${i.setNo}:${i.itemNo}`);
    return {
      code: c.code, name: c.name, topic: c.strand, weight: c.weight, level: c.current, label: c.current ? CARD_LABEL[c.current] : '',
      pct: c.m == null ? null : Math.round(c.m * 100), gain: c.gain, rank: c.rank,
      wrong: listBySet(its.filter((i) => o(i)?.answered && !o(i)?.correct)),
      blank: listBySet(its.filter((i) => o(i) && !o(i)!.answered)),
      distractor: outs.filter((x) => roundSets.includes(x.setNo) && x.errorGroup === c.code).length,
      perSet: roundSets.map((s) => {
        const xs = its.filter((i) => i.setNo === s);
        return { setNo: s, correct: xs.filter((i) => o(i)?.correct).length, answered: xs.filter((i) => o(i)?.answered).length };
      }),
      pendingText: pendingOf(c.pendingText),
      steps: now && (() => {
        const xs = roundItems.flatMap((i) => i.steps.filter((s) => s.group === c.code).map((s) => ({ ...s, at: itemName(i) })));
        return { ok: xs.filter((x) => x.mark === 'ok').length, slip: xs.filter((x) => x.mark === 'slip').length, seen: xs.filter((x) => x.mark).length,
          fix: xs.filter((x) => x.mark === 'fix').map(({ label, at }) => ({ label, at })) };
      })(),
    };
  });
  const byCode = new Map(cards.map((c) => [c.code, c]));
  const of = (l: CardLevel) => cards.filter((c) => c.level === l);

  const topics: ParentTopic[] = tv.topics.map((t) => ({ topic: t.topic, level: t.level, label: t.level ? CARD_LABEL[t.level] : '',
    recoverable: t.recoverable, cards: t.cards.map((c) => byCode.get(c.code)!), pendingText: pendingOf(t.pendingText) }));

  const maxOf = new Map(d.sets.map((s) => [s.setNo, s.maxScore]));
  const scores = an.history.parentScores.filter((s) => s.setNo <= 5).map((s) => ({ ...s, max: maxOf.get(s.setNo) ?? 0 }));
  const inRound = scores.filter((s) => roundSets.includes(s.setNo));
  const avg = !tv.hasLevels || !inRound.length ? null : {
    label: `คะแนนเฉลี่ยชุดที่ ${range(roundSets)}`,
    value: Math.round((inRound.reduce((a, s) => a + s.score, 0) / inRound.length) * 10) / 10,
    max: Math.max(...inRound.map((s) => s.max)),
  };
  const issued = d.results.map((r) => r.scannedAt).filter(Boolean).sort();

  const red = of('red').length, orange = of('orange').length, yellow = of('yellow').length;
  const plan: PlanStep[] = [];
  if (tv.hasLevels) {
    if (red) plan.push({ tone: 'red', text: `พัฒนา ${red} ทักษะในระดับ${CARD_LABEL.red} ตามลำดับการพัฒนา` });
    if (yellow) plan.push({ tone: 'yellow', text: `แทรกโจทย์ ${yellow} ทักษะที่${CARD_LABEL.yellow}ระหว่างการทบทวน` });
    if (orange) plan.push({ tone: 'orange', text: `พัฒนา ${orange} ทักษะในระดับ${CARD_LABEL.orange} เมื่อทักษะระดับ${CARD_LABEL.red}เรียบร้อยแล้ว` });
    plan.push({ tone: 'exam', text: !tv.roundB ? 'สอบชุดที่ 3–4 กลางคอร์ส เพื่อประเมินผลการพัฒนาและปรับระดับทักษะครั้งสุดท้าย'
      : !set5Done ? 'สอบชุดที่ 5 ทดสอบปิดท้าย (ไม่ปรับระดับทักษะ)' : 'ฝึกข้อสอบจริงปี 2568–2569 ก่อนสอบจริง' });
  }

  // เส้นทางทั้งคอร์สตามแผนของครู (ไม่มีชุดที่ 6)
  const stepNo = !tv.hasLevels ? 0 : !tv.roundB ? 1 : !set5Done ? 3 : 5;
  const base: Array<[string, string]> = [
    ['ชุดที่ 1–2 ประเมินทักษะตั้งต้น', 'สอบต่อกันโดยไม่มีการสอนคั่น'],
    ['ทบทวนตรงจุด', 'เรียนเฉพาะเนื้อหาที่จำเป็นตามผลการประเมิน'],
    ['ชุดที่ 3–4 ประเมินกลางคอร์ส', 'ประเมินผลการพัฒนาและปรับระดับทักษะครั้งสุดท้าย'],
    ['ทบทวนรอบสอง', 'เริ่มจากข้อที่ใกล้ทำได้ครบ เหลืออีกเพียงบางขั้น'],
    ['ชุดที่ 5 ทดสอบปิดท้าย', 'วัดผลก่อนสอบจริง ไม่ปรับระดับทักษะ'],
    ['ข้อสอบจริงปี 2568–2569', 'ฝึกปิดท้ายก่อนสอบจริง'],
  ];
  const doneSub: Record<number, string> = { 0: 'เสร็จแล้ว', 2: 'เสร็จแล้ว', 4: 'เสร็จแล้ว' };
  const reportAt = stepNo === 1 ? 0 : stepNo === 3 ? 2 : stepNo === 5 ? 4 : -1;
  const timeline: TimelineStep[] = base.map(([title, sub], i) => {
    const k: TimelineStep['k'] = i < stepNo ? 'done' : i === stepNo ? 'now' : 'next';
    return { title, sub: i === reportAt ? 'เสร็จแล้ว · รายงานฉบับนี้' : k === 'done' && doneSub[i] ? doneSub[i] : sub, k };
  });

  return {
    name: d.learner.name, issuedAt: issued.length ? issued[issued.length - 1] : null, waiting: !tv.hasLevels, roundB: tv.roundB, set5Done,
    stageTitle: !tv.hasLevels ? 'รอผลการสอบชุดที่ 1–2' : set5Done ? 'หลังสอบชุดที่ 5' : `หลังสอบชุดที่ ${range(roundSets)}`,
    scores, avg, recoverable: tv.recoverable, redCount: red, total: d.groups.length, counts: tv.counts, topics,
    ranked: tv.ranked.map((c) => byCode.get(c.code)!), yellows: of('yellow'), greens: of('green'), whites: of('white'), roundSets, plan, timeline, steps, stepMode,
  };
}

export { LEVELS };

/** วันที่แบบไทย เช่น 14 ธันวาคม 2569 */
export const thaiDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' }) : '–';
