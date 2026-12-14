// ชั้นเข้าถึงข้อมูล (Repository) — หน้าจอทุกหน้าคุยกับ interface นี้เท่านั้น
// เปลี่ยนผู้ให้บริการฐานข้อมูลได้โดยเขียน implementation ใหม่ ไม่ต้องแก้หน้าจอ (SPEC §3.1, §3.10)
import type {
  BankExport, CognitiveLevel, CoverageCell, DifficultyLevel, ExamCreateInput, ExamDetail, ExamSummary, Grade, ImportReport,
  Indicator, ItemDetail, ItemFilter, ItemPage, ItemStatus, PoolItem, Profile, SaveItemInput, ScanAnswer, ScanResponse, ScanSaveInput,
  ScanSaveResult, Settings, ClosedSummary, ClassroomCloseSummary, ClassroomCreateInput, ClassroomDetail, ClassroomSummary, ClassroomUpdateInput, GbColumnKind, ExamLink,
  GbOverrideReason, GbSheet,
} from '../core/types';
import type { BankHealth, CalibrationRun, ItemCalibrationInfo } from '../modules/calibration/calibrate';
import type { OnetApi } from '../modules/onet/types';
import type { AlevelApi } from '../modules/alevel/types';

export interface AuthState {
  signedIn: boolean;
  email: string | null;
}

export interface Repo {
  readonly mode: 'supabase' | 'memory';
  /** ห้อง O-NET (SPEC-ONET) — RPC onet_* + ไฟล์ชุดติว */
  readonly onet: OnetApi;
  /** ห้อง A-Level (ติวรายคน · เฉพาะผู้ดูแล) — RPC alevel_* (migration 0018) */
  readonly alevel: AlevelApi;
  getAuth(): Promise<AuthState>;
  onAuthChange(cb: (s: AuthState) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  /** ล็อกอินด้วยบัญชี Google (เปลี่ยนหน้าไป Google แล้วกลับมา) */
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;

  getProfile(): Promise<Profile | null>;
  getGrades(): Promise<Grade[]>;
  getIndicators(subjectId: string): Promise<Indicator[]>;
  getDifficultyLevels(): Promise<DifficultyLevel[]>;
  getCoverage(subjectId: string): Promise<CoverageCell[]>;
  getSettings(): Promise<Settings>;

  // ---------- คลังข้อสอบ (เฟส 2) ----------
  getCognitiveLevels(): Promise<CognitiveLevel[]>;
  /** ค้นหาข้อ เรียงตาม ชั้น → ลำดับตัวชี้วัด → ความยาก → รหัสข้อ */
  listItems(subjectId: string, filter: ItemFilter): Promise<ItemPage>;
  getItem(id: string): Promise<ItemDetail | null>;
  /** บันทึกข้อ คืนค่า id ของข้อ (กฎเวอร์ชัน/สถานะบังคับที่ฐานข้อมูล) */
  saveItem(input: SaveItemInput): Promise<string>;
  setItemStatus(id: string, status: ItemStatus, note?: string): Promise<void>;
  deleteItem(id: string): Promise<void>;
  exportBank(subjectId: string, includeSamples: boolean): Promise<BankExport>;
  importBank(data: unknown, dryRun: boolean): Promise<ImportReport>;

  // ---------- ประกอบชุดข้อสอบ (เฟส 3) ----------
  /** ข้อพร้อมใช้ (ตรวจแล้ว/ใช้งาน) แบบข้อมูลย่อ ไม่มีโจทย์ — ใช้เลือกข้อและสลับในหน้าเว็บ */
  getAssemblyPool(subjectId: string): Promise<PoolItem[]>;
  /** บันทึกชุดข้อสอบ (ฐานข้อมูลตรวจกฎ §6 ซ้ำทั้งหมด) คืนค่า id ของชุด · มี link = ผูกห้อง/ประเภทการสอบในคำสั่งเดียว (ผิดข้อใดไม่สร้างเลย) */
  createExam(input: ExamCreateInput): Promise<string>;
  /** รายการชุดข้อสอบ (ก่อนคืนผล ชุดที่ครบกำหนดหมดอายุจะถูกปิดอัตโนมัติ — SPEC §10) */
  listExams(subjectId: string): Promise<ExamSummary[]>;
  getExam(id: string): Promise<ExamDetail | null>;
  /** ลบชุดที่ยังไม่เริ่มสอบและยังไม่มีคำตอบ */
  deleteExam(id: string): Promise<void>;

  // ---------- เอกสารพิมพ์ (เฟส 4) ----------
  /** แก้ชื่อแบบทดสอบและเวลาสอบ (หัวกระดาษ) */
  updateExamMeta(id: string, title: string, durationMin: number): Promise<void>;

  // ---------- ตรวจด้วยกล้อง (เฟส 5) ----------
  /** บันทึกผลตรวจ 1 แผ่น (คะแนน + remark แจกผิดชุด คำนวณที่ฐานข้อมูล) — เลขที่ซ้ำไม่เขียนทับถ้าไม่สั่ง replace */
  saveScan(input: ScanSaveInput): Promise<ScanSaveResult>;
  /** ครูยืนยัน/แก้คำตอบ หรือเปลี่ยนชุดที่ใช้ตรวจ → remark ของเลขที่นี้ถือว่าแก้แล้ว */
  reviewScan(examId: string, seatNo: number, setNo: number, answers: ScanAnswer[]): Promise<ScanResponse>;
  deleteScan(examId: string, seatNo: number): Promise<void>;
  listScans(examId: string): Promise<ScanResponse[]>;

  // ---------- วิเคราะห์และปิดชุด (เฟส 6) ----------
  /** ปิดชุด: รวมสถิติรายข้อเข้าคลัง แล้วลบข้อมูลรายเลขที่ทั้งหมด (ย้อนกลับไม่ได้) */
  closeExam(id: string): Promise<ClosedSummary>;

  // ---------- ปรับความยากและสุขภาพคลัง (เฟส 7) ----------
  /** สรุปสุขภาพคลัง: ช่องขาด ข้อต้องแก้ การย้ายระดับล่าสุด ความครบของสถิติ */
  getBankHealth(subjectId: string): Promise<BankHealth>;
  /** สั่งปรับความยาก (ไม่ระบุ = ทั้งคลัง) — ปกติระบบปรับเองทุกครั้งที่ปิดชุด */
  runCalibration(itemIds?: string[]): Promise<CalibrationRun>;
  /** สถิติรายรอบ ผลตัดสิน และประวัติการย้ายของข้อ */
  getItemCalibration(id: string): Promise<ItemCalibrationInfo | null>;
  /** ผลการปรับความยากที่เกิดจากการปิดชุดนี้ (null = ยังไม่ปิด/ไม่มีสถิติ) */
  getExamCalibration(examId: string): Promise<CalibrationRun | null>;

  // ---------- One Stop: ห้องเรียน/เทอม และช่องคะแนน (เฟส 2 · ฟังก์ชัน gb_* ใน migration 0011) ----------
  /** ห้องของผู้ใช้ (เปิดอยู่ก่อน แล้วเรียงปีการศึกษา/ภาคเรียนใหม่ → เก่า) */
  listClassrooms(): Promise<ClassroomSummary[]>;
  getClassroom(id: string): Promise<ClassroomDetail | null>;
  /** สร้างห้อง + ช่องปลายภาค + ช่องตัวชี้วัดตามลำดับที่ส่ง คืนค่า id ของห้อง */
  createClassroom(input: ClassroomCreateInput): Promise<string>;
  updateClassroom(id: string, input: ClassroomUpdateInput): Promise<void>;
  /** ลบห้อง (ห้องที่เปิดอยู่และมีคะแนนจากการสอบแล้ว ลบไม่ได้ ต้องปิดเทอมก่อน) */
  deleteClassroom(id: string): Promise<void>;
  /** เปลี่ยนห้อง/ประเภทการสอบ/สอบซ่อมของชุด (ได้เฉพาะชุดที่ยังไม่มีผลตรวจ) — One Stop เฟส 3 */
  linkExam(examId: string, link: ExamLink): Promise<void>;
  /** เพิ่มช่องต่อท้าย (ตัวชี้วัด หรือช่องอื่น) คืนค่า id ของช่อง */
  addColumn(classroomId: string, kind: Exclude<GbColumnKind, 'final'>, indicatorId: string | null, label: string | null, maxScore: number | null): Promise<number>;
  /** แก้คะแนนเต็ม (null = ยังไม่ตั้ง) และชื่อช่อง (เฉพาะช่องอื่น) */
  updateColumn(columnId: number, maxScore: number | null, label?: string | null): Promise<void>;
  /** เรียงช่องตามแผนการสอน — ต้องส่ง id ทุกช่องที่ไม่ใช่ปลายภาคครบ */
  reorderColumns(classroomId: string, columnIds: number[]): Promise<void>;
  /** ลบช่อง (ปลายภาคลบไม่ได้) — คะแนนจริงจากการสอบไม่หาย แต่คะแนนที่ปรับของช่องนี้หาย */
  deleteColumn(columnId: number): Promise<void>;

  // ---------- One Stop เฟส 4: สมุดคะแนน (gb_sheet / gb_override_set / gb_retake_choose) ----------
  /** สมุดคะแนนทั้งห้อง: คะแนนจริง/ปรับ/ลงชีท รายเลขที่ × ช่อง + คะแนนรายชุด (ห้องที่ปิดเทอมแล้วดูได้ แต่ไม่มีข้อมูลรายเลขที่) */
  getGradebook(classroomId: string): Promise<GbSheet>;
  /** ปรับคะแนน (ปรับให้ผ่าน / แก้เอง) — คะแนนจริงยังเก็บอยู่ · score = null คือยกเลิกการปรับ */
  setOverride(columnId: number, seatNo: number, score: number | null, reason: GbOverrideReason): Promise<void>;
  /** ครูเลือกครั้งที่นับของสอบซ่อม (ใช้เมื่อวิธีนับ = ครูเลือกเอง) · chosenExamId = null คือยกเลิก */
  chooseRetake(rootExamId: string, seatNo: number, chosenExamId: string | null): Promise<void>;

  // ---------- One Stop เฟส 5: ปิดเทอม (gb_classroom_close) ----------
  /** ปิดเทอม: ปิดชุดที่ยังเปิด (สถิติเข้าคลัง) → ลบคะแนนรายเลขที่/คะแนนที่ปรับ/การเลือกสอบซ่อมทั้งหมดของห้อง
   *  เหลือค่ารวมระดับห้อง · ชุดที่ยังไม่มีใครสอบกลับเป็นชุดฝึก (ย้อนกลับไม่ได้) */
  closeClassroom(classroomId: string): Promise<ClassroomCloseSummary>;
}
