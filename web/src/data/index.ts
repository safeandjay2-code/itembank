import type { Repo } from './repo';
import { MemoryRepo } from './memoryRepo';
import { SupabaseRepo } from './supabaseRepo';
import { onetSheetFor } from '../modules/print/onetSheets';
import { getOnetTemplate, on1AllBubbles } from '../modules/print/onetTemplate';
import { alevelSheetSvg } from '../modules/print/alevelSheetSvg';
import { alAsOnet, getAlevelTemplate } from '../modules/print/alevelTemplate';
import { alevelDemoKey } from './alevelMemory';

// เลือกแหล่งข้อมูลจากค่าตั้งใน .env  (VITE_DATA_MODE=memory สำหรับโหมดสาธิต/ทดสอบ)
function createRepo(): Repo {
  const env = import.meta.env;
  if (env.VITE_DATA_MODE === 'memory' || !env.VITE_SUPABASE_URL) return new MemoryRepo();
  return new SupabaseRepo(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY ?? '');
}

export const repo: Repo = createRepo();

// โหมดสาธิต: เครื่องมือให้ชุดทดสอบหน้าเว็บจำลองเวลาผ่านไป และใส่ผลตรวจโดยไม่ต้องถ่ายภาพ (ไม่มีในเว็บจริง)
if (repo instanceof MemoryRepo && typeof window !== 'undefined') {
  const mem = repo;
  (window as any).__itembankDemo = {
    ageExam: (id: string, days: number) => mem.debugAgeExam(id, days),
    addStats: (itemCode: string, rounds: Array<{ n: number; nCorrect: number; r: number | null; gradeId?: string }>) => mem.debugAddStats(itemCode, rounds),
    onetSubmit: (i: any) => mem.onet.submit(i),
    getExam: (id: string) => mem.getExam(id),
    saveScan: (examId: string, seatNo: number, setNo: number, answers: Array<number | null | 'multi'>, ambiguous: number[] = []) =>
      mem.saveScan({ examId, seatNo, setNo, answers: answers as any, ambiguous, source: 'manual', replace: true }),
    /** กระดาษคำตอบ O-NET (ค่าเริ่ม ON1 · version 2 = ON2) + ตำแหน่งวง (มม.) ให้ชุดทดสอบฝนและถ่ายภาพจำลอง */
    onetSheet: (setCode: string, version = 1) => {
      const t = getOnetTemplate(version);
      return { svg: onetSheetFor(version, setCode),
        paper: t.paper, bubbles: on1AllBubbles(t).map((b) => ({ key: b.key, x: b.p.x, y: b.p.y, r: b.r })) };
    },
    /** กระดาษคำตอบ A-Level (AL1) + ตำแหน่งวง (มม.) + เฉลยสาธิตของชุด ให้ชุดทดสอบฝนและถ่ายภาพจำลอง */
    alevelSheet: (setNo: number) => {
      const t = getAlevelTemplate(1);
      return { svg: alevelSheetSvg(t, { setCode: `S0${setNo}`, subtitle: 'ทดสอบ' }), paper: t.paper,
        bubbles: on1AllBubbles(alAsOnet(t)).map((b) => ({ key: b.key, x: b.p.x, y: b.p.y, r: b.r })),
        key: alevelDemoKey(setNo).map(String) };
    },
  };
}
