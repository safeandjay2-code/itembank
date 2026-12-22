// ห้อง A-Level ในโหมดสาธิต (หน่วยความจำ) — เลียนแบบ RPC alevel_* ของ migration 0018
// ชุดสาธิตใช้ "เฉลยปลอม" และกลุ่มทักษะสมมติ — repo เป็นสาธารณะ ห้ามใส่เฉลย/ตัวลวงของชุดจริงที่นี่
import { DEFAULT_RULES, type SkillGroup } from '../modules/alevel/cards';
import type {
  AlevelApi, AlevelCardLink, AlevelCatalog, AlevelItemError, AlevelLearner, AlevelParentLink, AlevelParentReport, AlevelReportData, AlevelRoundState, AlevelSendState, AlevelStudentReport, AlevelResult, AlevelSetSummary, AlevelSubmitInput,
  AlevelSubmitResult, AlevelItemSteps, StepMark,
} from '../modules/alevel/types';
import { PARENT_TOKEN, REPORT_ROUNDS, roundMaxSet } from '../modules/alevel/types';

const DEMO_GROUPS: SkillGroup[] = [
  { code: 'A1', name: 'พีชคณิตพื้นฐาน (สาธิต)', strand: 'พีชคณิตและจำนวนจริง', weight: 12 },
  { code: 'F1', name: 'ฟังก์ชัน (สาธิต)', strand: 'ฟังก์ชัน', weight: 9 },
  { code: 'T1', name: 'ตรีโกณมิติ (สาธิต)', strand: 'ตรีโกณมิติ', weight: 6 },
  { code: 'P1', name: 'การนับ (สาธิต)', strand: 'การนับ ความน่าจะเป็น และการแจกแจง', weight: 8 },
  { code: 'D1', name: 'สถิติ (สาธิต)', strand: 'สถิติ', weight: 4 },
];
const DEMO_ERRORS: Record<string, { label: string; group: string }> = {
  'E-D1': { label: 'เครื่องหมายผิดเมื่อย้ายข้าง (สาธิต)', group: 'A1' },
  'E-D2': { label: 'ตอบค่าระหว่างทาง (สาธิต)', group: 'F1' },
  'E-D3': { label: 'จำสูตรมุมผิด (สาธิต)', group: 'T1' },
  'E-D4': { label: 'นับซ้ำ (สาธิต)', group: 'P1' },
};

interface DemoItem { itemNo: number; kind: 'mcq5' | 'numeric'; answer: string; points: number; groups: Array<{ code: string; main: boolean }>;
  dist: Record<string, string>; wrong: Array<{ v: number; e: string }> }

/** เฉลยปลอมของชุดสาธิต: ปรนัยข้อ 1–25 · เติมคำตอบข้อ 26–30 */
export function alevelDemoKey(setNo: number): string[] {
  const out: string[] = [];
  for (let n = 1; n <= 25; n++) out.push(String(((n * 3 + setNo) % 5) + 1));
  for (let n = 26; n <= 30; n++) out.push(String(((setNo * 37 + n * 53) % 900) / (n % 2 ? 1 : 4)));
  return out;
}

function demoItems(setNo: number): DemoItem[] {
  const errs = Object.keys(DEMO_ERRORS);
  return alevelDemoKey(setNo).map((answer, i) => {
    const n = i + 1, g = DEMO_GROUPS[(n + setNo) % DEMO_GROUPS.length], g2 = DEMO_GROUPS[(n * 2 + setNo) % DEMO_GROUPS.length];
    const e = errs[(n + setNo) % errs.length];
    const groups = [{ code: g.code, main: true }, ...(g2.code !== g.code && n % 3 === 0 ? [{ code: g2.code, main: false }] : [])];
    if (n <= 25) {
      const wrong = String((Number(answer) % 5) + 1);
      return { itemNo: n, kind: 'mcq5', answer, points: 3, groups, dist: { [wrong]: e }, wrong: [] };
    }
    return { itemNo: n, kind: 'numeric', answer, points: 5, groups, dist: {}, wrong: [{ v: Number(answer) + 1, e }] };
  });
}

const NUM = /^-?\d+(\.\d+)?$/;
const match = (it: DemoItem, a: string | null) =>
  a != null && (it.kind === 'mcq5' ? a === it.answer : NUM.test(a) && Math.abs(Number(a) - Number(it.answer)) < 1e-6);
function errorOf(it: DemoItem, a: string | null): AlevelItemError | null {
  if (a == null || match(it, a)) return null;
  const id = it.kind === 'mcq5' ? it.dist[a] : NUM.test(a) ? it.wrong.find((w) => Math.abs(Number(a) - w.v) < 1e-6)?.e : undefined;
  return id ? { errorId: id, label: DEMO_ERRORS[id]?.label ?? null, group: DEMO_ERRORS[id]?.group ?? null } : null;
}

/** ขั้นสาธิต: 3 ขั้นต่อข้อ (ข้อความสมมติ) เฉพาะชุด 1–4 */
const demoSteps = (setNo: number): AlevelItemSteps[] => (setNo > 4 ? [] : demoItems(setNo).map((it) => ({ setNo, itemNo: it.itemNo,
  steps: ['อ่านโจทย์และตั้งต้นให้ถูก', 'ใช้ทักษะหลักของข้อนี้', 'คำนวณหาคำตอบ'].map((t, i) => ({ label: `${t} (สาธิต)`,
    group: (it.groups[i === 1 ? 0 : it.groups.length - 1]).code })) })));

interface MemRound { seenAt: string | null; seenVia: 'link' | 'teacher' | null; releasedAt: string | null; payload: AlevelReportData | null; dataAt: string | null }
const newToken = () => {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};
// เวลาที่เพิ่มขึ้นเสมอ (กดติดกันในเสี้ยววินาทียังเรียงลำดับได้)
let lastNow = 0;
const nowIso = () => { lastNow = Math.max(Date.now(), lastNow + 1); return new Date(lastNow).toISOString(); };

interface MemLearner { id: string; name: string; seatNo: number | null; note: string | null; createdAt: string }

export class MemoryAlevel implements AlevelApi {
  private sets = [1, 2, 3, 4, 5, 6].map((n) => ({ code: `S0${n}`, setNo: n, bubbleCode: String(n),
    title: `ชุดสาธิต A-Level คณิตประยุกต์ 1 ชุดที่ ${n}${n === 6 ? ' (สำรอง)' : ''}`, items: demoItems(n) }));
  private learners: MemLearner[] = [];
  private results = new Map<string, AlevelResult>();   // `${learner}|${set}`
  private links = new Map<string, AlevelParentLink>(); // learner → ลิงก์ผู้ปกครอง
  private studentLinks = new Map<string, AlevelParentLink>(); // learner → ลิงก์นักเรียน
  private rounds = new Map<string, MemRound>(); // `${learner}|${round}`
  private stepMarks = new Map<string, { marks: StepMark[][]; doneAt: string | null; updatedAt: string }>(); // `${learner}|${set}`
  private seq = 0;

  constructor(private isAdmin: () => boolean, private withSteps = true) {}

  private stepsOf(setNo: number) { return this.withSteps ? demoSteps(setNo) : []; }

  private need() { if (!this.isAdmin()) throw new Error('ห้อง A-Level ใช้ได้เฉพาะผู้ดูแลระบบ'); }
  private learner(id: string) {
    this.need();
    const l = this.learners.find((x) => x.id === id);
    if (!l) throw new Error('ไม่พบผู้เรียน');
    return l;
  }
  private summary(s: (typeof this.sets)[number]): AlevelSetSummary {
    return { code: s.code, setNo: s.setNo, title: s.title, bubbleCode: s.bubbleCode, itemCount: s.items.length,
      maxScore: s.items.reduce((a, i) => a + i.points, 0) };
  }

  async catalog(): Promise<AlevelCatalog> {
    this.need();
    return { rules: { ...DEFAULT_RULES }, groups: DEMO_GROUPS.map((g) => ({ ...g })), sets: this.sets.map((s) => this.summary(s)) };
  }

  /** ลิงก์สมมติ: P1 มีการ์ดปูพื้นด้วย · D1 ยังไม่มีการ์ด */
  async cardList(): Promise<AlevelCardLink[]> {
    this.need();
    const url = (c: string, k: string) => `https://drive.google.com/file/d/demo-${c}-${k}/view`;
    return DEMO_GROUPS.flatMap((g) => {
      const card = (code: string, name: string): AlevelCardLink => ({ code, group: g.code, name, strand: g.strand,
        studentUrl: code === 'D1' ? null : url(code, 'student'), keyUrl: code === 'D1' ? null : url(code, 'key') });
      return [...(g.code === 'P1' ? [card('P1-0', 'ปูพื้นการนับ (สาธิต)')] : []), card(g.code, g.name)];
    });
  }

  async learnerList(): Promise<AlevelLearner[]> {
    this.need();
    return [...this.learners].sort((a, b) => (a.seatNo ?? 999) - (b.seatNo ?? 999) || a.createdAt.localeCompare(b.createdAt)).map((l) => ({
      ...l, results: [...this.results.entries()].filter(([k]) => k.startsWith(`${l.id}|`)).map(([, r]) => r)
        .sort((a, b) => a.setNo - b.setNo).map((r) => ({ setCode: r.setCode, setNo: r.setNo, score: r.score, scannedAt: r.scannedAt })),
    }));
  }

  async learnerSave(id: string | null, name: string, seatNo: number | null, note: string | null) {
    this.need();
    if (!name?.trim()) throw new Error('กรุณาใส่ชื่อผู้เรียน');
    if (seatNo != null && (seatNo < 1 || seatNo > 99)) throw new Error('เลขที่ต้องอยู่ระหว่าง 1–99');
    if (seatNo != null && this.learners.some((l) => l.seatNo === seatNo && l.id !== id)) throw new Error(`เลขที่ ${seatNo} มีผู้เรียนคนอื่นใช้แล้ว`);
    const v = { name: name.trim(), seatNo, note: note?.trim() || null };
    if (id) { Object.assign(this.learner(id), v); return id; }
    const nid = `al-${++this.seq}`;
    this.learners.push({ id: nid, createdAt: new Date(Date.now() + this.seq).toISOString(), ...v });
    return nid;
  }

  async learnerDelete(id: string) {
    this.learner(id);
    this.learners = this.learners.filter((l) => l.id !== id);
    this.links.delete(id);
    this.studentLinks.delete(id);
    for (const k of [...this.rounds.keys()]) if (k.startsWith(`${id}|`)) this.rounds.delete(k);
    for (const k of [...this.results.keys()]) if (k.startsWith(`${id}|`)) { this.results.delete(k); this.stepMarks.delete(k); }
  }

  async submit(i: AlevelSubmitInput): Promise<AlevelSubmitResult> {
    this.learner(i.learnerId);
    const s = this.sets.find((x) => x.code === i.setCode);
    if (!s) throw new Error('ไม่พบชุด A-Level');
    if (i.answers.length !== s.items.length) throw new Error(`จำนวนคำตอบไม่ตรงกับจำนวนข้อ (${s.items.length} ข้อ)`);
    const k = `${i.learnerId}|${i.setCode}`;
    const old = this.results.get(k);
    if (old && !i.replace) return { status: 'duplicate', existing: { score: old.score, scannedAt: old.scannedAt } };
    const correct = s.items.map((it, n) => match(it, i.answers[n]));
    const errors = s.items.map((it, n) => errorOf(it, i.answers[n]));
    const score = s.items.reduce((a, it, n) => a + (correct[n] ? it.points : 0), 0);
    const setMismatch = i.bubbledSet !== s.bubbleCode;
    this.results.set(k, { setCode: s.code, setNo: s.setNo, answers: [...i.answers], correct, errors, score, bubbledSet: i.bubbledSet,
      setMismatch, seatRead: i.seatRead, remarks: [...i.remarks], scannedAt: nowIso() });
    return { status: old ? 'replaced' : 'saved', score, maxScore: this.summary(s).maxScore, correctCount: correct.filter(Boolean).length,
      itemCount: s.items.length, correct, errors, setMismatch };
  }

  async resultDelete(learnerId: string, setCode: string) {
    this.learner(learnerId);
    if (!this.results.delete(`${learnerId}|${setCode}`)) throw new Error('ไม่พบผลของชุดนี้');
    this.stepMarks.delete(`${learnerId}|${setCode}`);
  }

  // ---------- วิเคราะห์รายขั้น (เหมือน migration 0021) ----------
  private marksOf(id: string, maxSet: number, doneOnly: boolean) {
    return this.sets.filter((s) => s.setNo <= maxSet).flatMap((s) => {
      const m = this.stepMarks.get(`${id}|${s.code}`);
      return m && (m.doneAt || !doneOnly) ? [{ setNo: s.setNo, marks: structuredClone(m.marks), doneAt: m.doneAt }] : [];
    });
  }
  async stepsSave(learnerId: string, setCode: string, marks: StepMark[][], done: boolean) {
    this.learner(learnerId);
    const s = this.sets.find((x) => x.code === setCode);
    if (!s || !this.results.has(`${learnerId}|${setCode}`)) throw new Error('ต้องสแกนกระดาษคำตอบของชุดนี้ก่อน');
    const st = this.stepsOf(s.setNo);
    if (!st.length) throw new Error('ชุดนี้ยังไม่มีรายการขั้นให้วิเคราะห์');
    if (marks.length !== s.items.length) throw new Error(`ผลรายขั้นไม่ตรงกับจำนวนข้อ (${s.items.length} ข้อ)`);
    if (marks.some((m, i) => m.length !== st[i].steps.length)) throw new Error('จำนวนขั้นไม่ตรงกับที่กำหนดไว้');
    if (done && marks.every((m) => m.every((x) => x == null))) throw new Error('ยังไม่ได้ติ๊กขั้นใดเลย');
    const at = nowIso();
    this.stepMarks.set(`${learnerId}|${setCode}`, { marks: structuredClone(marks), doneAt: done ? at : null, updatedAt: at });
  }

  async report(learnerId: string): Promise<AlevelReportData> {
    const l = this.learner(learnerId);
    const c = await this.catalog();
    return {
      learner: { id: l.id, name: l.name, seatNo: l.seatNo, note: l.note }, rules: c.rules, groups: c.groups, sets: c.sets,
      items: this.sets.flatMap((s) => s.items.map((it) => ({ setCode: s.code, setNo: s.setNo, itemNo: it.itemNo, kind: it.kind,
        points: it.points, groups: it.groups.map((g) => ({ ...g })) }))),
      results: [...this.results.entries()].filter(([k]) => k.startsWith(`${learnerId}|`)).map(([, r]) => r).sort((a, b) => a.setNo - b.setNo),
      steps: this.sets.flatMap((s) => this.stepsOf(s.setNo)), marks: this.marksOf(learnerId, 9, false),
    };
  }

  async linkGet(learnerId: string) { this.learner(learnerId); return this.links.get(learnerId) ?? null; }
  async linkCreate(learnerId: string) {
    this.learner(learnerId);
    const link = { token: newToken(), createdAt: nowIso() };
    this.links.set(learnerId, link);
    return link;
  }
  async linkRevoke(learnerId: string) { this.learner(learnerId); this.links.delete(learnerId); }

  // ---------- เฟส 5 (เหมือน migration 0020) ----------
  private resultsOf(id: string) {
    return [...this.results.entries()].filter(([k]) => k.startsWith(`${id}|`)).map(([, r]) => r);
  }
  private readyRound(id: string): number | null {
    // ชุดที่มีขั้นกำหนดไว้ ต้องวิเคราะห์ครบก่อนจึงพร้อมรายงาน
    const have = new Set(this.resultsOf(id).filter((r) => !this.stepsOf(r.setNo).length || this.stepMarks.get(`${id}|${r.setCode}`)?.doneAt).map((r) => r.setNo));
    let ready: number | null = null;
    for (const r of [1, 2, 3]) if (Array.from({ length: roundMaxSet(r) }, (_, i) => i + 1).every((n) => have.has(n))) ready = r;
    return ready;
  }
  private dataAt(id: string, maxSet: number) {
    const ts = this.resultsOf(id).filter((r) => r.setNo <= maxSet)
      .flatMap((r) => [r.scannedAt, this.stepMarks.get(`${id}|${r.setCode}`)?.updatedAt ?? r.scannedAt]).sort();
    return ts.length ? ts[ts.length - 1] : null;
  }
  /** ข้อมูลที่ออกนอกระบบ: ชุด/ข้อ 1–5 · ผลชุด 1..maxSet · ไม่มีคำตอบจริง/รหัสความผิดพลาด/ชื่อความผิดพลาด */
  private payload(l: MemLearner, maxSet: number): AlevelReportData {
    const sets = this.sets.filter((s) => s.setNo <= 5);
    return {
      learner: { id: '', name: l.name, seatNo: null, note: null }, rules: { ...DEFAULT_RULES }, groups: DEMO_GROUPS.map((g) => ({ ...g })),
      sets: sets.map((s) => ({ ...this.summary(s), title: `ชุดที่ ${s.setNo}` })),
      items: sets.flatMap((s) => s.items.map((it) => ({ setCode: s.code, setNo: s.setNo, itemNo: it.itemNo, kind: 'mcq5' as const,
        points: it.points, groups: it.groups.map((g) => ({ ...g })) }))),
      results: this.resultsOf(l.id).filter((r) => r.setNo <= Math.min(maxSet, 5))
        .sort((a, b) => a.setNo - b.setNo).map((r) => ({ setCode: r.setCode, setNo: r.setNo, answers: r.answers.map((a) => (a == null ? null : '')),
          correct: [...r.correct], errors: r.errors.map((e) => (e?.group ? { errorId: '', label: null, group: e.group } : null)), score: r.score,
          bubbledSet: null, setMismatch: false, seatRead: null, remarks: [], scannedAt: r.scannedAt })),
      steps: sets.flatMap((s) => this.stepsOf(s.setNo)), marks: this.marksOf(l.id, Math.min(maxSet, 5), true),
    };
  }
  private round(id: string, r: number) {
    const k = `${id}|${r}`;
    if (!this.rounds.has(k)) this.rounds.set(k, { seenAt: null, seenVia: null, releasedAt: null, payload: null, dataAt: null });
    return this.rounds.get(k)!;
  }
  private needReady(id: string, r: number, msg = 'รอบนี้ยังสอบไม่ครบ') {
    if (!REPORT_ROUNDS[r]) throw new Error('รอบรายงานไม่ถูกต้อง');
    if ((this.readyRound(id) ?? 0) < r) throw new Error(msg);
  }

  async sendState(learnerId: string): Promise<AlevelSendState> {
    this.learner(learnerId);
    const ready = this.readyRound(learnerId);
    const rounds: AlevelRoundState[] = [1, 2, 3].map((r) => {
      const x = this.rounds.get(`${learnerId}|${r}`);
      return { round: r, ready: ready != null && r <= ready, seenAt: x?.seenAt ?? null, seenVia: x?.seenVia ?? null,
        releasedAt: x?.releasedAt ?? null, changed: !!x?.releasedAt && x.dataAt !== this.dataAt(learnerId, roundMaxSet(r)) };
    });
    return { studentLink: this.studentLinks.get(learnerId) ?? null, parentLink: this.links.get(learnerId) ?? null, readyRound: ready, rounds };
  }
  async studentLinkCreate(learnerId: string) {
    this.learner(learnerId);
    const link = { token: newToken(), createdAt: nowIso() };
    this.studentLinks.set(learnerId, link);
    return link;
  }
  async studentLinkRevoke(learnerId: string) { this.learner(learnerId); this.studentLinks.delete(learnerId); }
  async markSeen(learnerId: string, round: number) {
    this.learner(learnerId);
    this.needReady(learnerId, round);
    const x = this.round(learnerId, round);
    if (!x.seenAt) { x.seenAt = nowIso(); x.seenVia = 'teacher'; }
  }
  async release(learnerId: string, round: number) {
    const l = this.learner(learnerId);
    this.needReady(learnerId, round);
    const x = this.rounds.get(`${learnerId}|${round}`);
    if (!x?.seenAt) throw new Error('นักเรียนยังไม่ได้ดูรายงานรอบนี้');
    x.payload = this.payload(l, roundMaxSet(round));
    x.dataAt = this.dataAt(learnerId, roundMaxSet(round));
    x.releasedAt = nowIso();
  }
  async unrelease(learnerId: string, round: number) {
    this.learner(learnerId);
    const x = this.rounds.get(`${learnerId}|${round}`);
    if (x) { x.releasedAt = null; x.payload = null; x.dataAt = null; }
  }

  private byToken(map: Map<string, AlevelParentLink>, token: string) {
    if (!PARENT_TOKEN.test(token)) throw new Error('ลิงก์รายงานไม่ถูกต้อง');
    const id = [...map.entries()].find(([, k]) => k.token === token)?.[0];
    const l = id && this.learners.find((x) => x.id === id);
    if (!l) throw new Error('ลิงก์รายงานนี้ใช้ไม่ได้แล้ว');
    return l;
  }
  /** ไม่ต้องเป็นผู้ดูแล — รอบล่าสุดที่สอบครบ */
  async studentReport(token: string): Promise<AlevelStudentReport> {
    const l = this.byToken(this.studentLinks, token);
    const r = this.readyRound(l.id);
    return { learnerName: l.name, phone: null, data: this.payload(l, r ? roundMaxSet(r) : 0), round: r,
      seenAt: r ? this.rounds.get(`${l.id}|${r}`)?.seenAt ?? null : null };
  }
  async studentAck(token: string, round: number) {
    const l = this.byToken(this.studentLinks, token);
    if (!REPORT_ROUNDS[round] || (this.readyRound(l.id) ?? 0) < round) throw new Error('ยังไม่มีรายงานรอบนี้');
    const x = this.round(l.id, round);
    if (!x.seenAt) { x.seenAt = nowIso(); x.seenVia = 'link'; }
    return x.seenAt;
  }
  /** ไม่ต้องเป็นผู้ดูแล — เหมือน alevel_parent_report (0020): ฉบับที่ครูยืนยันรอบล่าสุดเท่านั้น */
  async parentReport(token: string): Promise<AlevelParentReport> {
    const l = this.byToken(this.links, token);
    const r = [3, 2, 1].find((n) => this.rounds.get(`${l.id}|${n}`)?.releasedAt) ?? null;
    const x = r ? this.rounds.get(`${l.id}|${r}`)! : null;
    const data = x?.payload ? structuredClone(x.payload) : this.payload(l, 0);
    data.learner = { ...data.learner, name: l.name };
    return { learnerName: l.name, phone: null, data, round: r, releasedAt: x?.releasedAt ?? null };
  }
}
