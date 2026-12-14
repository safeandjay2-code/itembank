// หน้าครูรายผู้เรียน A-Level (เฟส 3): ภาพรวม + การ์ดทักษะ 37 ใบ อยู่ที่ AlevelTeacherView · หน้านี้เพิ่มรายข้อและการลบผลสแกน
import { useCallback, useEffect, useState } from 'react';
import { repo } from '../../data';
import { href } from '../../ui/router';
import { Icon } from '../onet/Icon';
import { answerText } from './analyze';
import { scoreText } from './scanFlow';
import { AlevelTeacherView } from './AlevelTeacherView';
import type { AlevelParentLink, AlevelReportData } from './types';
import '../onet/onet.css';
import './alevel.css';

export function AlevelReportPage({ id }: { id: string }) {
  const [data, setData] = useState<AlevelReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => repo.alevel.report(id).then(setData, (e) => setError((e as Error).message)), [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="error" role="alert">{error} · <a href={href('/alevel')}>กลับห้อง A-Level</a></div>;
  if (!data) return <p className="sub">กำลังโหลด…</p>;
  return (
    <>
      <div className="crumb"><a href={href('/alevel')}>ห้อง A-Level</a> › {data.learner.name}</div>
      <div className="page-head">
        <div>
          <h1>{data.learner.name}</h1>
          <p className="sub">{data.learner.seatNo ? `เลขที่ ${data.learner.seatNo} · ` : ''}{data.learner.note ?? 'A-Level คณิตศาสตร์ประยุกต์ 1'}</p>
        </div>
        <a className="btn icon-btn" href={href('/alevel/scan')}><Icon name="camera" /> สแกนเพิ่ม</a>
      </div>

      <AlevelTeacherView data={data} />

      <ParentLinkBox learnerId={id} />

      {data.results.map((r) => {
        const s = data.sets.find((x) => x.code === r.setCode)!;
        return (
          <details key={r.setCode} className="card" style={{ marginBottom: 12 }} data-testid={`alevel-items-${r.setCode}`}>
            <summary><b>รายข้อ ชุดที่ {r.setNo}</b> · {scoreText(r.score)}/{scoreText(s.maxScore)} คะแนน · ถูก {r.correct.filter(Boolean).length}/{r.correct.length} ข้อ
              {r.setMismatch && <span className="warn-text"> · ระบายรหัสชุดไม่ตรง</span>}</summary>
            {r.remarks.length > 0 && <p className="warn-text">{r.remarks.map((m) => m.message).join(' · ')}</p>}
            <div className="table-wrap">
              <table className="onet-items">
                <thead><tr><th>ข้อ</th><th>คำตอบ</th><th>ผล</th><th>ความผิดพลาดที่พบ</th></tr></thead>
                <tbody>
                  {r.correct.map((ok, k) => (
                    <tr key={k}>
                      <td>{k + 1}</td>
                      <td>{answerText(r.answers[k])}</td>
                      <td className={ok ? 'ok-text' : 'warn-text'}>{ok ? '✓' : r.answers[k] == null ? 'ไม่ตอบ' : '✗'}</td>
                      <td className="muted">{r.errors[k] ? `${r.errors[k]!.label ?? r.errors[k]!.errorId}${r.errors[k]!.group ? ` (${r.errors[k]!.group})` : ''}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn ghost" onClick={async () => {
              if (!confirm(`ลบผลชุดที่ ${r.setNo} ของ ${data.learner.name}? (สแกนใหม่ได้)`)) return;
              try { await repo.alevel.resultDelete(id, r.setCode); await load(); } catch (e) { setError((e as Error).message); }
            }}><Icon name="trash" size={15} /> ลบผลชุดนี้</button>
          </details>
        );
      })}
    </>
  );
}

/** ลิงก์รายงานผู้ปกครองของผู้เรียนคนนี้ (เฟส 4) — สร้าง/เปิดดู/คัดลอก/ต่ออายุ/ยกเลิก · ระบบไม่ส่งลิงก์ให้ใครเอง */
export function ParentLinkBox({ learnerId }: { learnerId: string }) {
  const [link, setLink] = useState<AlevelParentLink | null | undefined>(undefined);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { repo.alevel.linkGet(learnerId).then(setLink, (e) => setMsg((e as Error).message)); }, [learnerId]);
  const url = link ? `${window.location.origin}${window.location.pathname}${href(`/r/${link.token}`)}` : '';
  const run = async (f: () => Promise<void>) => { setBusy(true); setMsg(null); try { await f(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };

  return (
    <section className="card" style={{ marginBottom: 12 }} data-testid="alevel-parent-link">
      <h3 style={{ marginTop: 0 }}>ลิงก์รายงานผู้ปกครอง</h3>
      <p className="sub" style={{ marginTop: 0 }}>ลิงก์เฉพาะผู้เรียนคนนี้ เปิดได้โดยไม่ต้องล็อกอิน แสดงชุดที่ 1–5 เท่านั้น (ไม่มีชุดที่ 6 และไม่มีเฉลย)</p>
      {link === undefined && !msg && <p className="sub">กำลังโหลด…</p>}
      {link === null && (
        <button className="btn" disabled={busy} onClick={() => run(async () => setLink(await repo.alevel.linkCreate(learnerId)))}>สร้างลิงก์</button>
      )}
      {link && (
        <>
          <div className="al-link"><input readOnly value={url} aria-label="ลิงก์รายงานผู้ปกครอง" onFocus={(e) => e.currentTarget.select()} /></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <a className="btn" href={url} target="_blank" rel="noreferrer">เปิดดูหน้ารายงาน</a>
            <button className="btn ghost" onClick={() => run(async () => { await navigator.clipboard.writeText(url); setMsg('คัดลอกลิงก์แล้ว'); })}>คัดลอกลิงก์</button>
            <button className="btn ghost" disabled={busy} onClick={() => {
              if (!confirm('ต่ออายุลิงก์? ลิงก์เดิมจะใช้ไม่ได้ทันที')) return;
              run(async () => setLink(await repo.alevel.linkCreate(learnerId)));
            }}>ต่ออายุลิงก์</button>
            <button className="btn ghost" disabled={busy} onClick={() => {
              if (!confirm('ยกเลิกลิงก์? ผู้ที่มีลิงก์เดิมจะเปิดรายงานไม่ได้อีก')) return;
              run(async () => { await repo.alevel.linkRevoke(learnerId); setLink(null); });
            }}>ยกเลิกลิงก์</button>
          </div>
        </>
      )}
      <p className="sub" style={{ marginBottom: 0 }}>ระบบยังไม่ส่งลิงก์ให้ใคร · ขั้นส่งให้นักเรียนดูก่อน แล้วครูกดยืนยันทุกครั้งก่อนส่งผู้ปกครอง จะทำในเฟส 5</p>
      {msg && <p className="sub" role="status">{msg}</p>}
    </section>
  );
}
