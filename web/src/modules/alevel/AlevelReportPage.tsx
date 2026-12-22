// หน้าครูรายผู้เรียน A-Level (เฟส 3): ภาพรวม + การ์ดทักษะ อยู่ที่ AlevelTeacherView · หน้านี้เพิ่มรายข้อและการลบผลสแกน
// เฟส 5: กล่องส่งรายงาน (นักเรียนเห็นก่อน → ครูยืนยันทุกรอบ → ผู้ปกครองเห็น)
import { useCallback, useEffect, useState } from 'react';
import { repo } from '../../data';
import { href } from '../../ui/router';
import { Icon } from '../onet/Icon';
import { answerText } from './analyze';
import { StepsBox } from './StepsBox';
import { scoreText } from './scanFlow';
import { AlevelTeacherView } from './AlevelTeacherView';
import { useCardLinks } from './cardLinks';
import { SendReportBox } from './sendFlow';
import type { AlevelReportData } from './types';
import '../onet/onet.css';
import './alevel.css';

export function AlevelReportPage({ id }: { id: string }) {
  const [data, setData] = useState<AlevelReportData | null>(null);
  const links = useCardLinks();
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

      <StepsBox data={data} />

      <AlevelTeacherView data={data} links={links} />

      <SendReportBox api={repo.alevel} learnerId={id} learnerName={data.learner.name}
        urlFor={(p) => `${window.location.origin}${window.location.pathname}${href(p)}`} />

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
