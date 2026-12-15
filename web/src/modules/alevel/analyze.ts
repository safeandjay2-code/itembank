// รายงานผู้เรียน A-Level: ผลรายข้อจากเซิร์ฟเวอร์ → ระดับการ์ดทักษะ + ลำดับการพัฒนา + คะแนนที่เก็บคืนได้
import { computeCards, recoverable, type CardResult, type ItemOutcome } from './cards';
import { stepOutcomesOf } from './steps';
import { learnerHistory, rankTopics, type LearnerHistory, type TopicSummary } from './topics';
import type { AlevelReportData } from './types';

export function outcomesOf(d: AlevelReportData): ItemOutcome[] {
  const out: ItemOutcome[] = [];
  for (const r of d.results) {
    r.correct.forEach((ok, k) => out.push({ setNo: r.setNo, itemNo: k + 1, answered: r.answers[k] != null, correct: !!ok,
      errorGroup: r.errors[k]?.group ?? null }));
  }
  return out;
}

export interface AlevelAnalysis { cards: CardResult; recoverable: number; ranked: string[]; topics: TopicSummary[]; history: LearnerHistory }

export function analyzeLearner(d: AlevelReportData): AlevelAnalysis {
  const cards = computeCards(d.groups, d.items, outcomesOf(d), d.rules, stepOutcomesOf(d));
  const ranked = Object.values(cards.groups).filter((g) => g.rank != null).sort((a, b) => a.rank! - b.rank!).map((g) => g.code);
  const history = learnerHistory(d.groups, d.items, outcomesOf(d), d.rules, stepOutcomesOf(d));
  return { cards, recoverable: recoverable(cards), ranked, topics: rankTopics(history.topics), history };
}

/** คำตอบที่แสดงในตาราง: ปรนัย = ตัวเลือก · เติมคำตอบ = ค่าตัวเลข · ไม่ตอบ = – */
export function answerText(a: string | null) { return a == null ? '–' : a; }
