// รายงานผู้เรียน A-Level: คะแนนรายชุด · ระดับการ์ดทักษะ 5 ระดับ (รอบ 8A ชุด 1–2 / รอบ 8B ชุด 3–4) · ลำดับการพัฒนา · รายข้อ
import { useCallback, useEffect, useMemo, useState } from 'react';
import { repo } from '../../data';
import { href } from '../../ui/router';
import { Icon } from '../onet/Icon';
import { CARD_EMOJI, CARD_LABEL, type CardLevel } from './cards';
import { analyzeLearner, answerText } from './analyze';
import { scoreText } from './scanFlow';
import type { AlevelReportData } from './types';
import '../onet/onet.css';
import './alevel.css';

const SET_ROLE: Record<number, string> = { 1: 'ตั้งระดับการ์ด', 2: 'ตั้งระดับการ์ด', 3: 'ปรับระดับการ์ด', 4: 'ปรับระดับการ์ด', 5: 'วัดผลก่อนสอบจริง', 6: 'ชุดสำรอง' };
const pct = (m: number | null) => (m == null ? '–' : `${Math.round(m * 100)}%`);

function Level({ l }: { l: CardLevel | null }) {
  if (!l) return <span className="muted">–</span>;
  return <span className={`al-level ${l}`}>{CARD_EMOJI[l]} {CARD_LABEL[l]}</span>;
}

export function AlevelReportPage({ id }: { id: string }) {
  const [data, setData] = useState<AlevelReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => repo.alevel.report(id).then(setData, (e) => setError((e as Error).message)), [id]);
  useEffect(() => { load(); }, [load]);
  const an = useMemo(() => (data ? analyzeLearner(data) : null), [data]);

  if (error) return <div className="error" role="alert">{error} · <a href={href('/alevel')}>กลับห้อง A-Level</a></div>;
  if (!data || !an) return <p className="sub">กำลังโหลด…</p>;
  const g = an.cards.groups;
  const gname = new Map(data.groups.map((x) => [x.code, x]));
  const strands = [...new Set(data.groups.map((x) => x.strand))];
  const has12 = an.cards.haveSet[1] && an.cards.haveSet[2];
  const counts = (['red', 'orange', 'yellow', 'green', 'white'] as CardLevel[]).map((l) => [l, Object.values(g).filter((x) => x.current === l).length] as const);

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

      <section className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ marginTop: 0 }}>คะแนนรายชุด</h3>
        <div className="table-wrap">
          <table className="onet-items" data-testid="alevel-scores">
            <thead><tr><th>ชุด</th><th>ใช้สำหรับ</th><th className="num">คะแนน</th><th></th><th>สแกนเมื่อ</th></tr></thead>
            <tbody>
              {data.sets.map((s) => {
                const r = data.results.find((x) => x.setCode === s.code);
                return (
                  <tr key={s.code}>
                    <td>ชุดที่ {s.setNo}</td>
                    <td className="muted">{SET_ROLE[s.setNo] ?? ''}</td>
                    <td className="num">{r ? <b>{scoreText(r.score)}/{scoreText(s.maxScore)}</b> : <span className="muted">ยังไม่สแกน</span>}</td>
                    <td>{r && <div className="al-bar" title={pct(r.score / s.maxScore)}><span style={{ width: `${(r.score / s.maxScore) * 100}%` }} /></div>}</td>
                    <td className="muted">{r ? new Date(r.scannedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {!has12 ? (
        <div className="card" style={{ marginBottom: 12 }} data-testid="alevel-need12">
          <b>ระดับการ์ดทักษะจะขึ้นเมื่อสแกนชุดที่ 1 และ 2 ครบ</b>
          <p className="sub" style={{ margin: '4px 0 0' }}>ตอนนี้มีผล {data.results.length ? data.results.map((r) => `ชุด ${r.setNo}`).join(', ') : 'ยังไม่มีชุดใด'}</p>
        </div>
      ) : (
        <>
          <div className="al-stats">
            {counts.map(([l, n]) => (
              <div key={l} className="card"><div className={`al-level ${l}`}>{CARD_EMOJI[l]} {CARD_LABEL[l]}</div><div className="al-big">{n}</div><div className="muted">กลุ่มทักษะ</div></div>
            ))}
            <div className="card" data-testid="alevel-recoverable"><div>คะแนนที่เก็บคืนได้</div><div className="al-big">≈ {an.recoverable}</div>
              <div className="muted">จากกลุ่มพัฒนาเร่งด่วน</div></div>
          </div>

          <section className="card" style={{ marginBottom: 12 }}>
            <h3 style={{ marginTop: 0 }}>ลำดับการพัฒนา</h3>
            {!an.ranked.length ? <p className="sub">ไม่มีกลุ่มทักษะที่ต้องพัฒนาเร่งด่วนหรือตามลำดับ</p> : (
              <div className="table-wrap">
                <table className="onet-items" data-testid="alevel-rank">
                  <thead><tr><th>ลำดับ</th><th>กลุ่มทักษะ</th><th>ระดับ</th><th className="num">ทำได้</th><th className="num">คะแนนที่เก็บคืนได้</th></tr></thead>
                  <tbody>
                    {an.ranked.map((c) => {
                      const x = g[c], info = gname.get(c);
                      return (
                        <tr key={c}>
                          <td>{x.rank}</td>
                          <td><b>{c}</b> {info?.name}<div className="muted">{info?.strand} · น้ำหนัก {info?.weight} คะแนน/ปี</div></td>
                          <td><Level l={x.current} /></td>
                          <td className="num">{pct(x.m34 ?? x.m12)}</td>
                          <td className="num">{x.gain ?? '–'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <section className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ marginTop: 0 }}>การ์ดทักษะทุกกลุ่ม</h3>
        <p className="sub" style={{ marginTop: 0 }}>ตั้งต้น = ชุด 1–2 · หลังปรับ = ชุด 3–4 · ชุด 5 แสดงสัดส่วนที่ทำได้อย่างเดียว</p>
        <div className="table-wrap">
          <table className="onet-items" data-testid="alevel-cards">
            <thead><tr><th>กลุ่มทักษะ</th><th>ตั้งต้น</th><th>หลังปรับ</th><th>ปัจจุบัน</th><th className="num">ชุด 1–2</th><th className="num">ชุด 3–4</th><th className="num">ชุด 5</th></tr></thead>
            {strands.map((st) => (
              <tbody key={st}>
                <tr><th colSpan={7}>{st}</th></tr>
                {data.groups.filter((x) => x.strand === st).map((x) => {
                  const c = g[x.code];
                  return (
                    <tr key={x.code}>
                      <td><b>{x.code}</b> {x.name}</td>
                      <td><Level l={c?.a ?? null} /></td><td><Level l={c?.b ?? null} /></td><td><Level l={c?.current ?? null} /></td>
                      <td className="num">{pct(c?.m12 ?? null)}</td><td className="num">{pct(c?.m34 ?? null)}</td><td className="num">{pct(c?.m5 ?? null)}</td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      </section>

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
