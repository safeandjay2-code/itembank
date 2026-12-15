// เฟส 3 หน้าครู: จัดผลวิเคราะห์ (analyze.ts → cards.ts / topics.ts) ให้เป็นข้อมูลพร้อมแสดง — ไม่คิดระดับเอง
//   ทุกการ์ดใช้ชื่อจริงจาก alevel_groups · ระดับ 5 ชื่อทางการจาก CARD_LABEL เท่านั้น
//   ครูเห็นทุกอย่าง (รวมชุด 6) · ฝั่งผู้ปกครองทำในเฟส 4
import { CARD_LABEL, type CardLevel, type GroupCard } from './cards';
import { URGENCY, type PendingReason } from './topics';
import type { AlevelAnalysis } from './analyze';
import { stepTotals, type StepTotals } from './steps';
import type { AlevelReportData } from './types';

export const LEVELS: CardLevel[] = ['red', 'orange', 'yellow', 'green', 'white'];

export const PENDING_TEXT: Record<PendingReason, string> = {
  after34: 'จะประเมินหลังชุดที่ 3–4',
  insufficient: 'ทำครบชุด 1–4 แล้ว แต่ข้อสอบวัดการ์ดนี้ยังไม่พอ',
};

/** ทิศการเปลี่ยนระดับจากรอบตั้งต้นไปรอบกลางคอร์ส (ขึ้น = เร่งด่วนน้อยลง) */
export type Move = 'up' | 'down' | 'same' | 'decided' | null;

export function moveOf(a: CardLevel | null, b: CardLevel | null): Move {
  if (!a || !b) return null;
  if (a === 'white' && b !== 'white') return 'decided';
  if (a === b || b === 'white') return 'same';
  return URGENCY[b] > URGENCY[a] ? 'up' : 'down';
}

export const MOVE_TEXT: Record<Exclude<Move, null>, string> = { up: 'ดีขึ้น', down: 'ต้องเร่งขึ้น', same: 'คงเดิม', decided: 'ตัดสินได้แล้ว' };

export interface TeacherCardRow extends GroupCard {
  name: string;
  strand: string;
  weight: number;
  move: Move;
  /** สัดส่วนที่ใช้คิด gain (รอบล่าสุด) */
  m: number | null;
  pendingText: string | null;
}

export interface TeacherTopicRow {
  topic: string;
  level: CardLevel | null;
  recoverable: number;
  gain: number;
  cards: Array<{ code: string; name: string; level: CardLevel | null }>;
  toDevelop: string[];
  pending: string[];
  pendingText: string | null;
}

export interface TeacherRound { key: 'A' | 'B'; label: string; done: boolean; counts: Record<CardLevel, number> | null; recoverable: number | null }

export interface TeacherView {
  hasLevels: boolean;
  roundB: boolean;
  recoverable: number;
  counts: Record<CardLevel, number>;
  /** ประโยคบอกครูว่าตอนนี้อยู่ขั้นไหนของคอร์ส */
  stage: string;
  topics: TeacherTopicRow[];
  ranked: TeacherCardRow[];
  cards: TeacherCardRow[];
  strands: string[];
  rounds: TeacherRound[];
  /** ผลรวมขั้นของรอบล่าสุดที่วิเคราะห์รายขั้นครบ (null = ยังใช้ผลรายข้อจากการสแกน) */
  steps: StepTotals | null;
  set5: { done: boolean; score: number | null; maxScore: number | null };
}

const countOf = (gs: Record<string, GroupCard>, codes: string[]) => {
  const c = Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<CardLevel, number>;
  for (const code of codes) { const l = gs[code]?.current; if (l) c[l]++; }
  return c;
};

export function buildTeacherView(d: AlevelReportData, an: AlevelAnalysis): TeacherView {
  const g = an.cards.groups;
  const have = an.cards.haveSet;
  const codes = d.groups.map((x) => x.code);
  const info = new Map(d.groups.map((x) => [x.code, x]));
  const hasLevels = !!(have[1] && have[2]);
  const roundB = hasLevels && !!(have[3] && have[4]);
  const topicOf = new Map(an.topics.flatMap((t) => t.pending.map((c) => [c, t.pendingReason] as const)));

  const cards: TeacherCardRow[] = d.groups.map((x) => {
    const c = g[x.code] ?? { code: x.code, a: null, b: null, current: null, m12: null, m34: null, m5: null, gain: null, rank: null };
    const reason = c.current === 'white' ? topicOf.get(x.code) ?? (roundB ? 'insufficient' : 'after34') : null;
    return { ...c, name: x.name, strand: x.strand, weight: x.weight, move: moveOf(c.a, c.b), m: c.b ? c.m34 : c.m12,
      pendingText: reason ? PENDING_TEXT[reason] : null };
  });
  const byCode = new Map(cards.map((c) => [c.code, c]));
  const ranked = cards.filter((c) => c.rank != null).sort((a, b) => a.rank! - b.rank!);

  const topics: TeacherTopicRow[] = an.topics.map((t) => ({
    topic: t.topic, level: t.level, recoverable: t.recoverable, gain: t.gain,
    cards: t.codes.map((c) => ({ code: c, name: info.get(c)?.name ?? c, level: byCode.get(c)?.current ?? null })),
    toDevelop: t.toDevelop, pending: t.pending, pendingText: t.pendingReason ? PENDING_TEXT[t.pendingReason] : null,
  }));

  const rounds: TeacherRound[] = an.history.rounds.map((r) => ({
    key: r.key, label: r.label, done: r.done, counts: r.cards ? countOf(r.cards.groups, codes) : null, recoverable: r.recoverable,
  }));

  const set5 = d.sets.find((s) => s.setNo === 5);
  let stage: string;
  if (!hasLevels) stage = 'รอผลชุดที่ 1 และ 2 เพื่อตั้งระดับการ์ด';
  else if (!roundB) stage = 'ประเมินตั้งต้นแล้ว (ชุดที่ 1–2) · ชุดที่ 3–4 จะปรับระดับครั้งสุดท้าย';
  else if (!have[5]) stage = 'ปรับระดับครั้งสุดท้ายแล้ว (ชุดที่ 3–4) · ชุดที่ 5 ใช้ทดสอบปิดท้าย ไม่ปรับระดับ';
  else stage = 'ทำชุดทดสอบปิดท้าย (ชุดที่ 5) แล้ว · ระดับการ์ดคงตามรอบชุดที่ 3–4';

  return {
    hasLevels, roundB, recoverable: an.recoverable, counts: countOf(g, codes), stage, topics, ranked, cards,
    strands: [...new Set(d.groups.map((x) => x.strand))], rounds, steps: stepTotals(d, roundB ? [3, 4] : [1, 2]) ?? (roundB ? stepTotals(d, [1, 2]) : null),
    set5: { done: an.history.set5.done, score: an.history.set5.score, maxScore: set5?.maxScore ?? null },
  };
}

export const levelText = (l: CardLevel | null) => (l ? CARD_LABEL[l] : '–');
