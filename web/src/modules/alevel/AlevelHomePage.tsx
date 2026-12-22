// ห้อง A-Level (ติวรายคน · เฉพาะผู้ดูแล): รายชื่อผู้เรียน + คะแนนรายชุด + ทางไปสแกน/รายงาน/พิมพ์กระดาษคำตอบ
import { useCallback, useEffect, useMemo, useState } from 'react';
import { repo } from '../../data';
import { href, navigate } from '../../ui/router';
import { getAlevelTemplate, ALEVEL_CURRENT_TEMPLATE } from '../print/alevelTemplate';
import { alevelSheetSvg } from '../print/alevelSheetSvg';
import { FONT_CSS } from '../onet/OnetSetPage';
import { Icon } from '../onet/Icon';
import { scoreText } from './scanFlow';
import type { AlevelLearner, AlevelSetSummary } from './types';
import '../onet/onet.css';
import './alevel.css';

export function AlevelHomePage() {
  const [learners, setLearners] = useState<AlevelLearner[] | null>(null);
  const [sets, setSets] = useState<AlevelSetSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<AlevelLearner | 'new' | null>(null);
  const load = useCallback(() => repo.alevel.learnerList().then(setLearners, (e) => setError((e as Error).message)), []);
  useEffect(() => {
    load();
    repo.alevel.catalog().then((c) => setSets(c.sets), (e) => setError((e as Error).message));
  }, [load]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ห้อง A-Level</h1>
          <p className="sub">A-Level คณิตศาสตร์ประยุกต์ 1 · ข้อสอบคู่ขนาน 6 ชุด · สแกนแล้วได้ระดับการ์ดทักษะและลำดับการพัฒนาทันที</p>
        </div>
        <div className="actions wrap">
          <a className="btn icon-btn" href={href('/alevel/scan')} data-testid="alevel-go-scan"><Icon name="camera" /> สแกนกระดาษคำตอบ</a>
          <a className="btn ghost icon-btn" href={href('/alevel/cards')} data-testid="alevel-go-cards"><Icon name="book" /> การ์ดทักษะ</a>
          <a className="btn ghost icon-btn" href={href('/alevel/sheets')}><Icon name="print" /> พิมพ์กระดาษคำตอบ</a>
        </div>
      </div>
      {error && <div className="error box" role="alert">{error}</div>}

      <section className="card" style={{ marginBottom: 12 }}>
        <div className="page-head" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}><Icon name="users" /> ผู้เรียน</h3>
          {edit === null && <button className="btn ghost icon-btn" onClick={() => setEdit('new')} data-testid="alevel-add"><Icon name="plus" /> เพิ่มผู้เรียน</button>}
        </div>
        {edit !== null && <LearnerForm key={edit === 'new' ? 'new' : edit.id} learner={edit === 'new' ? null : edit}
          onDone={async (saved) => { setEdit(null); if (saved) await load(); }} />}
        {!learners ? <p className="sub">กำลังโหลด…</p> : !learners.length ? (
          <p className="sub">ยังไม่มีผู้เรียน — เพิ่มชื่อและเลขที่ที่ผู้เรียนจะระบายบนกระดาษคำตอบ แล้วระบบจะจับคู่ผลสแกนให้เอง</p>
        ) : (
          <div className="table-wrap">
            <table className="onet-items" data-testid="alevel-learners">
              <thead><tr><th>เลขที่</th><th>ชื่อ</th><th>คะแนนรายชุด</th><th></th></tr></thead>
              <tbody>
                {learners.map((l) => (
                  <tr key={l.id}>
                    <td>{l.seatNo ?? '–'}</td>
                    <td><a href={href(`/alevel/learners/${l.id}`)}><b>{l.name}</b></a>{l.note && <div className="muted">{l.note}</div>}</td>
                    <td>
                      <div className="al-chips">
                        {sets.map((s) => {
                          const r = l.results.find((x) => x.setCode === s.code);
                          return <span key={s.code} className={`al-chip ${r ? '' : 'empty'}`} title={s.title}>
                            ชุด {s.setNo}: {r ? `${scoreText(r.score)}/${scoreText(s.maxScore)}` : '–'}</span>;
                        })}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <a className="btn ghost" href={href(`/alevel/learners/${l.id}`)}><Icon name="chart" size={15} /> รายงาน</a>{' '}
                      <button className="btn ghost" onClick={() => setEdit(l)} aria-label={`แก้ไข ${l.name}`}>แก้ไข</button>{' '}
                      <button className="btn ghost" aria-label={`ลบ ${l.name}`} onClick={async () => {
                        if (!confirm(`ลบ ${l.name} พร้อมผลสอบทุกชุด? ลบแล้วกู้คืนไม่ได้`)) return;
                        try { await repo.alevel.learnerDelete(l.id); await load(); } catch (e) { setError((e as Error).message); }
                      }}><Icon name="trash" size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="hint">เฉลยและตัวลวงอยู่บนเซิร์ฟเวอร์เท่านั้น · ภาพที่สแกนไม่ถูกบันทึก ส่งเฉพาะคำตอบที่อ่านได้</p>
    </>
  );
}

function LearnerForm({ learner, onDone }: { learner: AlevelLearner | null; onDone: (saved: boolean) => void }) {
  const [name, setName] = useState(learner?.name ?? '');
  const [seat, setSeat] = useState(learner?.seatNo ? String(learner.seatNo) : '');
  const [note, setNote] = useState(learner?.note ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setErr(null);
    try {
      await repo.alevel.learnerSave(learner?.id ?? null, name, seat ? Number(seat) : null, note || null);
      onDone(true);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="al-form">
        <label>ชื่อผู้เรียน<input value={name} onChange={(e) => setName(e.target.value)} autoFocus data-testid="alevel-name" /></label>
        <label>เลขที่บนกระดาษ<input inputMode="numeric" value={seat} onChange={(e) => setSeat(e.target.value.replace(/\D/g, '').slice(0, 2))} data-testid="alevel-seat" /></label>
        <label>หมายเหตุ<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ม.6 เป้าหมายเภสัช" /></label>
        <div className="actions">
          <button className="btn" disabled={busy || !name.trim()} onClick={save} data-testid="alevel-save">บันทึก</button>
          <button className="btn ghost" onClick={() => onDone(false)}>ยกเลิก</button>
        </div>
      </div>
      {err && <div className="error" role="alert">{err}</div>}
    </div>
  );
}

/** พิมพ์กระดาษคำตอบ AL1 ชุด 1–6 จากในเบราว์เซอร์ (ไม่มีเฉลย) */
export function AlevelSheetsPage({ code }: { code: string | null }) {
  const [sets, setSets] = useState<AlevelSetSummary[]>([]);
  useEffect(() => { repo.alevel.catalog().then((c) => setSets(c.sets), () => {}); }, []);
  const cur = code ?? 'S01';
  const no = Number(cur.slice(1));
  const svg = useMemo(() => alevelSheetSvg(getAlevelTemplate(ALEVEL_CURRENT_TEMPLATE),
    { setCode: cur, subtitle: `คณิตครูวรวุฒิ · ข้อสอบคู่ขนาน A-Level คณิตศาสตร์ประยุกต์ 1 · ชุดที่ ${no}` }), [cur, no]);
  return (
    <>
      <style>{FONT_CSS}</style>
      <div className="no-print">
        <div className="crumb"><a href={href('/alevel')}>ห้อง A-Level</a> › กระดาษคำตอบ</div>
        <div className="page-head">
          <div>
            <h1>กระดาษคำตอบ ชุดที่ {no}</h1>
            <p className="sub">A4 แนวตั้ง · QR บอกชุดให้เครื่องสแกน · ตั้งค่าพิมพ์ "ขอบ: ไม่มี" และ "ขนาดจริง 100%"</p>
          </div>
          <button className="btn" onClick={() => window.print()}><Icon name="print" /> พิมพ์</button>
        </div>
        <div className="tabs" role="group" aria-label="เลือกชุด">
          {(sets.length ? sets.map((s) => s.code) : ['S01', 'S02', 'S03', 'S04', 'S05', 'S06']).map((c) => (
            <button key={c} aria-pressed={c === cur} onClick={() => navigate(`/alevel/sheets/${c}`, undefined, true)}>ชุดที่ {Number(c.slice(1))}</button>
          ))}
        </div>
      </div>
      <div className="sheet-print" data-testid="alevel-sheet" dangerouslySetInnerHTML={{ __html: svg }} />
    </>
  );
}
