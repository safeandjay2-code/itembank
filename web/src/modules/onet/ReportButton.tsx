import { useState } from 'react';
import { repo } from '../../data';
import { Icon } from './Icon';

/** ปุ่มแจ้งข้อผิด (รายข้อ หรือทั้งชุดเมื่อ itemNo = null) */
export function ReportButton({ code, itemNo }: { code: string | null; itemNo: number | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [err, setErr] = useState<string | null>(null);
  async function send() {
    setState('sending'); setErr(null);
    try { await repo.onet.feedbackSubmit(code, itemNo, text); setState('sent'); setText(''); setOpen(false); }
    catch (e) { setErr((e as Error).message); setState('idle'); }
  }
  const general = code === null;
  const key = general ? 'general' : (itemNo ?? 'set');
  const label = general ? 'ส่งความคิดเห็น / ข้อเสนอแนะ' : itemNo === null ? 'แจ้งข้อผิดของชุดนี้' : 'แจ้งข้อผิด';
  if (state === 'sent' && !open) return <span className="ok-text" data-testid={`report-sent-${key}`}><Icon name="check" size={14} /> ส่งแล้ว ขอบคุณครับ</span>;
  if (!open) return <button className="report-btn" onClick={() => setOpen(true)} data-testid={`report-${key}`}><Icon name="alert" size={13} /> {label}</button>;
  return (
    <div className="report-box">
      <textarea aria-label={general ? 'ความคิดเห็นหรือข้อเสนอแนะ' : `รายละเอียดข้อผิด${itemNo === null ? '' : ` ข้อ ${itemNo}`}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
        placeholder={general ? 'ใช้แล้วเป็นอย่างไร อยากให้เพิ่ม/แก้อะไร บอกได้เลยครับ' : itemNo === null ? 'เช่น ไฟล์ข้อสอบหน้า 3 พิมพ์ไม่ชัด' : `ข้อ ${itemNo} ผิดตรงไหน เช่น เฉลยควรเป็น 3 เพราะ…`} />
      {err && <div className="error" role="alert">{err}</div>}
      <div className="actions wrap" style={{ marginTop: 0 }}>
        <button className="btn" onClick={send} disabled={state === 'sending' || text.trim().length < 3}>{state === 'sending' ? 'กำลังส่ง…' : 'ส่ง'}</button>
        <button className="btn ghost" onClick={() => { setOpen(false); setErr(null); }}>ยกเลิก</button>
      </div>
    </div>
  );
}

