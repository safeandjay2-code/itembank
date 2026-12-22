// ชนิดข้อมูลห้อง A-Level — ตรงกับผลของ RPC alevel_* ใน migration 0018
// เฉลยและตัวลวงไม่เคยมาถึงเครื่องครู: alevel_submit ตรวจบนเซิร์ฟเวอร์ แล้วคืนผลรายข้อ + รหัสความผิดพลาด
import type { AlevelRemark } from '../scan/alevelGrade';
import type { CardRules, ItemSkillMap, SkillGroup } from './cards';

export interface AlevelSetSummary {
  code: string;        // 'S01'
  setNo: number;
  title: string;
  bubbleCode: string;  // '1'
  itemCount: number;
  maxScore: number;
}

export interface AlevelCatalog {
  rules: CardRules;
  groups: SkillGroup[];
  sets: AlevelSetSummary[];
}

export interface AlevelLearner {
  id: string;
  name: string;
  seatNo: number | null;
  note: string | null;
  createdAt: string;
  results: Array<{ setCode: string; setNo: number; score: number; scannedAt: string }>;
}

export interface AlevelItemError { errorId: string; label: string | null; group: string | null }

export interface AlevelSubmitInput {
  learnerId: string;
  setCode: string;
  answers: Array<string | null>;
  bubbledSet: string | null;
  seatRead: number | null;
  remarks: AlevelRemark[];
  replace?: boolean;
}

export type AlevelSubmitResult =
  | { status: 'saved' | 'replaced'; score: number; maxScore: number; correctCount: number; itemCount: number;
      correct: boolean[]; errors: Array<AlevelItemError | null>; setMismatch: boolean }
  | { status: 'duplicate'; existing: { score: number; scannedAt: string } };

export interface AlevelResult {
  setCode: string;
  setNo: number;
  answers: Array<string | null>;
  correct: boolean[];
  errors: Array<AlevelItemError | null>;
  score: number;
  bubbledSet: string | null;
  setMismatch: boolean;
  seatRead: number | null;
  remarks: AlevelRemark[];
  scannedAt: string;
}

export interface AlevelItemInfo extends ItemSkillMap { setCode: string; kind: 'mcq5' | 'numeric' }

/** ผลรายขั้น: ok ทำได้ · fix ไม่ได้ (ต้องทบทวน) · slip คำนวณพลาด · null ยังไม่รู้ */
export type StepMark = 'ok' | 'fix' | 'slip' | null;
export interface AlevelItemSteps { setNo: number; itemNo: number; steps: Array<{ label: string; group: string }> }
/** marks[ข้อ-1][ขั้น-1] · doneAt = ครูกดว่าวิเคราะห์ครบแล้ว (null = ร่าง ยังไม่ใช้คิดระดับ) */
export interface AlevelSetMarks { setNo: number; marks: StepMark[][]; doneAt: string | null }

export interface AlevelReportData {
  learner: { id: string; name: string; seatNo: number | null; note: string | null };
  rules: CardRules;
  groups: SkillGroup[];
  sets: AlevelSetSummary[];
  items: AlevelItemInfo[];
  results: AlevelResult[];
  /** ขั้นที่ต้องทำได้รายข้อ (migration 0021) — ชุดที่ยังไม่มีขั้นจะไม่อยู่ในนี้ */
  steps?: AlevelItemSteps[];
  marks?: AlevelSetMarks[];
}

/** ลิงก์รายงานผู้ปกครองรายคน (เฟส 4) · ต่ออายุ = ได้รหัสใหม่และลิงก์เดิมใช้ไม่ได้ทันที */
export interface AlevelParentLink { token: string; createdAt: string }

/** ข้อมูลหน้าผู้ปกครอง (alevel_parent_report) — มีเฉพาะชุด 1–5 · ไม่มีเฉลย ตัวลวง คำตอบที่ระบาย หรือรหัสผู้เรียน
 *  data ใช้รูปแบบเดียวกับรายงานครูเพื่อคิดระดับด้วยตัวคำนวณเดียวกัน (answers มีแค่ "ตอบแล้ว"/null · errors มีแค่กลุ่มทักษะ) */
export interface AlevelParentReport {
  learnerName: string;
  phone: string | null;
  data: AlevelReportData;
  /** เฟส 5: รอบที่ครูยืนยัน (1 = หลังชุด 1–2 · 2 = หลังชุด 3–4 · 3 = หลังชุด 5) · null = ยังไม่ยืนยันสักรอบ (ไม่มีผล) */
  round?: number | null;
  releasedAt?: string | null;
}

/** หน้านักเรียน (เฟส 5): รอบล่าสุดที่สอบครบ · seenAt = กดรับทราบรอบนี้แล้วเมื่อไร */
export interface AlevelStudentReport extends AlevelParentReport { round: number | null; seenAt: string | null }

/** รอบรายงานตามแผนคอร์ส (ชุดที่ 6 ไม่อยู่ในรอบใด) */
export const REPORT_ROUNDS: Record<number, number[]> = { 1: [1, 2], 2: [3, 4], 3: [5] };
export const roundMaxSet = (r: number) => Math.max(...(REPORT_ROUNDS[r] ?? [0]));

export interface AlevelRoundState {
  round: number;
  /** สอบครบทุกชุดถึงชุดสุดท้ายของรอบแล้ว */
  ready: boolean;
  seenAt: string | null;
  /** link = นักเรียนกดรับทราบเอง · teacher = ครูบันทึกว่าดูด้วยกันแล้ว */
  seenVia: 'link' | 'teacher' | null;
  releasedAt: string | null;
  /** ผลสแกนเปลี่ยนหลังครูยืนยัน — ผู้ปกครองยังเห็นฉบับเดิม */
  changed: boolean;
}

export interface AlevelSendState {
  studentLink: AlevelParentLink | null;
  parentLink: AlevelParentLink | null;
  readyRound: number | null;
  rounds: AlevelRoundState[];
}

/** ลิงก์การ์ดทักษะ (ไฟล์อยู่ใน Drive ของครู) — เฉพาะผู้ดูแล · การ์ดปูพื้นมีรหัสต่างจาก group เช่น A1-0 */
export interface AlevelCardLink { code: string; group: string; name: string; strand: string; studentUrl: string | null; keyUrl: string | null }

export const PARENT_TOKEN = /^[0-9a-f]{64}$/;

export interface AlevelApi {
  catalog(): Promise<AlevelCatalog>;
  cardList(): Promise<AlevelCardLink[]>;
  learnerList(): Promise<AlevelLearner[]>;
  /** id null = เพิ่มใหม่ · คืน id */
  learnerSave(id: string | null, name: string, seatNo: number | null, note: string | null): Promise<string>;
  learnerDelete(id: string): Promise<void>;
  submit(i: AlevelSubmitInput): Promise<AlevelSubmitResult>;
  resultDelete(learnerId: string, setCode: string): Promise<void>;
  report(learnerId: string): Promise<AlevelReportData>;
  /** บันทึกผลรายขั้น · done = วิเคราะห์ชุดนี้ครบแล้ว (false = ร่าง) */
  stepsSave(learnerId: string, setCode: string, marks: StepMark[][], done: boolean): Promise<void>;
  /** ลิงก์รายงานผู้ปกครองของผู้เรียน (null = ยังไม่สร้าง) — เฉพาะผู้ดูแล */
  linkGet(learnerId: string): Promise<AlevelParentLink | null>;
  linkCreate(learnerId: string): Promise<AlevelParentLink>;
  linkRevoke(learnerId: string): Promise<void>;
  /** เปิดรายงานด้วยรหัสในลิงก์ — ไม่ต้องล็อกอิน */
  parentReport(token: string): Promise<AlevelParentReport>;
  // ---- เฟส 5 ขั้นส่งรายงาน: นักเรียนเห็นก่อน → ครูยืนยันทุกรอบ → ผู้ปกครองเห็นฉบับที่ยืนยัน (ระบบไม่ส่งข้อความให้ใคร) ----
  sendState(learnerId: string): Promise<AlevelSendState>;
  studentLinkCreate(learnerId: string): Promise<AlevelParentLink>;
  studentLinkRevoke(learnerId: string): Promise<void>;
  /** ครูบันทึกว่านักเรียนดูรายงานรอบนี้กับครูแล้ว */
  markSeen(learnerId: string, round: number): Promise<void>;
  /** ครูยืนยันส่งรอบนี้ให้ผู้ปกครอง (ต้องสอบครบและนักเรียนเห็นแล้ว) · กดซ้ำ = ยืนยันฉบับล่าสุด */
  release(learnerId: string, round: number): Promise<void>;
  unrelease(learnerId: string, round: number): Promise<void>;
  /** เปิดด้วยลิงก์นักเรียน — ไม่ต้องล็อกอิน */
  studentReport(token: string): Promise<AlevelStudentReport>;
  studentAck(token: string, round: number): Promise<string>;
}

/** แอปที่หน้าส่งรายงาน/หน้านักเรียน/หน้าผู้ปกครองใช้ (ส่งตัวจำลองเข้าไปในหน้าตัวอย่างได้) */
export type AlevelSendApi = Pick<AlevelApi, 'linkCreate' | 'linkRevoke' | 'parentReport' | 'sendState' | 'studentLinkCreate'
  | 'studentLinkRevoke' | 'markSeen' | 'release' | 'unrelease' | 'studentReport' | 'studentAck'>;
