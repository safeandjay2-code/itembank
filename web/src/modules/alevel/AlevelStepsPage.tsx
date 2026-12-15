// หน้าวิเคราะห์รายขั้น: ครูเปิดรอยทดของนักเรียนคู่กับหน้านี้ แล้วแตะผลของแต่ละขั้น · บันทึกร่างให้เองทุกครั้งที่แตะ
import { useCallback, useEffect, useRef, useState } from 'react';
import { repo } from '../../data';
import { href, navigate } from '../../ui/router';
import { stepsOfSet } from './steps';
import type { AlevelReportData, StepMark } from './types';
import '../onet/onet.css';
import './alevel.css';

const CHOICES: Array<[Exclude<StepMark, null>, string]> = [['ok', 'ทำได้'], ['fix', 'ไม่ได้'], ['slip', 'เลขพลาด']];

export function AlevelStepsPage({ id, code }: { id: string; code: string }) {
  const [data, setData] = useState<AlevelReportData | null>(null);
  const [marks, setMarks] = useState<StepMark[][]>([]);
  const [done, setDone] = useState(false);
  const [state, setState] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<StepMark[][] | null>(null); // ร่างที่ยังไม่บันทึก

  const back = `/alevel/learners/${id}`;
  const setNo = data?.sets.find((s) => s.code === code)?.setNo ?? 0;
  const result = data?.results.find((r) => r.setCode === code);
  const items = data ? stepsOfSet(data, setNo) : [];

  useEffect(() => {
    repo.alevel.report(id).then((d) => {
      const no = d.sets.find((s) => s.code === code)?.setNo ?? 0;
      const st = stepsOfSet(d, no), old = d.marks?.find((m) => m.setNo === no);
      setMarks(st.map((it, i) => it.steps.map((_, k) => old?.marks[i]?.[k] ?? null)));
      setDone(!!old?.doneAt);
      setData(d);
    }, (e) => setError((e as Error).message));
  }, [id, code]);

  /** บันทึกทีละคำขอตามลำดับ ผลเก่าไม่ทับผลใหม่ */
  const save = useCallback((m: StepMark[][], fin: boolean) => {
    window.clearTimeout(timer.current);
    latest.current = null;
    setState('saving');
    const job = queue.current.catch(() => undefined).then(() => repo.alevel.stepsSave(id, code, m, fin));
    queue.current = job;
    return job.then(() => { setError(null); setState((s) => (s === 'saving' ? 'saved' : s)); return true; },
      (e) => { setError(`บันทึกไม่สำเร็จ: ${(e as Error).message}`); latest.current ??= m; setState('dirty'); return false; });
  }, [id, code]);
  // ออกจากหน้าโดยยังมีร่างค้าง → บันทึกก่อนออก
  useEffect(() => () => { window.clearTimeout(timer.current); if (latest.current) repo.alevel.stepsSave(id, code, latest.current, false).catch(() => undefined); }, [id, code]);

  function change(i: number, row: StepMark[]) {
    const next = marks.map((m, k) => (k === i ? row : m));
    setMarks(next);
    setDone(false);
    setState('dirty');
    latest.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(next, false), 700);
  }

  if (error && !data) return <div className="error" role="alert">{error} · <a href={href('/alevel')}>กลับห้อง A-Level</a></div>;
  if (!data) return <p className="sub">กำลังโหลด…</p>;
  if (!result || !items.length) return (
    <div className="card">{!result ? 'ต้องสแกนกระดาษคำตอบของชุดนี้ก่อน' : 'ชุดนี้ยังไม่มีรายการขั้นให้วิเคราะห์'} · <a href={href(back)}>กลับหน้ารายงาน</a></div>
  );
  const touched = marks.filter((m) => m.some((x) => x != null)).length;
  return (
    <>
      <div className="crumb"><a href={href('/alevel')}>ห้อง A-Level</a> › <a href={href(back)}>{data.learner.name}</a> › วิเคราะห์รายขั้น</div>
      <div className="page-head"><div><h1>วิเคราะห์รายขั้น ชุดที่ {setNo}</h1>
        <p className="sub">ดูรอยทดแล้วแตะผลของแต่ละขั้น · แตะซ้ำเพื่อล้าง · <b>ขั้นที่เว้นไว้ = ยังไม่รู้</b> ไม่นับว่าทำไม่ได้</p></div></div>
      <label className="st-filter"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> แสดงเฉพาะข้อที่ยังไม่ได้แตะ</label>
      {items.map((it, i) => {
        const ok = result.correct[it.itemNo - 1], row = marks[i];
        if (onlyOpen && row.some((x) => x != null)) return null;
        return (
          <section key={it.itemNo} className="card st-item" data-testid={`step-item-${it.itemNo}`}>
            <div className="st-head">
              <b>ข้อ {it.itemNo}</b>
              <span className={ok ? 'ok-text' : 'warn-text'}>{ok ? 'ถูก' : result.answers[it.itemNo - 1] == null ? 'ไม่ตอบ' : 'ผิด'}</span>
              <button type="button" className="btn ghost" onClick={() => change(i, row.map(() => (row.every((x) => x === 'ok') ? null : 'ok')))}>
                {row.every((x) => x === 'ok') ? 'ล้างข้อนี้' : 'ทำได้ทุกขั้น'}</button>
            </div>
            {it.steps.map((s, k) => (
              <div key={k} className="st-row" role="group" aria-label={`ข้อ ${it.itemNo} ขั้น ${k + 1} ${s.label}`}>
                <span className="st-label">{k + 1}. {s.label} <small className="muted">{s.group}</small></span>
                <span className="st-choices">
                  {CHOICES.map(([v, t]) => (
                    <button key={v} type="button" className={`st-btn ${v}${row[k] === v ? ' on' : ''}`} aria-pressed={row[k] === v}
                      onClick={() => change(i, row.map((x, j) => (j === k ? (x === v ? null : v) : x)))}>{t}</button>
                  ))}
                </span>
              </div>
            ))}
          </section>
        );
      })}
      <div className="st-foot">
        {error && <div className="error" role="alert">{error}</div>}
        <span data-testid="step-state">แตะแล้ว {touched}/{items.length} ข้อ · {done ? 'วิเคราะห์ครบแล้ว' : state === 'dirty' ? 'รอบันทึก…' : state === 'saving' ? 'กำลังบันทึก…' : state === 'saved' ? 'บันทึกร่างแล้ว' : 'ร่าง'}</span>
        <button type="button" className="btn" disabled={state === 'saving' || !touched} onClick={async () => {
          const open = items.length - touched;
          if (open && !confirm(`ยังมี ${open} ข้อที่ไม่ได้แตะเลย ระบบจะถือว่า "ยังไม่รู้" ยืนยันว่าวิเคราะห์ครบแล้วหรือไม่`)) return;
          if (await save(marks, true)) { setDone(true); navigate(back); }
        }}>วิเคราะห์ครบแล้ว</button>
      </div>
    </>
  );
}
