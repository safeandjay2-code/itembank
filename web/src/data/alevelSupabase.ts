// ห้อง A-Level บน Supabase — เรียก RPC alevel_* (migration 0018)
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_RULES, type CardRules } from '../modules/alevel/cards';
import type {
  AlevelApi, AlevelCardLink, AlevelCatalog, AlevelItemError, AlevelLearner, AlevelParentLink, AlevelParentReport, AlevelReportData, AlevelSendState, AlevelStudentReport, AlevelSetSummary, AlevelSubmitInput, AlevelSubmitResult, StepMark,
} from '../modules/alevel/types';
import { PARENT_TOKEN } from '../modules/alevel/types';

export const toRules = (r: any): CardRules => ({ ...DEFAULT_RULES, ...(r ?? {}), cum14: r?.cum14 === undefined ? DEFAULT_RULES.cum14 : !!r.cum14,
  combined: r?.combined === undefined ? DEFAULT_RULES.combined : !!r.combined });
const toErr = (e: any): AlevelItemError | null => (e ? { errorId: e.error_id, label: e.label ?? null, group: e.group ?? null } : null);
const toSet = (s: any): AlevelSetSummary => ({ code: s.code, setNo: s.set_no, title: s.title, bubbleCode: s.bubble_code,
  itemCount: +s.item_count, maxScore: +s.max_score });
const toGroups = (gs: any[]) => (gs ?? []).map((g) => ({ code: g.code, name: g.name, strand: g.strand, weight: +g.weight }));

/** ขั้นรายข้อ + ผลที่ครูติ๊ก (ฐานข้อมูลก่อน migration 0021 ไม่ส่งมา = ว่าง ใช้กติกาเดิม) */
const toSteps = (d: any, maxSet: number): Pick<AlevelReportData, 'steps' | 'marks'> => ({
  steps: (d.steps ?? []).filter((x: any) => x.set_no <= maxSet).map((x: any) => ({ setNo: x.set_no, itemNo: x.item_no,
    steps: (x.steps ?? []).map((s: any) => ({ label: s.label, group: s.group })) })),
  marks: (d.marks ?? []).filter((x: any) => x.set_no <= maxSet).map((x: any) => ({ setNo: x.set_no, marks: x.marks ?? [], doneAt: x.done_at ?? null })),
});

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

  async cardList(): Promise<AlevelCardLink[]> {
    const rows = (await this.rpc<any[]>('alevel_card_list')) ?? [];
    return rows.map((c) => ({ code: c.code, group: c.group, name: c.name, strand: c.strand, studentUrl: c.student_url ?? null, keyUrl: c.key_url ?? null }));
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
      ...toSteps(d, 9),
    };
  }
  async stepsSave(learnerId: string, setCode: string, marks: StepMark[][], done: boolean) {
    await this.rpc('alevel_steps_save', { p_learner: learnerId, p_set: setCode, p_marks: marks, p_done: done });
  }

  async linkGet(learnerId: string): Promise<AlevelParentLink | null> {
    const d = await this.rpc('alevel_link_get', { p_learner: learnerId });
    return d ? { token: d.token, createdAt: d.created_at } : null;
  }
  async linkCreate(learnerId: string): Promise<AlevelParentLink> {
    const d = await this.rpc('alevel_link_create', { p_learner: learnerId });
    return { token: d.token, createdAt: d.created_at };
  }
  async linkRevoke(learnerId: string) { await this.rpc('alevel_link_revoke', { p_learner: learnerId }); }

  async parentReport(token: string): Promise<AlevelParentReport> {
    if (!PARENT_TOKEN.test(token)) throw new Error('ลิงก์รายงานไม่ถูกต้อง');
    const d = await this.rpc('alevel_parent_report', { p_token: token });
    return { ...toOutsideReport(d), round: d.round ?? null, releasedAt: d.released_at ?? null };
  }

  async sendState(learnerId: string): Promise<AlevelSendState> {
    const d = await this.rpc('alevel_send_state', { p_learner: learnerId });
    const link = (k: any) => (k ? { token: k.token, createdAt: k.created_at } : null);
    return {
      studentLink: link(d.student_link), parentLink: link(d.parent_link), readyRound: d.ready_round ?? null,
      rounds: (d.rounds ?? []).map((r: any) => ({ round: r.round, ready: !!r.ready, seenAt: r.student_seen_at ?? null,
        seenVia: r.seen_via ?? null, releasedAt: r.released_at ?? null, changed: !!r.changed })),
    };
  }
  async studentLinkCreate(learnerId: string): Promise<AlevelParentLink> {
    const d = await this.rpc('alevel_student_link_create', { p_learner: learnerId });
    return { token: d.token, createdAt: d.created_at };
  }
  async studentLinkRevoke(learnerId: string) { await this.rpc('alevel_student_link_revoke', { p_learner: learnerId }); }
  async markSeen(learnerId: string, round: number) { await this.rpc('alevel_mark_seen', { p_learner: learnerId, p_round: round }); }
  async release(learnerId: string, round: number) { await this.rpc('alevel_release', { p_learner: learnerId, p_round: round }); }
  async unrelease(learnerId: string, round: number) { await this.rpc('alevel_unrelease', { p_learner: learnerId, p_round: round }); }
  async studentReport(token: string): Promise<AlevelStudentReport> {
    if (!PARENT_TOKEN.test(token)) throw new Error('ลิงก์รายงานไม่ถูกต้อง');
    const d = await this.rpc('alevel_student_report', { p_token: token });
    return { ...toOutsideReport(d), round: d.round ?? null, seenAt: d.seen_at ?? null };
  }
  async studentAck(token: string, round: number): Promise<string> {
    if (!PARENT_TOKEN.test(token)) throw new Error('ลิงก์รายงานไม่ถูกต้อง');
    return await this.rpc('alevel_student_ack', { p_token: token, p_round: round });
  }
}

/** ข้อมูลรายงานที่ออกนอกระบบ (ลิงก์นักเรียน/ผู้ปกครอง) → รูปแบบเดียวกับรายงานครู
 *  ชุด 1–5 เท่านั้น · answers มีแค่ "ตอบแล้ว" ('') / null · errors มีแค่กลุ่มทักษะของความคลาดเคลื่อน */
function toOutsideReport(d: any): AlevelParentReport {
  const sets: AlevelSetSummary[] = (d.sets ?? []).filter((s: any) => s.set_no <= 5)
    .map((s: any) => ({ code: s.code, setNo: s.set_no, title: `ชุดที่ ${s.set_no}`, bubbleCode: String(s.set_no), itemCount: +s.item_count, maxScore: +s.max_score }));
  const code = new Map(sets.map((s) => [s.setNo, s.code]));
  const phone = typeof d.contact?.phone === 'string' && d.contact.phone.trim() ? d.contact.phone.trim() : null;
  return {
    learnerName: d.learner?.name ?? '', phone,
    data: {
      learner: { id: '', name: d.learner?.name ?? '', seatNo: null, note: null },
      rules: toRules(d.rules), groups: toGroups(d.groups), sets,
      items: (d.items ?? []).filter((i: any) => i.set_no <= 5).map((i: any) => ({ setCode: code.get(i.set_no) ?? '', setNo: i.set_no,
        itemNo: i.item_no, kind: 'mcq5' as const, points: +i.points, groups: (i.groups ?? []).map((g: any) => ({ code: g.code, main: !!g.main })) })),
      results: (d.results ?? []).filter((r: any) => r.set_no <= 5).map((r: any) => ({ setCode: code.get(r.set_no) ?? '', setNo: r.set_no,
        answers: (r.answered ?? []).map((a: boolean) => (a ? '' : null)), correct: r.correct ?? [],
        errors: (r.error_groups ?? []).map((g: string | null) => (g ? { errorId: '', label: null, group: g } : null)),
        score: +r.score, bubbledSet: null, setMismatch: false, seatRead: null, remarks: [], scannedAt: r.scanned_at })),
      ...toSteps(d, 5),
    },
  };
}
