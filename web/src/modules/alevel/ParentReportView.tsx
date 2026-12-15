// เฟส 4 ตัวหน้ารายงานผู้ปกครอง "คณิตครูวรวุฒิ" (แสดงผลอย่างเดียว ไม่เรียกฐานข้อมูล)
//   หน้าตาตามต้นแบบที่ครูวรวุฒิเลือก (มือถือ 390px) · ข้อมูลจาก buildParentView เท่านั้น · ไม่มีชุดที่ 6
import { useMemo, useState, type ReactNode } from 'react';
import { CARD_LABEL, type CardLevel } from './cards';
import { buildParentView, LEVELS, thaiDate, type ParentCard, type ParentView } from './parentView';
import { MARK_TEXT, type StepItem } from './steps';
import type { AlevelParentReport, StepMark } from './types';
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

const MARK_SIGN: Record<Exclude<StepMark, null>, string> = { ok: '✓', fix: '!', slip: '±' };
function Mark({ m }: { m: StepMark }) {
  return <span className={`pr-mark ${m ?? 'none'}`} role="img" aria-label={m ? MARK_TEXT[m] : 'ยังไม่เห็นวิธีคิด'}>{m ? MARK_SIGN[m] : ''}</span>;
}
const stepText = (c: ParentCard) => (c.steps ? (c.steps.seen ? `ทำได้ ${c.steps.ok} จาก ${c.steps.seen} ขั้นที่เห็นวิธีคิด` : 'ยังไม่เห็นวิธีคิด') : null);

function StepItemRow({ i }: { i: StepItem }) {
  return (
    <li>
      <div className="pr-st-head"><b>ข้อ {i.itemNo}</b><span className={`pr-st-res ${i.correct ? 'ok' : ''}`}>{i.correct ? 'ได้คะแนน' : 'ยังไม่ได้คะแนน'}</span>
        <span className="pr-st-n">{i.ok}/{i.steps.length} ขั้น</span></div>
      <ul>{i.steps.map((s, k) => <li key={k}><Mark m={s.mark} /> {s.label}</li>)}</ul>
    </li>
  );
}

function CardDetail({ c }: { c: ParentCard }) {
  if (c.steps) return (
    <div className="pr-detail">
      {c.steps.fix.length > 0 && <div className="pr-box"><b>ขั้นที่ต้องทบทวน</b><ul>{c.steps.fix.map((f, k) => <li key={k}>{f.label} <span className="pr-muted">({f.at})</span></li>)}</ul></div>}
      {c.steps.slip > 0 && <div><b>คำนวณพลาด:</b> {c.steps.slip} ขั้น (เข้าใจวิธีแล้ว)</div>}
      {c.pendingText && <div className="pr-muted">{c.pendingText}</div>}
    </div>
  );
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

/** audience: parent = หน้าผู้ปกครอง (ฉบับที่ครูยืนยัน) · student = หน้านักเรียน (เห็นก่อน มีกล่องรับทราบที่ before/after) */
export function ParentReportView({ report, mock, audience = 'parent', before, after }: {
  report: AlevelParentReport; mock?: boolean; audience?: 'parent' | 'student'; before?: ReactNode; after?: ReactNode;
}) {
  const v: ParentView = useMemo(() => buildParentView(report.data), [report]);
  const [open, toggle] = useToggle(v.ranked[0] ? [`r-${v.ranked[0].code}`] : []);
  const tops = v.topics.length;
  const st = v.steps;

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
          <div className="pr-kicker">รายงานผลการประเมินทักษะ {v.stageTitle}{audience === 'student' ? ' · ฉบับนักเรียน' : ''}</div>
          <h1>A-Level คณิตศาสตร์ประยุกต์ 1</h1>
        </div>
        <div className="pr-meta"><div>นักเรียน: {report.learnerName}</div><div>วันที่: {thaiDate(audience === 'parent' && report.releasedAt ? report.releasedAt : v.issuedAt)}</div></div>
      </header>

      {before}

      {v.waiting ? (
        <section className="pr-summary" data-testid="parent-waiting">
          <div className="pr-key"><div className="pr-key-title">ยังไม่มีผลการประเมิน</div>
            {audience === 'parent'
              ? 'รายงานฉบับแรกจะแสดงเมื่อครูวรวุฒิยืนยันผลการประเมินหลังสอบชุดที่ 1–2 แล้ว'
              : 'รายงานจะแสดงเมื่อครูบันทึกและวิเคราะห์ผลการสอบชุดที่ 1 และชุดที่ 2 ครบทั้งสองชุดแล้ว'}</div>
        </section>
      ) : (
        <>
          <section className="pr-summary" data-testid="parent-summary">
            <div className="pr-sum-row">
              {st ? (
                <div>
                  <div className="pr-muted">ขั้นที่ทำได้แล้ว</div>
                  <div className="pr-big steps"><span data-testid="parent-steps-ok">{st.now.ok}</span><small>จาก {st.now.total} ขั้น</small></div>
                </div>
              ) : !v.stepMode && <div>
                <div className="pr-muted">คะแนนที่คาดว่าจะเรียกคืนได้</div>
                <div className="pr-big"><span data-testid="parent-recoverable">{v.recoverable}</span><small>คะแนน</small></div>
              </div>}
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
              {v.stepMode ? (v.redCount > 0
                ? <>ครูจะเริ่มทบทวน <b>{v.redCount} ทักษะในระดับ{CARD_LABEL.red}</b> ก่อน เพราะใช้บ่อยในข้อสอบจริงและนักเรียนยังทำบางขั้นไม่ได้</>
                : <>ไม่มีทักษะในระดับ{CARD_LABEL.red} ครูจะทบทวนเฉพาะขั้นที่ยังทำไม่ได้ตามลำดับ</>)
                : v.redCount > 0
                ? <>หากพัฒนา <b>{v.redCount} ทักษะที่อยู่ในระดับ{CARD_LABEL.red}</b> ได้ตามแผน คาดว่าจะเรียกคะแนนคืนได้ประมาณ <b>{v.recoverable} คะแนน</b> ในข้อสอบจริง</>
                : <>ไม่มีทักษะในระดับ{CARD_LABEL.red} ครูจะพัฒนาทักษะในระดับอื่นตามลำดับการพัฒนา</>}
            </div>
          </section>

          {st && (
            <section className="pr-sec" data-testid="parent-steps">
              <h2>ผลจากวิธีคิดของนักเรียน</h2>
              <div className="pr-note">ครูดูรอยทดทีละขั้น จึงเห็นว่าข้อที่ยังไม่ได้คะแนน นักเรียนทำถึงขั้นไหนแล้ว</div>
              {st.first && <div className="pr-compare" data-testid="parent-compare">
                <div><span>รอบแรก (ชุดที่ 1–2)</span><b>{st.first.ok}</b> จาก {st.first.total} ขั้น</div><div aria-hidden="true">→</div>
                <div><span>รอบวัดซ้ำ (ชุดที่ 3–4)</span><b>{st.now.ok}</b> จาก {st.now.total} ขั้น</div></div>}
              <div className="pr-legend">
                <div><Mark m="ok" /> ทำได้ <b>{st.now.ok}</b></div><div><Mark m="fix" /> ต้องทบทวน <b>{st.now.fix}</b></div>
                <div><Mark m="slip" /> คำนวณพลาด <b>{st.now.slip}</b></div><div><Mark m={null} /> ยังไม่เห็นวิธีคิด <b>{st.now.unknown}</b></div>
              </div>
              <div className="pr-note small">ขั้นที่ยังไม่เห็นวิธีคิด ยังไม่สรุปว่าทำไม่ได้</div>
              {st.near.length > 0 && <div className="pr-box near" data-testid="parent-near"><b>เหลืออีกขั้นเดียวก็ทำได้ครบ {st.near.length} ข้อ</b><br />{st.near.join(' · ')}</div>}
              {st.sets.map((s) => {
                const k = `s-${s.setNo}`, isOpen = open.has(k);
                return (
                  <div key={k} className="pr-row">
                    <button type="button" onClick={() => toggle(k)} aria-expanded={isOpen}>
                      <span className="pr-grow"><span className="pr-name">ดูเช็กลิสต์ ชุดที่ {s.setNo}</span><span className="pr-sub">{s.items.length} ข้อ · แตะเพื่อดูทีละขั้น</span></span>
                      <Chevron open={isOpen} />
                    </button>
                    {isOpen && <ul className="pr-checks">{s.items.map((i) => <StepItemRow key={i.itemNo} i={i} />)}</ul>}
                  </div>
                );
              })}
            </section>
          )}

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
                      <span className="pr-sub">{t.label} · {t.cards.length} ทักษะ{t.recoverable && !v.stepMode ? ` · เรียกคืนได้ประมาณ ${t.recoverable} คะแนน` : ''}</span>
                    </span>
                    <Chevron open={isOpen} />
                  </button>
                  {isOpen && (
                    <ul className="pr-cards">
                      {t.cards.map((c) => (
                        <li key={c.code}>
                          <span className="pr-cardname"><span className="pr-code">{c.code}</span> {c.name}</span>
                          <span className="pr-cardmeta"><Badge l={c.level} />{c.steps ? <span className="pr-muted"> {stepText(c)}</span> : c.pct != null && <span className="pr-muted"> ทำได้ {c.pct}%</span>}</span>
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
              <div className="pr-note">{v.stepMode ? 'เรียงจากทักษะที่ใช้บ่อยในข้อสอบจริงและยังทำไม่ได้หลายขั้น' : 'เรียงตามคะแนนที่เรียกคืนได้ในข้อสอบจริง ทักษะที่ยังไม่ผ่านแต่มีน้ำหนักในข้อสอบน้อยจะอยู่ท้ายลำดับ'} · แตะเพื่อดูรายละเอียด</div>
              {v.ranked.map((c) => {
                const k = `r-${c.code}`, isOpen = open.has(k);
                return (
                  <div key={c.code} className={`pr-row ${c.level}`}>
                    <button type="button" onClick={() => toggle(k)} aria-expanded={isOpen}>
                      <span className={`pr-rank ${c.level}`}>{c.rank}</span>
                      <span className="pr-grow">
                        <Badge l={c.level} />
                        <span className="pr-name">{c.name}</span>
                        <span className="pr-sub">{c.topic} · {stepText(c) ?? `ทำได้ ${c.pct ?? 0}%${v.stepMode ? '' : ` · น้ำหนัก ${c.weight} คะแนน`}`}</span>
                      </span>
                      {!v.stepMode && <span className="pr-gain"><b>+{c.gain ?? 0}</b><small>คะแนน</small></span>}
                      <Chevron open={isOpen} />
                    </button>
                    {isOpen && <CardDetail c={c} />}
                  </div>
                );
              })}
              {!v.stepMode && <div className="pr-note small">คะแนนที่เรียกคืนได้ = สัดส่วนที่ยังทำไม่ได้ × คะแนนที่ทักษะนั้นมีส่วนในข้อสอบจริง (เฉลี่ยจากข้อสอบปี 2568–2569)</div>}
            </section>
          )}

          {v.yellows.length > 0 && (
            <section className="pr-sec" data-testid="parent-yellow">
              <h2><span className="pr-dot yellow" /> {CARD_LABEL.yellow}</h2>
              <div className="pr-note">ทำได้ถึงเกณฑ์แล้ว {st ? 'แต่ยังมีขั้นที่คำนวณพลาด' : 'แต่ยังพบการเลือกตัวเลือกที่สะท้อนความคลาดเคลื่อน'} ครูจะแทรกโจทย์ระหว่างคาบเพื่อติดตามผล</div>
              {v.yellows.map((c) => {
                const k = `y-${c.code}`, isOpen = open.has(k);
                return (
                  <div key={c.code} className="pr-row yellow">
                    <button type="button" onClick={() => toggle(k)} aria-expanded={isOpen}>
                      <span className="pr-grow">
                        <span className="pr-name">{c.name}</span>
                        <span className="pr-sub">{c.topic} · {stepText(c) ?? c.perSet.map((p) => `ชุดที่ ${p.setNo} ถูก ${p.correct}/${p.answered}`).join(' · ')}</span>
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

      {after}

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
