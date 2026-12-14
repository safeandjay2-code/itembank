import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Repo, AuthState } from './repo';
import type {
  BankExport, CognitiveLevel, CoverageCell, DifficultyLevel, ExamCreateInput, ExamDetail, ExamSummary, Grade, ImportReport,
  Indicator, ItemDetail, ItemFilter, ItemPage, ItemStatus, ItemSummary, ItemVersion, PoolItem, Profile, SaveItemInput, ScanAnswer, ScanResponse,
  ScanSaveInput, ScanSaveResult, Settings, ClosedSummary, ClassroomCloseSummary, ClassroomCreateInput, ClassroomDetail, ClassroomSummary, ClassroomUpdateInput,
  GbColumn, GbColumnKind, ExamLink, GbOverrideReason, GbSheet,
} from '../core/types';
import { SupabaseOnet } from './onetSupabase';
import { SupabaseAlevel } from './alevelSupabase';
import { toDbPayload } from '../modules/assembly/payload';
import type { BankHealth, CalibrationRun, ItemCalibrationInfo } from '../modules/calibration/calibrate';
import { toBankHealth, toCalibrationRun, toItemCalibrationInfo } from '../modules/calibration/fromDb';

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export class SupabaseRepo implements Repo {
  readonly mode = 'supabase' as const;
  private sb: SupabaseClient;
  readonly onet: SupabaseOnet;
  readonly alevel: SupabaseAlevel;

  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true } });
    this.onet = new SupabaseOnet(this.sb);
    this.alevel = new SupabaseAlevel(this.sb);
  }

  async getAuth(): Promise<AuthState> {
    const { data } = await this.sb.auth.getSession();
    return { signedIn: !!data.session, email: data.session?.user.email ?? null };
  }

  onAuthChange(cb: (s: AuthState) => void) {
    const { data } = this.sb.auth.onAuthStateChange((_e, session) =>
      cb({ signedIn: !!session, email: session?.user.email ?? null }));
    return () => data.subscription.unsubscribe();
  }

  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === 'Invalid login credentials'
      ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : error.message);
  }

  async signInWithGoogle() {
    // กลับมาที่หน้าเดิมของเว็บ (รองรับการโฮสต์ในโฟลเดอร์ย่อย เช่น GitHub Pages)
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await this.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw new Error(error.message);
  }

  async signOut() { await this.sb.auth.signOut(); }

  async getProfile(): Promise<Profile | null> {
    const { data: u } = await this.sb.auth.getUser();
    if (!u.user) return null;
    const row = must(await this.sb.from('profiles').select('id,display_name,role').eq('id', u.user.id).maybeSingle());
    if (!row) return null;
    const r = row as { id: string; display_name: string | null; role: Profile['role'] };
    return { id: r.id, displayName: r.display_name, role: r.role };
  }

  async getGrades(): Promise<Grade[]> {
    const rows = must(await this.sb.from('grades').select('*').order('sort')) as any[];
    return rows.map((g) => ({ id: g.id, nameTh: g.name_th, shortTh: g.short_th, sort: g.sort }));
  }

  async getIndicators(subjectId: string): Promise<Indicator[]> {
    const rows = must(await this.sb.from('indicators').select('*')
      .eq('subject_id', subjectId).eq('kind', 'terminal').eq('active', true)
      .order('grade_id').order('sort')) as any[];
    return rows.map((i) => ({ id: i.id, subjectId: i.subject_id, gradeId: i.grade_id, code: i.code,
      text: i.text, sort: i.sort, assessmentNote: i.assessment_note }));
  }

  async getDifficultyLevels(): Promise<DifficultyLevel[]> {
    const rows = must(await this.sb.from('difficulty_levels').select('*').order('id')) as any[];
    return rows.map((d) => ({ id: d.id, key: d.key, nameTh: d.name_th, pLower: +d.p_lower, pUpper: +d.p_upper }));
  }

  async getCoverage(subjectId: string): Promise<CoverageCell[]> {
    const rows = must(await this.sb.from('bank_coverage').select('*').eq('subject_id', subjectId)) as any[];
    return rows.map((c) => ({ indicatorId: c.indicator_id, difficultyId: c.difficulty_id,
      ready: c.ready_count, draft: c.draft_count, needsFix: c.needs_fix_count }));
  }

  async getSettings(): Promise<Settings> {
    const rows = must(await this.sb.from('app_settings').select('key,value')) as any[];
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  // ---------- คลังข้อสอบ ----------
  async getCognitiveLevels(): Promise<CognitiveLevel[]> {
    const rows = must(await this.sb.from('cognitive_levels').select('*').order('id')) as any[];
    return rows.map((c) => ({ id: c.id, key: c.key, nameTh: c.name_th }));
  }

  async listItems(subjectId: string, f: ItemFilter): Promise<ItemPage> {
    const size = f.pageSize ?? 30, page = f.page ?? 0;
    let q = this.sb.from('bank_item_list').select('*', { count: 'exact' }).eq('subject_id', subjectId);
    if (f.gradeId) q = q.eq('grade_id', f.gradeId);
    if (f.indicatorId) q = q.eq('indicator_id', f.indicatorId);
    if (f.difficulty) q = q.eq('current_difficulty', f.difficulty);
    if (f.status) q = q.eq('status', f.status);
    if (f.cognitive) q = q.eq('cognitive_level', f.cognitive);
    if (f.flag === 'any') q = q.not('quality_flag', 'is', null);
    else if (f.flag) q = q.eq('quality_flag', f.flag);
    if (!f.includeSample) q = q.eq('is_sample', false);
    const text = (f.q ?? '').replace(/[,()*%\\]/g, ' ').trim();
    if (text) q = q.or(`stem.ilike.*${text}*,item_code.ilike.*${text}*,subtopic.ilike.*${text}*`);
    q = q.order('grade_id').order('indicator_sort').order('current_difficulty').order('item_code')
      .range(page * size, page * size + size - 1);
    const res = await q;
    if (res.error) throw new Error(res.error.message);
    return { items: (res.data as any[]).map(toSummary), total: res.count ?? 0 };
  }

  async getItem(id: string): Promise<ItemDetail | null> {
    const row = must(await this.sb.from('bank_item_list').select('*').eq('id', id).maybeSingle()) as any;
    if (!row) return null;
    const [vers, evs, used] = await Promise.all([
      this.sb.from('item_versions').select('*').eq('item_id', id).order('version'),
      this.sb.from('item_events').select('event_type,payload,at').eq('item_id', id).order('id'),
      this.sb.from('exam_items').select('exam_id', { count: 'exact', head: true }).eq('item_id', id),
    ]);
    const versions: ItemVersion[] = (must(vers) as any[]).map((v) => ({ version: v.version, content: v.content, answer: v.answer,
      qa: v.qa ?? null, changeNote: v.change_note, createdAt: v.created_at }));
    const events = (must(evs) as any[]).map((e) => ({ type: e.event_type, payload: e.payload ?? {}, at: e.at }));
    return { ...toSummary(row), versions, events, usedInExams: used.count ?? 0 };
  }

  async saveItem(input: SaveItemInput): Promise<string> {
    const d = input.draft;
    const p_item = {
      id: input.id ?? null, indicator_id: d.indicatorId, item_type: d.itemType, cognitive_level: d.cognitiveLevel,
      est_difficulty: d.estDifficulty, no_shuffle: d.noShuffle, tags: d.tags, subtopic: d.subtopic,
      content: d.content, answer: d.answer, qa: input.qa,
    };
    const { data, error } = await this.sb.rpc('bank_save_item', { p_item, p_mode: input.mode, p_change_note: input.changeNote ?? null });
    if (error) throw new Error(error.message);
    return data as string;
  }

  async setItemStatus(id: string, status: ItemStatus, note?: string) {
    const { error } = await this.sb.rpc('bank_set_status', { p_id: id, p_status: status, p_note: note ?? null });
    if (error) throw new Error(error.message);
  }

  async deleteItem(id: string) {
    const { error } = await this.sb.rpc('bank_delete_item', { p_id: id });
    if (error) throw new Error(error.message);
  }

  async exportBank(subjectId: string, includeSamples: boolean): Promise<BankExport> {
    const { data, error } = await this.sb.rpc('bank_export', { p_subject_id: subjectId, p_include_samples: includeSamples });
    if (error) throw new Error(error.message);
    return data as BankExport;
  }

  async importBank(payload: unknown, dryRun: boolean): Promise<ImportReport> {
    const { data, error } = await this.sb.rpc('bank_import', { p_data: payload, p_dry_run: dryRun });
    if (error) throw new Error(error.message);
    const r = data as any;
    return {
      dryRun: r.dry_run, inserted: r.inserted,
      skipped: (r.skipped ?? []).map((x: any) => ({ index: x.index, itemCode: x.item_code, reason: x.reason })),
      errors: (r.errors ?? []).map((x: any) => ({ index: x.index, itemCode: x.item_code ?? null, message: x.message })),
    };
  }

  // ---------- ประกอบชุดข้อสอบ ----------
  async getAssemblyPool(subjectId: string): Promise<PoolItem[]> {
    // คืนเป็น JSON ก้อนเดียว (ไม่ติดเพดาน 1,000 แถวของ API)
    const { data, error } = await this.sb.rpc('assembly_pool', { p_subject_id: subjectId });
    if (error) throw new Error(error.message);
    return ((data ?? []) as any[]).map((p) => ({ id: p.id, itemCode: p.item_code, indicatorId: p.indicator_id, difficulty: p.difficulty,
      version: p.version, n: p.n, noShuffle: p.no_shuffle, answer: p.answer, isSample: p.is_sample }));
  }

  async createExam(input: ExamCreateInput): Promise<string> {
    const p = input.link
      ? { ...toDbPayload(input), classroom_id: input.link.classroomId, purpose: input.link.purpose, retake_of: input.link.retakeOf }
      : toDbPayload(input);
    const { data, error } = await this.sb.rpc('exam_create_linked', { p });
    if (error) throw new Error(error.message);
    return data as string;
  }

  async listExams(subjectId: string): Promise<ExamSummary[]> {
    // ชุดที่ครบ 60 วันหลังเริ่มตรวจ → รวมสถิติแล้วลบข้อมูลรายเลขที่ (สำรองของ pg_cron — ล้มเหลวก็ยังแสดงรายการได้)
    await this.sb.rpc('exam_expire_due').then(() => undefined, () => undefined);
    const rows = must(await this.sb.from('exams').select('id,title,grade_id,item_count,set_count,student_count,status,created_at,duration_min,expires_at,closed_at,classroom_id,purpose,retake_of')
      .eq('subject_id', subjectId).order('created_at', { ascending: false })) as any[];
    return rows.map(toExamSummary);
  }

  async getExam(id: string): Promise<ExamDetail | null> {
    const { data, error } = await this.sb.rpc('exam_get', { p_exam: id });
    if (error) {
      if (/ไม่พบชุดข้อสอบ|invalid input syntax/.test(error.message)) return null;
      throw new Error(error.message);
    }
    // ห้อง/ประเภทการสอบ (คอลัมน์ใหม่ของ 0011 — exam_get เดิมไม่ส่ง) + เลขที่ที่มีคะแนนในสมุด (gb_attempts อ่านได้เฉพาะเจ้าของ)
    const [link, scored] = await Promise.all([
      this.sb.from('exams').select('classroom_id,purpose,retake_of').eq('id', id).maybeSingle(),
      this.sb.from('gb_attempts').select('seat_no').eq('exam_id', id),
    ]);
    if (link.error) throw new Error(link.error.message);
    if (scored.error) throw new Error(scored.error.message);
    return { ...toExamDetail({ ...data, ...(link.data ?? {}) }), scoredSeats: new Set((scored.data ?? []).map((r: any) => r.seat_no)).size };
  }

  async deleteExam(id: string): Promise<void> {
    const { error } = await this.sb.rpc('exam_delete', { p_exam: id });
    if (error) throw new Error(error.message);
  }

  async updateExamMeta(id: string, title: string, durationMin: number): Promise<void> {
    const { error } = await this.sb.rpc('exam_update_meta', { p_exam: id, p_title: title, p_duration_min: durationMin });
    if (error) throw new Error(error.message);
  }

  // ---------- ตรวจด้วยกล้อง ----------
  async saveScan(input: ScanSaveInput): Promise<ScanSaveResult> {
    const { data, error } = await this.sb.rpc('scan_save_response', { p_exam: input.examId, p_seat: input.seatNo, p_set: input.setNo,
      p_answers: input.answers, p_ambiguous: input.ambiguous, p_source: input.source, p_replace: input.replace });
    if (error) throw new Error(error.message);
    const d = data as any;
    return { status: d.status, response: toScanResponse(d.response), newScore: d.new_score ?? undefined };
  }

  async reviewScan(examId: string, seatNo: number, setNo: number, answers: ScanAnswer[]): Promise<ScanResponse> {
    const { data, error } = await this.sb.rpc('scan_review_response', { p_exam: examId, p_seat: seatNo, p_set: setNo, p_answers: answers });
    if (error) throw new Error(error.message);
    return toScanResponse(data);
  }

  async deleteScan(examId: string, seatNo: number): Promise<void> {
    const { error } = await this.sb.rpc('scan_delete_response', { p_exam: examId, p_seat: seatNo });
    if (error) throw new Error(error.message);
  }

  async listScans(examId: string): Promise<ScanResponse[]> {
    const { data, error } = await this.sb.rpc('scan_responses', { p_exam: examId });
    if (error) throw new Error(error.message);
    return ((data ?? []) as any[]).map(toScanResponse);
  }

  // ---------- วิเคราะห์และปิดชุด ----------
  async closeExam(id: string): Promise<ClosedSummary> {
    const { data, error } = await this.sb.rpc('exam_close', { p_exam: id });
    if (error) throw new Error(error.message);
    return toClosedSummary(data);
  }
  // ---------- ปรับความยากและสุขภาพคลัง (เฟส 7) ----------
  async getBankHealth(subjectId: string): Promise<BankHealth> {
    const { data, error } = await this.sb.rpc('bank_health', { p_subject_id: subjectId });
    if (error) throw new Error(error.message);
    return toBankHealth(data);
  }

  async runCalibration(itemIds?: string[]): Promise<CalibrationRun> {
    const { data, error } = await this.sb.rpc('calib_run', { p_item_ids: itemIds && itemIds.length ? itemIds : null });
    if (error) throw new Error(error.message);
    return toCalibrationRun(data);
  }

  async getItemCalibration(id: string): Promise<ItemCalibrationInfo | null> {
    const { data, error } = await this.sb.rpc('calib_item_info', { p_item: id });
    if (error) throw new Error(error.message);
    return data && data.stats ? toItemCalibrationInfo(data) : null;
  }

  async getExamCalibration(examId: string): Promise<CalibrationRun | null> {
    const { data, error } = await this.sb.rpc('calib_exam_result', { p_exam: examId });
    if (error) throw new Error(error.message);
    return data ? toCalibrationRun(data) : null;
  }


  // ---------- One Stop: ห้องเรียน/เทอม และช่องคะแนน (ฟังก์ชัน gb_* — migration 0011) ----------
  private async rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  }

  async listClassrooms(): Promise<ClassroomSummary[]> {
    return ((await this.rpc<any[]>('gb_classroom_list')) ?? []).map(toClassroomSummary);
  }

  async getClassroom(id: string): Promise<ClassroomDetail | null> {
    const [room, cols, exams] = await Promise.all([
      this.sb.from('gb_classrooms').select('*').eq('id', id).maybeSingle(),
      this.sb.from('gb_columns').select('*').eq('classroom_id', id),
      this.sb.from('exams').select('id', { count: 'exact', head: true }).eq('classroom_id', id),
    ]);
    const r = must(room) as any;
    if (!r) return null;
    const columns = (must(cols) as any[]).map(toGbColumn);
    return toClassroomDetail(r, columns, exams.count ?? 0);
  }

  async createClassroom(input: ClassroomCreateInput): Promise<string> {
    return this.rpc<string>('gb_classroom_create', { p: {
      grade_id: input.gradeId, academic_year: input.academicYear, term: input.term, name: input.name,
      student_count: input.studentCount, final_max: input.finalMax, settings: input.settings ?? {},
      indicators: input.indicators.map((x) => ({ indicator_id: x.indicatorId, max_score: x.maxScore })),
    } });
  }

  async updateClassroom(id: string, input: ClassroomUpdateInput): Promise<void> {
    const p: Record<string, unknown> = {};
    if (input.name !== undefined) p.name = input.name;
    if (input.studentCount !== undefined) p.student_count = input.studentCount;
    if (input.settings) p.settings = input.settings;
    await this.rpc('gb_classroom_update', { p_classroom: id, p });
  }

  async deleteClassroom(id: string): Promise<void> {
    await this.rpc('gb_classroom_delete', { p_classroom: id });
  }

  async linkExam(examId: string, link: ExamLink): Promise<void> {
    await this.rpc('gb_exam_link', { p_exam: examId, p_classroom: link.classroomId, p_purpose: link.purpose, p_retake_of: link.retakeOf });
  }

  async addColumn(classroomId: string, kind: Exclude<GbColumnKind, 'final'>, indicatorId: string | null, label: string | null, maxScore: number | null): Promise<number> {
    return Number(await this.rpc('gb_column_add', { p_classroom: classroomId, p_kind: kind, p_indicator: indicatorId, p_label: label, p_max: maxScore }));
  }

  async updateColumn(columnId: number, maxScore: number | null, label?: string | null): Promise<void> {
    await this.rpc('gb_column_update', { p_column: columnId, p_max: maxScore, p_label: label ?? null, p_clear_max: maxScore === null });
  }

  async reorderColumns(classroomId: string, columnIds: number[]): Promise<void> {
    await this.rpc('gb_column_reorder', { p_classroom: classroomId, p_ids: columnIds });
  }

  async deleteColumn(columnId: number): Promise<void> {
    await this.rpc('gb_column_delete', { p_column: columnId });
  }

  // ---------- One Stop เฟส 4: สมุดคะแนน ----------
  async getGradebook(classroomId: string): Promise<GbSheet> {
    const raw = await this.rpc<any>('gb_sheet', { p_classroom: classroomId });
    const ids: string[] = (raw.exams ?? []).map((e: any) => e.id);
    // คะแนนจริงรายชุด + ครั้งที่ครูเลือก (อ่านตรงผ่าน RLS เฉพาะเจ้าของ) — ใช้แสดงรายละเอียดรายคน
    const [att, ch] = ids.length
      ? await Promise.all([
        this.sb.from('gb_attempts').select('exam_id,seat_no,indicator_id,correct,total').in('exam_id', ids),
        this.sb.from('gb_retake_choices').select('root_exam_id,seat_no,chosen_exam_id').in('root_exam_id', ids),
      ])
      : [{ data: [], error: null }, { data: [], error: null }];
    return toGbSheet(raw, must(att as any) as any[], must(ch as any) as any[]);
  }

  async setOverride(columnId: number, seatNo: number, score: number | null, reason: GbOverrideReason): Promise<void> {
    await this.rpc('gb_override_set', { p_column: columnId, p_seat: seatNo, p_score: score, p_reason: reason });
  }

  async chooseRetake(rootExamId: string, seatNo: number, chosenExamId: string | null): Promise<void> {
    await this.rpc('gb_retake_choose', { p_root: rootExamId, p_seat: seatNo, p_chosen: chosenExamId });
  }

  async closeClassroom(classroomId: string): Promise<ClassroomCloseSummary> {
    return toClassroomCloseSummary(await this.rpc('gb_classroom_close', { p_classroom: classroomId }));
  }
}

const num = (v: any): number | null => (v === null || v === undefined ? null : Number(v));

/** แปลงผลปิดเทอม (gb_classroom_close / gb_classrooms.closed_summary) */
export function toClassroomCloseSummary(j: any): ClassroomCloseSummary {
  return {
    seatCount: Number(j.seat_count ?? 0),
    columns: (j.columns ?? []).map((c: any) => ({ kind: c.kind, indicatorId: c.indicator_id ?? null, label: c.label ?? null,
      maxScore: num(c.max_score), collected: Boolean(c.collected), mean: num(c.mean), min: num(c.min), max: num(c.max) })),
    totalMean: num(j.total_mean), examsClosed: Number(j.exams_closed ?? 0), attemptsDeleted: Number(j.attempts_deleted ?? 0),
    overridesDeleted: Number(j.overrides_deleted ?? 0), closedAt: j.closed_at,
  };
}

/** แปลงผล gb_sheet (snake_case) เป็นชนิดของหน้าเว็บ */
export function toGbSheet(r: any, attempts: any[], choices: any[]): GbSheet {
  const c = r.classroom;
  return {
    classroom: { id: c.id, name: c.name, subjectId: c.subject_id, gradeId: c.grade_id, academicYear: c.academic_year, term: c.term,
      studentCount: c.student_count, status: c.status, settings: { ...c.settings, show_other_columns: Boolean(c.settings.show_other_columns) } },
    seatCount: r.seat_count,
    columns: (r.columns ?? []).map((x: any) => ({
      id: Number(x.id), kind: x.kind, indicatorId: x.indicator_id, code: x.code, standardCode: x.standard_code, indicatorCode: x.indicator_code || null,
      text: x.text, label: x.label, maxScore: num(x.max_score), sort: x.sort, collected: Boolean(x.collected),
      groups: (x.groups ?? []).map((g: any) => ({ root: g.root, itemTotal: Number(g.item_total), exams: [...(g.exams ?? [])].sort() }))
        .sort((a: any, b: any) => a.root.localeCompare(b.root)),
    })),
    rows: (r.rows ?? []).map((row: any) => ({
      seatNo: row.seat_no, totalCollect: num(row.total_collect), totalFinal: num(row.total_final), total: num(row.total),
      cells: (row.cells ?? []).map((x: any) => ({ columnId: Number(x.column_id), rawCorrect: num(x.raw_correct), rawTotal: num(x.raw_total),
        real: num(x.real), adjusted: num(x.adjusted), reason: x.reason ?? null, value: num(x.value), missing: [...(x.missing ?? [])].sort() })),
    })),
    totals: { collectMax: num(r.totals?.collect_max), finalMax: num(r.totals?.final_max), max: num(r.totals?.max), unsetColumns: Number(r.totals?.unset_columns ?? 0) },
    unplannedIndicators: r.unplanned_indicators ?? [],
    exams: (r.exams ?? []).map((e: any) => ({ id: e.id, title: e.title, purpose: e.purpose, retakeOf: e.retake_of, status: e.status, createdAt: e.created_at })),
    attempts: attempts.map((a) => ({ examId: a.exam_id, seatNo: a.seat_no, indicatorId: a.indicator_id, correct: a.correct, total: a.total })),
    retakeChoices: choices.map((x) => ({ rootExamId: x.root_exam_id, seatNo: x.seat_no, chosenExamId: x.chosen_exam_id })),
  };
}

function toExamSummary(e: any): ExamSummary {
  return { id: e.id, title: e.title, gradeId: e.grade_id, itemCount: e.item_count, setCount: e.set_count,
    studentCount: e.student_count, status: e.status, createdAt: e.created_at, durationMin: e.duration_min ?? null,
    expiresAt: e.expires_at ?? null, closedAt: e.closed_at ?? null,
    classroomId: e.classroom_id ?? null, purpose: e.purpose ?? 'practice', retakeOf: e.retake_of ?? null };
}

const numOrNull = (v: any) => (v === null || v === undefined ? null : Number(v));

/** แปลง exams.closed_summary (JSON จากฐานข้อมูล) */
export function toClosedSummary(d: any): ClosedSummary {
  return {
    n: d.n ?? 0, studentCount: d.student_count ?? 0, itemCount: d.item_count ?? 0, mean: numOrNull(d.mean), sd: numOrNull(d.sd),
    median: numOrNull(d.median), min: numOrNull(d.min), max: numOrNull(d.max), meanPercent: numOrNull(d.mean_percent),
    histogram: d.histogram ?? [], passRatio: Number(d.pass_ratio ?? 0.5),
    indicators: (d.indicators ?? []).map((x: any) => ({ indicatorId: x.indicator_id, itemCount: x.item_count, passCount: x.pass_count, meanRatio: numOrNull(x.mean_ratio) })),
    itemsRecorded: d.items_recorded ?? 0, responsesDeleted: d.responses_deleted ?? 0, finalizedAs: d.finalized_as ?? 'closed', finalizedAt: d.finalized_at ?? '',
  };
}

/** แปลงผลของ exam_get (JSON จากฐานข้อมูล) — ใช้ร่วมกับชุดทดสอบ */
export function toExamDetail(d: any): ExamDetail {
  const b = d.build_params ?? {};
  return {
    ...toExamSummary(d),
    rows: (b.rows ?? []).map((r: any) => ({ indicatorId: r.indicator_id, difficulty: r.difficulty, count: r.count })),
    build: b.build && Object.keys(b.build).length ? b.build : null,
    items: (d.items ?? []).map((i: any) => ({ itemId: i.item_id, itemCode: i.item_code, version: i.version, basePosition: i.base_position,
      indicatorId: i.indicator_id, difficulty: i.difficulty, isAnchor: i.is_anchor, noShuffle: i.no_shuffle, n: i.n,
      content: i.content, answer: i.answer })),
    sets: (d.sets ?? []).map((s: any) => ({ setNo: s.set_no, entries: (s.entries ?? []).map((e: any) => ({
      position: e.position, itemId: e.item_id, optionOrder: e.option_order, key: e.key })) })),
    seats: (d.seats ?? []).map((x: any) => ({ seatNo: x.seat_no, setNo: x.set_no })),
    hasResponses: !!d.has_responses,
    templateVersion: d.template_version ?? 1,
    openedAt: d.opened_at ?? null,
    closedSummary: d.closed_summary ? toClosedSummary(d.closed_summary) : null,
    roundStats: (d.round_stats ?? []).map((x: any) => ({ itemId: x.item_id, version: x.version, n: x.n, nCorrect: x.n_correct,
      r: numOrNull(x.r), optionCounts: x.option_counts ?? {} })),
    scoredSeats: Number(d.scored_seats ?? 0),
  };
}

function toSummary(r: any): ItemSummary {
  return {
    id: r.id, itemCode: r.item_code, indicatorId: r.indicator_id, gradeId: r.grade_id, itemType: r.item_type,
    cognitiveLevel: r.cognitive_level, estDifficulty: r.est_difficulty, currentDifficulty: r.current_difficulty,
    status: r.status, currentVersion: r.current_version, noShuffle: r.no_shuffle, isSample: r.is_sample,
    tags: r.tags ?? [], subtopic: r.subtopic, stem: r.stem ?? '', hasFigure: !!r.has_figure, qaPassed: r.qa_passed,
    n: r.n ?? 0, p: r.p === null || r.p === undefined ? null : Number(r.p), r: r.r === null || r.r === undefined ? null : Number(r.r),
    updatedAt: r.updated_at,
    qualityFlag: r.quality_flag ?? null, calibN: r.calib_n ?? 0,
    calibP: r.calib_p === null || r.calib_p === undefined ? null : Number(r.calib_p),
    calibR: r.calib_r === null || r.calib_r === undefined ? null : Number(r.calib_r),
  };
}

export function toScanResponse(r: any): ScanResponse {
  return { seatNo: r.seat_no, setNo: r.set_no, answers: r.answers, score: r.score, flags: r.flags ?? [], source: r.source, scannedAt: r.scanned_at };
}

// ---------- One Stop: แปลงข้อมูลห้องเรียน/ช่องคะแนน (ใช้ร่วมกับชุดทดสอบ) ----------
export function toClassroomSummary(r: any): ClassroomSummary {
  return { id: r.id, name: r.name, gradeId: r.grade_id, academicYear: Number(r.academic_year), term: Number(r.term),
    studentCount: Number(r.student_count), status: r.status, createdAt: r.created_at, closedAt: r.closed_at ?? null,
    columnCount: Number(r.column_count ?? 0), examCount: Number(r.exam_count ?? 0) };
}

export function toGbColumn(c: any): GbColumn {
  return { id: Number(c.id), kind: c.kind, indicatorId: c.indicator_id ?? null, label: c.label ?? null,
    maxScore: c.max_score === null || c.max_score === undefined ? null : Number(c.max_score), sort: Number(c.sort) };
}

/** ช่องเรียงตามแผนการสอน (sort แล้ว id) · ปลายภาคอยู่ท้ายเสมอ */
export function sortColumns(cols: GbColumn[]): GbColumn[] {
  return [...cols].sort((a, b) => (a.kind === 'final' ? 1 : 0) - (b.kind === 'final' ? 1 : 0) || a.sort - b.sort || a.id - b.id);
}

export function toClassroomDetail(r: any, columns: GbColumn[], examCount: number): ClassroomDetail {
  return {
    ...toClassroomSummary({ ...r, column_count: columns.filter((c) => c.kind !== 'final').length, exam_count: examCount }),
    subjectId: r.subject_id, settings: r.settings ?? {}, columns: sortColumns(columns),
    closedSummary: r.closed_summary ? toClassroomCloseSummary(r.closed_summary) : null,
  };
}
