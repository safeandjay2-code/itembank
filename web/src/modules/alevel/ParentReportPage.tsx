// เฟส 4 หน้ารายงานผู้ปกครอง "คณิตครูวรวุฒิ" — เปิดจากลิงก์เฉพาะนักเรียนแต่ละคน (#/r/<รหัส>) ไม่ต้องล็อกอิน
//   หน้าตาตามต้นแบบที่ครูวรวุฒิเลือก (มือถือ 390px) · ข้อมูลจาก buildParentView เท่านั้น · ไม่มีชุดที่ 6
import { useEffect, useMemo, useState } from 'react';
import { repo } from '../../data';
import { CARD_LABEL, type CardLevel } from './cards';
import { buildParentView, LEVELS, thaiDate, type ParentCard, type ParentView } from './parentView';
import type { AlevelParentReport } from './types';
import './parent.css';

const SHORT: Record<CardLevel, [string, string]> = {
  red: ['พัฒนา', 'เร่งด่วน'], orange: ['พัฒนา', 'ตามลำดับ'], yellow: ['อยู่ระหว่าง', 'ติดตาม'], green: ['ผ่าน', 'เกณฑ์'], white: ['รอประเมิน', 'เพิ่มเติม'],
};
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Chevron({ open }: { open: boolean }) {
  return <svg className={`pr-chev${open ? ' open' : ''}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>;
}
function Badge({ l }: { l: CardLevel | null }) {
  return l ? <span className={`pr-badge ${l}`}>{CARD_LABEL[l]}</span> : null;
}
function useToggle(init: string[] = []) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(init));
  return [open, (k: string) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })] as const;
}

function CardDetail({ c }: { c: ParentCard }) {
  return (
    <div className="pr-detail">
      {c.wrong && <div className="pr-box"><b>ข้อที่ตอบผิด:</b> {c.wrong}</div>}
      {c.blank && <div><b>ข้อที่ไม่ได้ตอบ:</b> {c.blank}</div>}
      {!c.wrong && !c.blank && <div>ตอบถูกทุกข้อที่วัดทักษะนี้</div>}
      {c.distractor > 0 && <div><b>สาเหตุที่พบ:</b> เลือกตัวเลือกที่สะท้อนความคลาดเคลื่อนในทักษะนี้ {c.distractor} ครั้ง</div>}
      {c.pendingText && <div className="pr-muted">{c.pendingText}</div>}
    </div>
  );
}

export function ParentReportView({ report, mock }: { report: AlevelParentReport; mock?: boolean }) {
  const v: ParentView = useMemo(() => buildParentView(report.data), [report]);
  const [open, toggle] = useToggle(v.ranked[0] ? [`r-${v.ranked[0].code}`] : []);
  const tops = v.topics.length;

  return (
    <div className="pr-page">
      <header className="pr-head">
        <div className="pr-brand-row">
          <div className="pr-brand">
            <div className="pr-logo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#18233A" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M4 20 L10 4 L14 14 L17 9 L20 20" /></svg></div>
            <div className="pr-brand-name">คณิตครูวรวุฒิ</div>
          </div>
          {mock && <div className="pr-mock">ข้อมูลจำลอง</div>}
        </div>
        <div>
          <div className="pr-kicker">รายงานผลการประเมินทักษะ {v.stageTitle}</div>
          <h1>A-Level คณิตศาสตร์ประยุกต์ 1</h1>
        </div>
        <div className="pr-meta"><div>นักเรียน: {report.learnerName}</div><div>วันที่: {thaiDate(v.issuedAt)}</div></div>
      </header>

      {v.waiting ? (
        <section className="pr-summary" data-testid="parent-waiting">
          <div className="pr-key"><div className="pr-key-title">ยังไม่มีผลการประเมิน</div>
            รายงานจะแสดงเมื่อครูบันทึกผลการสอบชุดที่ 1 และชุดที่ 2 ครบทั้งสองชุดแล้ว</div>
        </section>
      ) : (
        <>
          <section className="pr-summary" data-testid="parent-summary">
            <div className="pr-sum-row">
              <div>
                <div className="pr-muted">คะแนนที่คาดว่าจะเรียกคืนได้</div>
                <div className="pr-big"><span data-testid="parent-recoverable">{v.recoverable}</span><small>คะแนน</small></div>
              </div>
              <div className="pr-bars">
                {v.scores.map((s) => (
                  <div key={s.setNo} className="pr-barrow">
                    <span className="pr-barlab">ชุด {s.setNo}</span>
                    <div className="pr-bar"><div style={{ width: `${s.max ? Math.min(100, (s.score / s.max) * 100) : 0}%` }} /></div>
                    <span className="pr-barval">{num(s.score)}</span>
                  </div>
                ))}
                {v.avg && <div className="pr-avg">{v.avg.label} {num(v.avg.value)}/{num(v.avg.max)}</div>}
              </div>
            </div>
            <div className="pr-key">
              <div className="pr-key-title">ข้อสรุปสำคัญ</div>
              {v.redCount > 0
                ? <>หากพัฒนา <b>{v.redCount} ทักษะที่อยู่ในระดับ{CARD_LABEL.red}</b> ได้ตามแผน คาดว่าจะเรียกคะแนนคืนได้ประมาณ <b>{v.recoverable} คะแนน</b> ในข้อสอบจริง</>
                : <>ไม่มีทักษะในระดับ{CARD_LABEL.red} ครูจะพัฒนาทักษะในระดับอื่นตามลำดับการพัฒนา</>}
            </div>
          </section>

          <section className="pr-sec">
            <h2>ภาพรวมทักษะทั้งหมด {v.total} ทักษะ</h2>
            <div className="pr-tiles">
              {LEVELS.map((l) => (
                <div key={l} className={`pr-tile ${l}`} data-testid={`parent-count-${l}`}>
                  <div className="pr-tile-n">{v.counts[l]}</div><div className="pr-tile-l">{SHORT[l][0]}<br />{SHORT[l][1]}</div>
                </div>
              ))}
            </div>
            <div className="pr-stack">
              {LEVELS.map((l) => v.counts[l] ? <div key={l} className={l} style={{ width: `${(v.counts[l] / v.total) * 100}%` }} /> : null)}
            </div>
          </section>

          <section className="pr-sec">
            <h2>ผลรายหัวข้อ {tops} หัวข้อ</h2>
            <div className="pr-note">เรียงจากหัวข้อที่ต้องพัฒนาก่อน · แตะหัวข้อเพื่อดูทักษะย่อย</div>
            {v.topics.map((t) => {
              const k = `t-${t.topic}`, isOpen = open.has(k);
              return (
                <div key={t.topic} className={`pr-row ${t.level ?? ''}`} data-testid="parent-topic">
                  <button type="button" onClick={() => toggle(k)} aria-expanded={isOpen}>
                    <span className={`pr-dot ${t.level ?? 'white'}`} />
                    <span className="pr-grow">
                      <span className="pr-name">{t.topic}</span>
                      <span className="pr-sub">{t.label} · {t.cards.length} ทักษะ{t.recoverable ? ` · เรียกคืนได้ประมาณ ${t.recoverable} คะแนน` : ''}</span>
                    </span>
                    <Chevron open={isOpen} />
                  </button>
                  {isOpen && (
                    <ul className="pr-cards">
                      {t.cards.map((c) => (
                        <li key={c.code}>
                          <span className="pr-cardname"><span className="pr-code">{c.code}</span> {c.name}</span>
                          <span className="pr-cardmeta"><Badge l={c.level} />{c.pct != null && <span className="pr-muted"> ทำได้ {c.pct}%</span>}</span>
                          {c.pendingText && <span className="pr-muted pr-small">{c.pendingText}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>

          {v.ranked.length > 0 && (
            <section className="pr-sec" data-testid="parent-ranked">
              <h2>ลำดับการพัฒนา</h2>
              <div className="pr-note">เรียงตามคะแนนที่เรียกคืนได้ในข้อสอบจริง ทักษะที่ยังไม่ผ่านแต่มีน้ำหนักในข้อสอบน้อยจะอยู่ท้ายลำดับ · แตะเพื่อดูรายละเอียด</div>
              {v.ranked.map((c) => {
                const k = `r-${c.code}`, isOpen = open.has(k);
                return (
                  <div key={c.code} className={`pr-row ${c.level}`}>
                    <button type="button" onClick={() => toggle(k)} aria-expanded={isOpen}>
                      <span className={`pr-rank ${c.level}`}>{c.rank}</span>
                      <span className="pr-grow">
                        <Badge l={c.level} />
                        <span className="pr-name">{c.name}</span>
                        <span className="pr-sub">{c.topic} · ทำได้ {c.pct ?? 0}% · น้ำหนัก {c.weight} คะแนน</span>
                      </span>
                      <span className="pr-gain"><b>+{c.gain ?? 0}</b><small>คะแนน</small></span>
                      <Chevron open={isOpen} />
                    </button>
                    {isOpen && <CardDetail c={c} />}
                  </div>
                );
              })}
              <div className="pr-note small">คะแนนที่เรียกคืนได้ = สัดส่วนที่ยังทำไม่ได้ × คะแนนที่ทักษะนั้นมีส่วนในข้อสอบจริง (เฉลี่ยจากข้อสอบปี 2568–2569)</div>
            </section>
          )}

          {v.yellows.length > 0 && (
            <section className="pr-sec" data-testid="parent-yellow">
              <h2><span className="pr-dot yellow" /> {CARD_LABEL.yellow}</h2>
              <div className="pr-note">ทำได้ถึงเกณฑ์แล้ว แต่ยังพบการเลือกตัวเลือกที่สะท้อนความคลาดเคลื่อน ครูจะแทรกโจทย์ระหว่างคาบเพื่อติดตามผล</div>
              {v.yellows.map((c) => {
                const k = `y-${c.code}`, isOpen = open.has(k);
                return (
                  <div key={c.code} className="pr-row yellow">
                    <button type="button" onClick={() => toggle(k)} aria-expanded={isOpen}>
                      <span className="pr-grow">
                        <span className="pr-name">{c.name}</span>
                        <span className="pr-sub">{c.topic} · {c.perSet.map((p) => `ชุดที่ ${p.setNo} ถูก ${p.correct}/${p.answered}`).join(' · ')}</span>
                      </span>
                      <Chevron open={isOpen} />
                    </button>
                    {isOpen && <CardDetail c={c} />}
                  </div>
                );
              })}
            </section>
          )}

          <section className="pr-sec">
            <h2><span className="pr-dot green" /> {CARD_LABEL.green}</h2>
            {v.greens.length
              ? <div className="pr-chips" data-testid="parent-green">{v.greens.map((c) => <span key={c.code} className="pr-chip">{c.name}</span>)}</div>
              : <div className="pr-note">ยังไม่มีทักษะในระดับนี้</div>}
            {v.whites.length > 0 && (
              <div className="pr-pending" data-testid="parent-pending">
                <span className="pr-dot white" />
                <div><b>{CARD_LABEL.white}:</b>
                  <ul>{v.whites.map((c) => <li key={c.code}>{c.name} <span className="pr-muted">({c.pendingText})</span></li>)}</ul>
                </div>
              </div>
            )}
          </section>

          <section className="pr-plan">
            <h2>แผนการติว</h2>
            <ol>
              {v.plan.map((p, i) => <li key={i}><span className={`pr-step ${p.tone}`}>{i + 1}</span><span>{p.text}</span></li>)}
            </ol>
          </section>
        </>
      )}

      <section className="pr-sec">
        <h2>เส้นทางทั้งคอร์ส</h2>
        <div className="pr-timeline">
          {v.timeline.map((s) => (
            <div key={s.title} className="pr-tl">
              <div className="pr-tl-rail"><div className={`pr-tl-dot ${s.k}`} /><div className="pr-tl-line" /></div>
              <div className="pr-tl-body"><div className="pr-name">{s.title}</div><div className="pr-sub">{s.sub}</div></div>
            </div>
          ))}
        </div>
      </section>

      <footer className="pr-foot">
        {report.phone && (
          <a className="pr-call" href={`tel:${report.phone.replace(/[^0-9+]/g, '')}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>
            ปรึกษาผลการประเมินกับครูวรวุฒิ
          </a>
        )}
        <div className="pr-credit">Created by Teacher Worawut Laowang</div>
      </footer>
    </div>
  );
}

/** หน้าที่เปิดจากลิงก์ #/r/<รหัส> */
export function ParentReportPage({ token }: { token: string }) {
  const [report, setReport] = useState<AlevelParentReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    document.title = 'รายงานผลการประเมินทักษะ · คณิตครูวรวุฒิ';
    repo.alevel.parentReport(token).then(setReport, (e) => setError((e as Error).message));
  }, [token]);
  if (error) return <div className="pr-page"><div className="pr-error" role="alert">{error}<br /><span className="pr-muted">กรุณาติดต่อครูวรวุฒิเพื่อขอลิงก์ใหม่</span></div></div>;
  if (!report) return <div className="pr-page"><p className="pr-loading">กำลังโหลดรายงาน…</p></div>;
  return <ParentReportView report={report} mock={repo.mode === 'memory'} />;
}
