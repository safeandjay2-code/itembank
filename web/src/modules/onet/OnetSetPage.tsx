// หน้าชุดติว O-NET: ดาวน์โหลดไฟล์ · เปิดสไลด์เฉลยในแอป · พิมพ์กระดาษคำตอบ · รายการข้อ (ตัวชี้วัด/แม่แบบ)
// ชุดที่ล็อก: เห็นหัวข้อของแต่ละข้อ แต่ไม่มีไฟล์/วิธีคิด/กับดัก (เซิร์ฟเวอร์ไม่ส่งมา)
import { useEffect, useMemo, useRef, useState } from 'react';
import { repo } from '../../data';
import { href, navigate, type Route } from '../../ui/router';
import { onetSheetFor } from '../print/onetSheets';
import { ONET_CURRENT_TEMPLATE, ONET_NEW_TEMPLATE } from '../print/onetTemplate';
import { download } from '../analysis/ReportPage';
import { Icon } from './Icon';
import { LockPanel, OnetCredit, SetTag, useOnetCatalog } from './OnetHomePage';
import { ReportButton } from './ReportButton';
import { ONET_FILES, type OnetFileKind, type OnetSetDetail } from './types';
import thai400 from '@fontsource/sarabun/files/sarabun-thai-400-normal.woff2?url';
import thai700 from '@fontsource/sarabun/files/sarabun-thai-700-normal.woff2?url';
import latin400 from '@fontsource/sarabun/files/sarabun-latin-400-normal.woff2?url';
import latin700 from '@fontsource/sarabun/files/sarabun-latin-700-normal.woff2?url';
import './onet.css';

function useSet(code: string) {
  const [set, setSet] = useState<OnetSetDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { repo.onet.setDetail(code).then(setSet, (e) => setError((e as Error).message)); }, [code]);
  return { set, error };
}

export function OnetSetPage({ code, email }: { code: string; email: string | null }) {
  const { set, error } = useSet(code);
  const { cat } = useOnetCatalog();
  const [busy, setBusy] = useState<OnetFileKind | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function get(kind: OnetFileKind) {
    if (!set) return;
    setBusy(kind); setMsg(null);
    try {
      const b = await repo.onet.file(code, kind);
      if (!b) setMsg(`ยังไม่มีไฟล์${ONET_FILES[kind].label} — ผู้ดูแลยังไม่ได้อัปโหลด`);
      else download(b, ONET_FILES[kind].download(set.setNo), b.type);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(null); }
  }

  if (error) return <div className="error" role="alert">{error}</div>;
  if (!set) return <p className="sub">กำลังโหลด…</p>;
  return (
    <>
      <div className="crumb"><a href={href('/onet')}>ห้อง O-NET</a> › ชุดที่ {set.setNo}</div>
      <div className="page-head">
        <div>
          <h1>ชุดที่ {set.setNo} <SetTag isFree={set.isFree} usable={set.usable} isTrial={set.isTrial} /></h1>
          <p className="sub" data-testid="set-meta">{set.title} · {set.items.length} ข้อ · รหัสชุดข้อสอบ {set.bubbleCode}</p>
        </div>
      </div>
      {set.usable ? (
        <div className="card">
          <div className="onet-actions" data-testid="set-actions">
            <button className="btn" onClick={() => get('exam')} disabled={!!busy}><Icon name="download" />{busy === 'exam' ? 'กำลังโหลด…' : ONET_FILES.exam.label}</button>
            <a className="btn" href={href(`/onet/sets/${code}/sheet`)}><Icon name="print" />พิมพ์กระดาษคำตอบ</a>
            <a className="btn ghost icon-btn" href={href(`/onet/sets/${code}/sheet`, { form: 'new' })}><Icon name="print" />กระดาษแบบใหม่ 2569</a>
            <a className="btn ghost icon-btn" href={href(`/onet/sets/${code}/slides`)}><Icon name="play" />เปิดสไลด์เฉลย</a>
            <button className="btn ghost icon-btn" onClick={() => get('key')} disabled={!!busy}><Icon name="download" />{busy === 'key' ? 'กำลังโหลด…' : ONET_FILES.key.label}</button>
            <a className="btn ghost icon-btn" href={href('/onet/rooms')}><Icon name="camera" />สแกน</a>
          </div>
          {msg && <div className="error" role="alert">{msg}</div>}
          <p className="hint" style={{ marginTop: 4 }}>ข้อสอบใน PDF มีกระดาษคำตอบหน้าสุดท้ายอยู่แล้ว · กระดาษคำตอบ A4 ทุกแผ่นของชุดเดียวกันเหมือนกัน ถ่ายเอกสารได้ (ย่อ A5 ก็สแกนได้)</p>
          {set.isTrial && <p className="hint trial-note" style={{ padding: '6px 10px', borderRadius: 6 }} data-testid="set-trial-note"><Icon name="alert" size={14} /> ชุดนี้เป็น<b>ฉบับทดลอง</b> อยู่ระหว่างตรวจทาน — พบโจทย์หรือเฉลยผิด กด "แจ้งข้อผิด" ที่ข้อนั้นได้เลย</p>}
          <div><ReportButton code={code} itemNo={null} /></div>
        </div>
      ) : cat && <LockPanel cat={cat} email={email} />}

      <h2 style={{ marginTop: 20 }}>เนื้อหาแต่ละข้อ</h2>
      <div className="table-wrap">
        <table className="onet-items" data-testid="set-items">
          <thead><tr><th>ข้อ</th><th>ตัวชี้วัด</th><th>แม่แบบ</th><th className="num">คะแนน</th><th>ควรเน้น</th>{set.usable && <th>วิธีคิด / กับดัก</th>}{set.usable && <th></th>}</tr></thead>
          <tbody>
            {set.items.map((i) => (
              <tr key={i.itemNo}>
                <td>{i.itemNo}{i.kind === 'numeric3' ? <span className="muted"> (ระบาย)</span> : ''}</td>
                <td>{i.indicatorCode}</td>
                <td>{i.topic}</td>
                <td className="num">{i.points}</td>
                <td>{i.focus ?? <span className="muted">–</span>}</td>
                {set.usable && <td>{i.solution}{i.traps && <div className="muted">กับดัก: {i.traps}</div>}</td>}
                {set.usable && <td style={{ minWidth: 110 }}><ReportButton code={code} itemNo={i.itemNo} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <OnetCredit />
    </>
  );
}

/** สไลด์เฉลยในแอป (HTML จาก Storage) — เปิดใน iframe ที่รันสคริปต์ได้แต่แยกจากเว็บหลัก */
export function OnetSlidesPage({ code }: { code: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    repo.onet.file(code, 'slides').then(
      async (b) => (b ? setHtml(await b.text()) : setError('ยังไม่มีสไลด์เฉลยของชุดนี้ — ผู้ดูแลยังไม่ได้อัปโหลด')),
      (e) => setError((e as Error).message));
  }, [code]);
  return (
    <>
      <div className="crumb"><a href={href('/onet')}>ห้อง O-NET</a> › <a href={href(`/onet/sets/${code}`)}>ชุดที่ {Number(code.slice(1))}</a> › สไลด์เฉลย</div>
      <div className="page-head">
        <h1 style={{ margin: '0 0 8px' }}>สไลด์เฉลย ชุดที่ {Number(code.slice(1))}</h1>
        {html && <button className="btn" onClick={() => frame.current?.requestFullscreen?.()}><Icon name="play" /> เต็มจอ</button>}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {!html && !error && <p className="sub">กำลังโหลด…</p>}
      {html && <iframe ref={frame} className="slides-frame" title="สไลด์เฉลย" sandbox="allow-scripts" srcDoc={html} allowFullScreen data-testid="slides-frame" />}
    </>
  );
}

export const FONT_CSS = [[thai400, 400, 'U+0E01-0E5B, U+200C-200D, U+25CC'], [thai700, 700, 'U+0E01-0E5B, U+200C-200D, U+25CC'],
  [latin400, 400, 'U+0000-00FF, U+2000-206F, U+2190-22FF, U+2460-24FF'], [latin700, 700, 'U+0000-00FF, U+2000-206F, U+2190-22FF, U+2460-24FF']]
  .map(([src, w, range]) => `@font-face{font-family:'OnetSarabun';src:url(${src}) format('woff2');font-weight:${w};unicode-range:${range};}`)
  .join('') + `.sheet-print svg, .sheet-print svg text { font-family: 'OnetSarabun', sans-serif !important; }`;

/** พิมพ์กระดาษคำตอบจากในเบราว์เซอร์ (ไม่มีเฉลย — ทุกชุดพิมพ์ได้) · ค่าเริ่มต้น = แบบเดิม ON1 · ?form=new = แบบใหม่ ON2 */
export function OnetSheetPage({ code, route }: { code: string; route: Route }) {
  const isNew = route.params.get('form') === 'new';
  const pick = (form?: string) => navigate(`/onet/sets/${code}/sheet`, { form }, true);
  const no = Number(code.slice(1));
  const svg = useMemo(() => onetSheetFor(isNew ? ONET_NEW_TEMPLATE : ONET_CURRENT_TEMPLATE, code), [code, isNew]);
  return (
    <>
      <style>{FONT_CSS}</style>
      <div className="no-print">
        <div className="crumb"><a href={href('/onet')}>ห้อง O-NET</a> › <a href={href(`/onet/sets/${code}`)}>ชุดที่ {no}</a> › กระดาษคำตอบ</div>
        <div className="page-head">
          <div>
            <h1>กระดาษคำตอบ ชุดที่ {no}</h1>
            <p className="sub">A4 แนวตั้ง 1 แผ่นต่อคน · พิมพ์ 1 แผ่นแล้วถ่ายเอกสาร · ตั้งค่าพิมพ์ "ขอบ: ไม่มี" และ "ขนาดจริง 100%"</p>
          </div>
          <button className="btn" onClick={() => window.print()}><Icon name="print" /> พิมพ์</button>
        </div>
        <div className="tabs" role="group" aria-label="แบบกระดาษคำตอบ">
          <button aria-pressed={!isNew} onClick={() => pick()}>แบบเดิม</button>
          <button aria-pressed={isNew} onClick={() => pick('new')}>แบบใหม่ 2569</button>
        </div>
        {isNew && <div className="onet-tip" data-testid="onet-new-tip"><Icon name="alert" /><span>แบบใหม่ให้นักเรียนระบาย<b>เลขที่นั่งสอบ 8 หลัก</b> — พิมพ์ใบเซ็นชื่อหรือป้ายติดโต๊ะก่อนสอบที่ <a href={href('/onet/rooms')}>ห้องของฉัน</a> › เลขที่นั่งสอบ</span></div>}
      </div>
      <div className="sheet-print" data-testid="onet-sheet" dangerouslySetInnerHTML={{ __html: svg }} />
    </>
  );
}
