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

export interface AlevelReportData {
  learner: { id: string; name: string; seatNo: number | null; note: string | null };
  rules: CardRules;
  groups: SkillGroup[];
  sets: AlevelSetSummary[];
  items: AlevelItemInfo[];
  results: AlevelResult[];
}

/** ลิงก์รายงานผู้ปกครองรายคน (เฟส 4) · ต่ออายุ = ได้รหัสใหม่และลิงก์เดิมใช้ไม่ได้ทันที */
export interface AlevelParentLink { token: string; createdAt: string }

/** ข้อมูลหน้าผู้ปกครอง (alevel_parent_report) — มีเฉพาะชุด 1–5 · ไม่มีเฉลย ตัวลวง คำตอบที่ระบาย หรือรหัสผู้เรียน
 *  data ใช้รูปแบบเดียวกับรายงานครูเพื่อคิดระดับด้วยตัวคำนวณเดียวกัน (answers มีแค่ "ตอบแล้ว"/null · errors มีแค่กลุ่มทักษะ) */
export interface AlevelParentReport { learnerName: string; phone: string | null; data: AlevelReportData }

export const PARENT_TOKEN = /^[0-9a-f]{64}$/;

export interface AlevelApi {
  catalog(): Promise<AlevelCatalog>;
  learnerList(): Promise<AlevelLearner[]>;
  /** id null = เพิ่มใหม่ · คืน id */
  learnerSave(id: string | null, name: string, seatNo: number | null, note: string | null): Promise<string>;
  learnerDelete(id: string): Promise<void>;
  submit(i: AlevelSubmitInput): Promise<AlevelSubmitResult>;
  resultDelete(learnerId: string, setCode: string): Promise<void>;
  report(learnerId: string): Promise<AlevelReportData>;
  /** ลิงก์รายงานผู้ปกครองของผู้เรียน (null = ยังไม่สร้าง) — เฉพาะผู้ดูแล */
  linkGet(learnerId: string): Promise<AlevelParentLink | null>;
  linkCreate(learnerId: string): Promise<AlevelParentLink>;
  linkRevoke(learnerId: string): Promise<void>;
  /** เปิดรายงานด้วยรหัสในลิงก์ — ไม่ต้องล็อกอิน */
  parentReport(token: string): Promise<AlevelParentReport>;
}
