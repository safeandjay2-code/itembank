// เฟส 5 ขั้นส่งรายงาน A-Level: นักเรียนเห็นก่อน → ครูยืนยันทุกรอบ → ผู้ปกครองเห็นฉบับที่ยืนยัน
//   ไฟล์นี้ไม่เรียก repo ตรง (รับ api เข้ามา) เพื่อใช้ได้ทั้งในแอปและในหน้าตัวอย่าง
//   ระบบไม่ส่งข้อความหรือลิงก์ให้ใคร: ปุ่ม "ส่งต่อ" เปิดหน้าต่างแชร์ของมือถือให้ครูเลือกส่งเอง
import { useCallback, useEffect, useState } from 'react';
import { ParentReportView } from './ParentReportView';
import type { AlevelParentLink, AlevelParentReport, AlevelRoundState, AlevelSendApi, AlevelSendState, AlevelStudentReport } from './types';
import './parent.css';
import './send.css';

export const ROUND_TITLE: Record<number, string> = { 1: 'หลังสอบชุดที่ 1–2', 2: 'หลังสอบชุดที่ 3–4', 3: 'หลังสอบชุดที่ 5' };

/** วันที่และเวลาแบบไทย เช่น 14 ธ.ค. 2569 เวลา 15:40 น. */
export const thaiDateTime = (iso: string | null) => {
  if (!iso) return '–';
  const d = new Date(iso);
  const date = d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
  const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' });
  return `${date} เวลา ${time} น.`;
};

// ---------------------------------------------------------------- หน้านักเรียน (#/s/<รหัส>)
export function StudentReportScreen({ api, token, mock }: { api: AlevelSendApi; token: string; mock?: boolean }) {
  const [report, setReport] = useState<AlevelStudentReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.studentReport(token).then(setReport, (e) => setError((e as Error).message)), [api, token]);
  useEffect(() => { load(); }, [load]);

  if (error && !report) return <div className="pr-page"><div className="pr-error" role="alert">{error}<br /><span className="pr-muted">กรุณาติดต่อครูวรวุฒิเพื่อขอลิงก์ใหม่</span></div></div>;
  if (!report) return <div className="pr-page"><p className="pr-loading">กำลังโหลดรายงาน…</p></div>;
  const r = report.round;
  const ack = async () => {
    if (r == null) return;
    setBusy(true); setError(null);
    try { await api.studentAck(token, r); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <ParentReportView report={report} mock={mock} audience="student" key={`${r}-${report.seenAt}`}
      before={r != null && !report.seenAt ? (
        <div className="sd-note" data-testid="student-ack-hint">รายงานฉบับนี้ให้นักเรียนอ่านก่อน เมื่ออ่านจบแล้ว กรุณากด <b>รับทราบรายงาน</b> ที่ท้ายหน้า</div>
      ) : undefined}
      after={r != null ? (
        <section className="sd-ack" data-testid="student-ack">
          {report.seenAt ? (
            <div className="sd-ack-done"><span className="sd-tick" aria-hidden="true">✓</span>
              <div><b>รับทราบรายงานแล้ว</b><br /><span className="pr-muted">{thaiDateTime(report.seenAt)}</span></div></div>
          ) : (
            <>
              <div className="sd-ack-title">รับทราบรายงาน{ROUND_TITLE[r]}</div>
              <p>ครูวรวุฒิจะส่งรายงานฉบับนี้ให้ผู้ปกครอง หลังจากนักเรียนรับทราบแล้ว</p>
              <button type="button" className="sd-ack-btn" disabled={busy} onClick={ack}>รับทราบรายงาน</button>
              {error && <p className="sd-err" role="alert">{error}</p>}
            </>
          )}
        </section>
      ) : undefined} />
  );
}

// ---------------------------------------------------------------- หน้าผู้ปกครอง (#/r/<รหัส>)
export function ParentReportScreen({ api, token, mock }: { api: AlevelSendApi; token: string; mock?: boolean }) {
  const [report, setReport] = useState<AlevelParentReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.parentReport(token).then(setReport, (e) => setError((e as Error).message)); }, [api, token]);
  if (error) return <div className="pr-page"><div className="pr-error" role="alert">{error}<br /><span className="pr-muted">กรุณาติดต่อครูวรวุฒิเพื่อขอลิงก์ใหม่</span></div></div>;
  if (!report) return <div className="pr-page"><p className="pr-loading">กำลังโหลดรายงาน…</p></div>;
  return <ParentReportView report={report} mock={mock} />;
}

// ---------------------------------------------------------------- กล่องส่งรายงานในหน้าครู
interface SendBoxProps {
  api: AlevelSendApi;
  learnerId: string;
  learnerName: string;
  /** สร้างลิงก์เต็มจากเส้นทาง เช่น '/s/<รหัส>' */
  urlFor: (path: string) => string;
  /** หน้าตัวอย่างใช้แทนการเปิดแท็บใหม่ */
  onOpen?: (kind: 'student' | 'parent', token: string) => void;
  /** เรียกเมื่อสถานะเปลี่ยน (หน้าตัวอย่างใช้รีเฟรชแท็บอื่น) */
  onChange?: () => void;
}

export function SendReportBox({ api, learnerId, learnerName, urlFor, onOpen, onChange }: SendBoxProps) {
  const [st, setSt] = useState<AlevelSendState | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.sendState(learnerId).then(setSt, (e) => setMsg((e as Error).message)), [api, learnerId]);
  useEffect(() => { load(); }, [load]);
  const run = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true); setMsg(null);
    try { await f(); await load(); onChange?.(); if (done) setMsg(done); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  if (!st) return <section className="card sd-box" data-testid="alevel-send"><h3>ส่งรายงาน</h3><p className="sub">{msg ?? 'กำลังโหลด…'}</p></section>;
  const released = [...st.rounds].reverse().find((r) => r.releasedAt);

  return (
    <section className="card sd-box" data-testid="alevel-send">
      <h3>ส่งรายงาน</h3>
      <p className="sub sd-flow">นักเรียนดูรายงานก่อน <span aria-hidden="true">→</span> ครูกดยืนยันทีละรอบ <span aria-hidden="true">→</span> ผู้ปกครองเห็นฉบับที่ครูยืนยัน
        <br />ระบบไม่ส่งข้อความให้ใคร ครูเป็นผู้ส่งลิงก์เอง</p>

      <h4><span className="sd-n">1</span> ลิงก์นักเรียน</h4>
      <p className="sub">นักเรียนเห็นรายงานรอบล่าสุดที่สอบครบ และกดรับทราบได้ในหน้านั้น</p>
      <LinkRow kind="student" link={st.studentLink} busy={busy} urlFor={urlFor} onOpen={onOpen}
        share={`รายงานผลการประเมินทักษะ A-Level ของ ${learnerName} (ฉบับนักเรียน)`}
        create={() => run(() => api.studentLinkCreate(learnerId))} revoke={() => run(() => api.studentLinkRevoke(learnerId))} setMsg={setMsg} />

      <h4><span className="sd-n">2</span> ยืนยันส่งทีละรอบ</h4>
      <div className="sd-rounds">
        {st.rounds.map((r) => (
          <RoundRow key={r.round} r={r} busy={busy}
            markSeen={() => {
              if (!confirm(`บันทึกว่า ${learnerName} ดูรายงาน${ROUND_TITLE[r.round]}กับครูแล้ว?`)) return;
              run(() => api.markSeen(learnerId, r.round));
            }}
            release={() => {
              if (!confirm(`ยืนยันให้ผู้ปกครองของ ${learnerName} เห็นรายงาน${ROUND_TITLE[r.round]}?\n\nหลังยืนยัน ผู้ปกครองที่เปิดลิงก์จะเห็นฉบับนี้ ระบบไม่ส่งข้อความให้ใคร ครูส่งลิงก์ให้ผู้ปกครองเอง`)) return;
              run(() => api.release(learnerId, r.round), `ยืนยันรายงาน${ROUND_TITLE[r.round]}แล้ว`);
            }}
            unrelease={() => {
              if (!confirm(`ยกเลิกการยืนยันรายงาน${ROUND_TITLE[r.round]}? ผู้ปกครองจะกลับไปเห็นฉบับที่ยืนยันก่อนหน้า (ถ้ามี)`)) return;
              run(() => api.unrelease(learnerId, r.round));
            }} />
        ))}
      </div>

      <h4><span className="sd-n">3</span> ลิงก์ผู้ปกครอง</h4>
      <p className="sub" data-testid="alevel-send-parent-sees">
        {released ? <>ผู้ปกครองจะเห็น: <b>รายงาน{ROUND_TITLE[released.round]}</b> (ยืนยันเมื่อ {thaiDateTime(released.releasedAt)})</>
          : <>ผู้ปกครองยังไม่เห็นผลใด ๆ จนกว่าครูจะยืนยันรอบแรก</>}
      </p>
      <LinkRow kind="parent" link={st.parentLink} busy={busy} urlFor={urlFor} onOpen={onOpen}
        share={`รายงานผลการประเมินทักษะ A-Level ของ ${learnerName}`}
        create={() => run(() => api.linkCreate(learnerId))} revoke={() => run(() => api.linkRevoke(learnerId))} setMsg={setMsg} />

      {msg && <p className="sub sd-msg" role="status">{msg}</p>}
    </section>
  );
}

function RoundRow({ r, busy, markSeen, release, unrelease }: { r: AlevelRoundState; busy: boolean; markSeen: () => void; release: () => void; unrelease: () => void }) {
  const state = !r.ready ? 'wait' : !r.seenAt ? 'seen' : !r.releasedAt ? 'confirm' : 'done';
  const pill = { wait: 'ยังสอบหรือวิเคราะห์ไม่ครบ', seen: 'รอนักเรียนดู', confirm: 'รอครูยืนยัน', done: 'ยืนยันแล้ว' }[state];
  return (
    <div className={`sd-round ${state}`} data-testid={`alevel-round-${r.round}`}>
      <div className="sd-round-head"><b>รายงาน{ROUND_TITLE[r.round]}</b><span className={`sd-pill ${state}`}>{pill}</span></div>
      {r.seenAt && <div className="sd-line">{r.seenVia === 'teacher' ? 'ครูบันทึกว่าดูกับนักเรียนแล้ว' : 'นักเรียนกดรับทราบแล้ว'} · {thaiDateTime(r.seenAt)}</div>}
      {r.releasedAt && <div className="sd-line">ครูยืนยันส่งผู้ปกครอง · {thaiDateTime(r.releasedAt)}</div>}
      {state === 'seen' && (
        <>
          <div className="sd-line muted">ให้นักเรียนเปิดลิงก์นักเรียนแล้วกดรับทราบ หรือถ้าดูรายงานด้วยกันในคาบแล้ว กดปุ่มด้านล่าง</div>
          <div className="sd-actions"><button className="btn ghost" disabled={busy} onClick={markSeen}>นักเรียนดูกับครูแล้ว</button></div>
        </>
      )}
      {state === 'confirm' && (
        <div className="sd-actions"><button className="btn" disabled={busy} onClick={release} data-testid={`alevel-release-${r.round}`}>ยืนยันส่งรอบนี้ให้ผู้ปกครอง</button></div>
      )}
      {state === 'done' && (
        <>
          {r.changed && <div className="sd-line warn-text">ผลของรอบนี้เปลี่ยนหลังยืนยัน ผู้ปกครองยังเห็นฉบับเดิม</div>}
          <div className="sd-actions">
            {r.changed && <button className="btn" disabled={busy} onClick={release}>ยืนยันฉบับล่าสุด</button>}
            <button className="btn ghost" disabled={busy} onClick={unrelease}>ยกเลิกการยืนยัน</button>
          </div>
        </>
      )}
    </div>
  );
}

function LinkRow({ kind, link, busy, urlFor, onOpen, share, create, revoke, setMsg }: {
  kind: 'student' | 'parent'; link: AlevelParentLink | null; busy: boolean; urlFor: (p: string) => string;
  onOpen?: (kind: 'student' | 'parent', token: string) => void; share: string;
  create: () => void; revoke: () => void; setMsg: (m: string | null) => void;
}) {
  const who = kind === 'student' ? 'นักเรียน' : 'ผู้ปกครอง';
  if (!link) return <div className="sd-actions"><button className="btn" disabled={busy} onClick={create} data-testid={`alevel-${kind}-create`}>สร้างลิงก์{who}</button></div>;
  const url = urlFor(`/${kind === 'student' ? 's' : 'r'}/${link.token}`);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  return (
    <>
      <div className="al-link"><input readOnly value={url} aria-label={`ลิงก์${who}`} onFocus={(e) => e.currentTarget.select()} /></div>
      <div className="sd-actions">
        {onOpen ? <button className="btn" onClick={() => onOpen(kind, link.token)}>เปิดดูหน้า{who}</button>
          : <a className="btn" href={url} target="_blank" rel="noreferrer">เปิดดูหน้า{who}</a>}
        <button className="btn ghost" onClick={async () => {
          try { await navigator.clipboard.writeText(url); setMsg(`คัดลอกลิงก์${who}แล้ว`); } catch { setMsg('คัดลอกไม่ได้ กรุณากดค้างที่ลิงก์เพื่อคัดลอก'); }
        }}>คัดลอก</button>
        {canShare && <button className="btn ghost" onClick={() => navigator.share({ title: share, text: share, url }).catch(() => undefined)}>ส่งต่อ…</button>}
        <button className="btn ghost" disabled={busy} onClick={() => { if (confirm(`ต่ออายุลิงก์${who}? ลิงก์เดิมจะใช้ไม่ได้ทันที`)) create(); }}>ต่ออายุ</button>
        <button className="btn ghost" disabled={busy} onClick={() => { if (confirm(`ยกเลิกลิงก์${who}? ผู้ที่มีลิงก์เดิมจะเปิดไม่ได้อีก`)) revoke(); }}>ยกเลิกลิงก์</button>
      </div>
    </>
  );
}
