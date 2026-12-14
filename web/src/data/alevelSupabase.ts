// ห้อง A-Level บน Supabase — เรียก RPC alevel_* (migration 0018)
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_RULES, type CardRules } from '../modules/alevel/cards';
import type {
  AlevelApi, AlevelCatalog, AlevelItemError, AlevelLearner, AlevelReportData, AlevelSetSummary, AlevelSubmitInput, AlevelSubmitResult,
} from '../modules/alevel/types';

export const toRules = (r: any): CardRules => ({ ...DEFAULT_RULES, ...(r ?? {}), cum14: r?.cum14 === undefined ? DEFAULT_RULES.cum14 : !!r.cum14,
  combined: r?.combined === undefined ? DEFAULT_RULES.combined : !!r.combined });
const toErr = (e: any): AlevelItemError | null => (e ? { errorId: e.error_id, label: e.label ?? null, group: e.group ?? null } : null);
const toSet = (s: any): AlevelSetSummary => ({ code: s.code, setNo: s.set_no, title: s.title, bubbleCode: s.bubble_code,
  itemCount: +s.item_count, maxScore: +s.max_score });
const toGroups = (gs: any[]) => (gs ?? []).map((g) => ({ code: g.code, name: g.name, strand: g.strand, weight: +g.weight }));

export class SupabaseAlevel implements AlevelApi {
  constructor(private sb: SupabaseClient) {}

  private async rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  }

  async catalog(): Promise<AlevelCatalog> {
    const d = await this.rpc('alevel_catalog');
    return { rules: toRules(d.rules), groups: toGroups(d.groups), sets: (d.sets ?? []).map(toSet) };
  }

  async learnerList(): Promise<AlevelLearner[]> {
    const rows = (await this.rpc<any[]>('alevel_learner_list')) ?? [];
    return rows.map((l) => ({ id: l.id, name: l.name, seatNo: l.seat_no ?? null, note: l.note ?? null, createdAt: l.created_at,
      results: (l.results ?? []).map((r: any) => ({ setCode: r.set_code, setNo: r.set_no, score: +r.score, scannedAt: r.scanned_at })) }));
  }
  async learnerSave(id: string | null, name: string, seatNo: number | null, note: string | null) {
    return this.rpc<string>('alevel_learner_save', { p_id: id, p_name: name, p_seat: seatNo, p_note: note });
  }
  async learnerDelete(id: string) { await this.rpc('alevel_learner_delete', { p_id: id }); }

  async submit(i: AlevelSubmitInput): Promise<AlevelSubmitResult> {
    const d = await this.rpc('alevel_submit', {
      p_learner: i.learnerId, p_set: i.setCode, p_answers: i.answers, p_bubbled_set: i.bubbledSet,
      p_seat_read: i.seatRead, p_remarks: i.remarks, p_replace: !!i.replace,
    });
    if (d.status === 'duplicate') return { status: 'duplicate', existing: { score: +d.existing.score, scannedAt: d.existing.scanned_at } };
    return { status: d.status, score: +d.score, maxScore: +d.max_score, correctCount: d.correct_count, itemCount: d.item_count,
      correct: d.correct ?? [], errors: (d.errors ?? []).map(toErr), setMismatch: !!d.set_mismatch };
  }
  async resultDelete(learnerId: string, setCode: string) { await this.rpc('alevel_result_delete', { p_learner: learnerId, p_set: setCode }); }

  async report(learnerId: string): Promise<AlevelReportData> {
    const d = await this.rpc('alevel_report', { p_learner: learnerId });
    const sets: AlevelSetSummary[] = (d.sets ?? []).map(toSet);
    const setNo = new Map(sets.map((s) => [s.code, s.setNo]));
    return {
      learner: { id: d.learner.id, name: d.learner.name, seatNo: d.learner.seat_no ?? null, note: d.learner.note ?? null },
      rules: toRules(d.rules), groups: toGroups(d.groups), sets,
      items: (d.items ?? []).map((i: any) => ({ setCode: i.set_code, setNo: setNo.get(i.set_code) ?? 0, itemNo: i.item_no, kind: i.kind,
        points: +i.points, groups: (i.groups ?? []).map((g: any) => ({ code: g.code, main: !!g.main })) })),
      results: (d.results ?? []).map((r: any) => ({ setCode: r.set_code, setNo: r.set_no, answers: r.answers ?? [], correct: r.correct ?? [],
        errors: (r.errors ?? []).map(toErr), score: +r.score, bubbledSet: r.bubbled_set ?? null, setMismatch: !!r.set_mismatch,
        seatRead: r.seat_read ?? null, remarks: r.remarks ?? [], scannedAt: r.scanned_at })),
    };
  }
}
