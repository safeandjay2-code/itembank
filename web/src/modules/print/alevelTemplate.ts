// แบบกระดาษคำตอบ A-Level คณิตศาสตร์ประยุกต์ 1 รุ่น AL1 — ตำแหน่งเป็นมิลลิเมตรจากมุมบนซ้ายของ A4 แนวตั้ง
// แหล่งความจริงเดียว: data/answer_sheet_template_al1.json
// โครงสร้าง JSON เหมือนแบบ ON1 ทุกช่อง จึงใช้ฟังก์ชันตำแหน่งชุดเดียวกับ onetTemplate ได้ (ปรนัย 5 ตัวเลือก · ตัวเลข 6 หลัก)
// ต่างกันที่ QR (ขึ้นต้น AL1:) และตอนที่ 2 มีจุดทศนิยมพิมพ์ไว้ (numeric.point_dx) — ไม่กระทบแบบกระดาษเดิม
import al1 from '../../../../data/answer_sheet_template_al1.json';
import type { OnetTemplate } from './onetTemplate';

export type AlevelTemplate = typeof al1;
const asOnet = (t: AlevelTemplate): OnetTemplate => t as unknown as OnetTemplate;

export const ALEVEL_TEMPLATES: Record<number, AlevelTemplate> = { 1: al1 };
export const ALEVEL_CURRENT_TEMPLATE = 1;

export function getAlevelTemplate(version: number): AlevelTemplate {
  const t = ALEVEL_TEMPLATES[version];
  if (!t) throw new Error(`ไม่รู้จักแบบกระดาษคำตอบ A-Level รุ่น ${version}`);
  return t;
}

/** มุมมองแบบ ON1 ของแบบ AL1 — ใช้กับ on1McqCenter / on1DigitCenter / on1AllBubbles ได้ตรง ๆ */
export const alAsOnet = asOnet;

export interface AlevelQrData { setCode: string; template: number }

const SET_CODE_RE = /^S\d{2}$/;

/** ข้อความใน QR ของแบบ AL1: `AL1:S01:1` — ไม่มีเลขที่ ไม่มีเฉลย */
export function alevelQrPayload(d: AlevelQrData): string {
  if (!SET_CODE_RE.test(d.setCode)) throw new Error(`รหัสชุด ${d.setCode} ต้องเป็นรูปแบบ S01`);
  if (!Number.isInteger(d.template) || d.template < 1) throw new Error('รุ่นแบบกระดาษไม่ถูกต้อง');
  return `AL1:${d.setCode}:${d.template}`;
}

export function parseAlevelQrPayload(s: string): AlevelQrData | null {
  const m = /^AL1:(S\d{2}):(\d+)$/.exec(s.trim());
  return m ? { setCode: m[1], template: Number(m[2]) } : null;
}

/** อ่านค่าคำตอบตอนที่ 2 จากตัวเลข 6 หลัก → ข้อความแบบเฉลยทางการ เช่น [0,0,4,6,1,0] → "46.1" */
export function alevelNumericValue(digits: number[], decimals = 2): string {
  const s = digits.join('');
  const n = Number(`${s.slice(0, s.length - decimals)}.${s.slice(s.length - decimals)}`);
  return String(n);
}
