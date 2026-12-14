// ห้อง A-Level ในโหมดสาธิต (หน่วยความจำ) — เลียนแบบ RPC alevel_* ของ migration 0018
// ชุดสาธิตใช้ "เฉลยปลอม" และกลุ่มทักษะสมมติ — repo เป็นสาธารณะ ห้ามใส่เฉลย/ตัวลวงของชุดจริงที่นี่
import { DEFAULT_RULES, type SkillGroup } from '../modules/alevel/cards';
import type {
  AlevelApi, AlevelCatalog, AlevelItemError, AlevelLearner, AlevelParentLink, AlevelParentReport, AlevelReportData, AlevelResult, AlevelSetSummary, AlevelSubmitInput,
  AlevelSubmitResult,
} from '../modules/alevel/types';
import { PARENT_TOKEN } from '../modules/alevel/types';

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

interface MemLearner { id: string; name: string; seatNo: number | null; note: string | null; createdAt: string }

export class MemoryAlevel implements AlevelApi {
  private sets = [1, 2, 3, 4, 5, 6].map((n) => ({ code: `S0${n}`, setNo: n, bubbleCode: String(n),
    title: `ชุดสาธิต A-Level คณิตประยุกต์ 1 ชุดที่ ${n}${n === 6 ? ' (สำรอง)' : ''}`, items: demoItems(n) }));
  private learners: MemLearner[] = [];
  private results = new Map<string, AlevelResult>();   // `${learner}|${set}`
  private links = new Map<string, AlevelParentLink>(); // learner → ลิงก์ผู้ปกครอง
  private seq = 0;

  constructor(private isAdmin: () => boolean) {}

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
    for (const k of [...this.results.keys()]) if (k.startsWith(`${id}|`)) this.results.delete(k);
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
      setMismatch, seatRead: i.seatRead, remarks: [...i.remarks], scannedAt: new Date().toISOString() });
    return { status: old ? 'replaced' : 'saved', score, maxScore: this.summary(s).maxScore, correctCount: correct.filter(Boolean).length,
      itemCount: s.items.length, correct, errors, setMismatch };
  }

  async resultDelete(learnerId: string, setCode: string) {
    this.learner(learnerId);
    if (!this.results.delete(`${learnerId}|${setCode}`)) throw new Error('ไม่พบผลของชุดนี้');
  }

  async report(learnerId: string): Promise<AlevelReportData> {
    const l = this.learner(learnerId);
    const c = await this.catalog();
    return {
      learner: { id: l.id, name: l.name, seatNo: l.seatNo, note: l.note }, rules: c.rules, groups: c.groups, sets: c.sets,
      items: this.sets.flatMap((s) => s.items.map((it) => ({ setCode: s.code, setNo: s.setNo, itemNo: it.itemNo, kind: it.kind,
        points: it.points, groups: it.groups.map((g) => ({ ...g })) }))),
      results: [...this.results.entries()].filter(([k]) => k.startsWith(`${learnerId}|`)).map(([, r]) => r).sort((a, b) => a.setNo - b.setNo),
    };
  }

  async linkGet(learnerId: string) { this.learner(learnerId); return this.links.get(learnerId) ?? null; }
  async linkCreate(learnerId: string) {
    this.learner(learnerId);
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    const link = { token: [...b].map((x) => x.toString(16).padStart(2, '0')).join(''), createdAt: new Date().toISOString() };
    this.links.set(learnerId, link);
    return link;
  }
  async linkRevoke(learnerId: string) { this.learner(learnerId); this.links.delete(learnerId); }

  /** ไม่ต้องเป็นผู้ดูแล — เหมือน alevel_parent_report: ชุด 1–5 เท่านั้น ไม่มีคำตอบจริง/รหัสความผิดพลาด/ชื่อความผิดพลาด */
  async parentReport(token: string): Promise<AlevelParentReport> {
    if (!PARENT_TOKEN.test(token)) throw new Error('ลิงก์รายงานไม่ถูกต้อง');
    const id = [...this.links.entries()].find(([, k]) => k.token === token)?.[0];
    const l = id && this.learners.find((x) => x.id === id);
    if (!l) throw new Error('ลิงก์รายงานนี้ใช้ไม่ได้แล้ว');
    const sets = this.sets.filter((s) => s.setNo <= 5);
    return {
      learnerName: l.name, phone: null,
      data: {
        learner: { id: '', name: l.name, seatNo: null, note: null }, rules: { ...DEFAULT_RULES }, groups: DEMO_GROUPS.map((g) => ({ ...g })),
        sets: sets.map((s) => ({ ...this.summary(s), title: `ชุดที่ ${s.setNo}` })),
        items: sets.flatMap((s) => s.items.map((it) => ({ setCode: s.code, setNo: s.setNo, itemNo: it.itemNo, kind: 'mcq5' as const,
          points: it.points, groups: it.groups.map((g) => ({ ...g })) }))),
        results: [...this.results.entries()].filter(([k]) => k.startsWith(`${l.id}|`)).map(([, r]) => r).filter((r) => r.setNo <= 5)
          .sort((a, b) => a.setNo - b.setNo).map((r) => ({ setCode: r.setCode, setNo: r.setNo, answers: r.answers.map((a) => (a == null ? null : '')),
            correct: [...r.correct], errors: r.errors.map((e) => (e?.group ? { errorId: '', label: null, group: e.group } : null)), score: r.score,
            bubbledSet: null, setMismatch: false, seatRead: null, remarks: [], scannedAt: r.scannedAt })),
      },
    };
  }
}
