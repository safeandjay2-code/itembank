// หน้าครู (เฟส 3): การ์ดทักษะทุกใบ + ปุ่มเปิดการ์ด · 13 หัวข้อ · ลำดับการพัฒนา · ประวัติรอบตั้งต้น → กลางคอร์ส · ชุด 5 เทียบ
//   แสดงผลอย่างเดียว — ข้อมูลมาจาก buildTeacherView ซึ่งใช้ตัวคำนวณระดับเดียวกับชีต
import { useMemo, useState } from 'react';
import { CARD_EMOJI, CARD_LABEL, type CardLevel } from './cards';
import { analyzeLearner } from './analyze';
import { scoreText } from './scanFlow';
import { buildTeacherView, LEVELS, MOVE_TEXT, type TeacherCardRow } from './teacherView';
import { CardButtons } from './cardLinks';
import type { AlevelCardLink, AlevelReportData } from './types';

const SET_ROLE: Record<number, string> = { 1: 'ประเมินตั้งต้น', 2: 'ประเมินตั้งต้น', 3: 'ประเมินกลางคอร์ส', 4: 'ประเมินกลางคอร์ส',
  5: 'ทดสอบปิดท้าย (ไม่ปรับระดับ)', 6: 'ชุดสำรอง (ไม่นับระดับ · ไม่แสดงผู้ปกครอง)' };
export const pct = (m: number | null) => (m == null ? '–' : `${Math.round(m * 100)}%`);

export function Level({ l, short }: { l: CardLevel | null; short?: boolean }) {
  if (!l) return <span className="muted">–</span>;
  return <span className={`al-level al-pill ${l}`} title={CARD_LABEL[l]}>{CARD_EMOJI[l]}{short ? '' : ` ${CARD_LABEL[l]}`}</span>;
}

function Move({ c }: { c: TeacherCardRow }) {
  if (!c.move) return <span className="muted">–</span>;
  const arrow = { up: '↑', down: '↓', same: '=', decided: '•' }[c.move];
  return <span className={`al-move ${c.move}`}>{arrow} {MOVE_TEXT[c.move]}</span>;
}

export function AlevelTeacherView({ data, links }: { data: AlevelReportData; links?: Map<string, AlevelCardLink> }) {
  const an = useMemo(() => analyzeLearner(data), [data]);
  const v = useMemo(() => buildTeacherView(data, an), [data, an]);
  const [filter, setFilter] = useState<CardLevel | null>(null);
  const shown = (st: string) => v.cards.filter((c) => c.strand === st && (!filter || c.current === filter));

  return (
    <>
      <p className="al-stage" data-testid="alevel-stage">{v.stage}</p>

      <section className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ marginTop: 0 }}>คะแนนรายชุด</h3>
        <div className="table-wrap">
          <table className="onet-items" data-testid="alevel-scores">
            <thead><tr><th>ชุด</th><th>ใช้สำหรับ</th><th className="num">คะแนน</th><th></th><th>สแกนเมื่อ</th></tr></thead>
            <tbody>
              {data.sets.map((s) => {
                const r = data.results.find((x) => x.setCode === s.code);
                return (
                  <tr key={s.code} className={s.setNo === 6 ? 'al-dim' : undefined}>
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

      {!v.hasLevels ? (
        <div className="card" style={{ marginBottom: 12 }} data-testid="alevel-need12">
          <b>ระดับการ์ดทักษะจะขึ้นเมื่อสแกนชุดที่ 1 และ 2 ครบ</b>
          <p className="sub" style={{ margin: '4px 0 0' }}>ตอนนี้มีผล {data.results.length ? data.results.map((r) => `ชุด ${r.setNo}`).join(', ') : 'ยังไม่มีชุดใด'}</p>
        </div>
      ) : (
        <>
          <div className="al-hero">
            {v.steps ? (
              <div className="card al-recover" data-testid="alevel-steps-total">
                <div>ขั้นที่ทำได้ ชุดที่ {v.steps.sets.join('–')}</div>
                <div className="al-huge">{v.steps.ok}<small>/{v.steps.total} ขั้น</small></div>
                <div className="muted">ต้องทบทวน {v.steps.fix} · คำนวณพลาด {v.steps.slip} · ยังไม่รู้ {v.steps.unknown}</div>
              </div>
            ) : <div className="card al-recover" data-testid="alevel-recoverable">
              <div>คะแนนที่คาดว่าจะเรียกคืนได้</div>
              <div className="al-huge">≈ {v.recoverable} <small>คะแนน</small></div>
              <div className="muted">ผลรวม gain ของการ์ดระดับพัฒนาเร่งด่วน</div>
            </div>}
            <div className="al-tiles" data-testid="alevel-counts">
              {LEVELS.map((l) => (
                <button key={l} type="button" className={`card al-tile ${l}${filter === l ? ' on' : ''}`} aria-pressed={filter === l}
                  onClick={() => setFilter(filter === l ? null : l)} title="กดเพื่อกรองตารางการ์ด">
                  <span className="al-big">{v.counts[l]}</span>
                  <span>{CARD_EMOJI[l]} {CARD_LABEL[l]}</span>
                </button>
              ))}
            </div>
          </div>

          <section className="card" style={{ marginBottom: 12 }}>
            <h3 style={{ marginTop: 0 }}>{v.topics.length} หัวข้อ เรียงตามความเร่งด่วน</h3>
            <p className="sub" style={{ marginTop: 0 }}>ระดับของหัวข้อ = การ์ดที่เร่งด่วนที่สุดในหัวข้อนั้น (ไม่นับการ์ดที่ยังรอประเมิน)</p>
            <div className="al-topics" data-testid="alevel-topics">
              {v.topics.map((t) => (
                <div key={t.topic} className={`al-topic ${t.level ?? 'none'}`}>
                  <div className="al-topic-head">
                    <b>{t.topic}</b>
                    <Level l={t.level} />
                  </div>
                  <div className="al-chips">
                    {t.cards.map((c) => <span key={c.code} className="al-chip" title={c.name}>{c.level ? CARD_EMOJI[c.level] : '·'} {c.code}</span>)}
                  </div>
                  <div className="muted al-topic-foot">
                    {t.recoverable > 0 && <span>เรียกคืนได้ ≈ <b>{t.recoverable}</b> คะแนน</span>}
                    {t.recoverable === 0 && t.gain > 0 && <span>ควรพัฒนาตามลำดับ ≈ {t.gain} คะแนน</span>}
                    {t.pendingText && <span>{t.pending.join(' ')}: {t.pendingText}</span>}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="card" style={{ marginBottom: 12 }}>
            <h3 style={{ marginTop: 0 }}>ลำดับการพัฒนา</h3>
            {!v.ranked.length ? <p className="sub">ไม่มีการ์ดที่ต้องพัฒนาเร่งด่วนหรือตามลำดับ</p> : (
              <div className="table-wrap">
                <table className="onet-items" data-testid="alevel-rank">
                  <thead><tr><th>ลำดับ</th><th>การ์ดทักษะ</th><th>ระดับ</th><th className="num">ทำได้</th><th className="num">น้ำหนัก/ปี</th><th className="num">gain</th></tr></thead>
                  <tbody>
                    {v.ranked.map((c) => (
                      <tr key={c.code}>
                        <td><span className="al-rank">{c.rank}</span></td>
                        <td><b>{c.code}</b> {c.name}<div className="muted">{c.strand}</div><CardButtons card={links?.get(c.code)} /></td>
                        <td><Level l={c.current} /></td>
                        <td className="num">{pct(c.m)}</td>
                        <td className="num">{c.weight}</td>
                        <td className="num"><b>{c.gain ?? '–'}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" style={{ marginBottom: 12 }}>
            <h3 style={{ marginTop: 0 }}>ประวัติระดับ</h3>
            <div className="al-rounds" data-testid="alevel-rounds">
              {v.rounds.map((r) => (
                <div key={r.key} className={`al-round${r.done ? '' : ' wait'}`}>
                  <b>{r.label}</b>
                  {r.counts ? (
                    <>
                      <div className="al-chips" style={{ margin: '6px 0' }}>
                        {LEVELS.map((l) => <span key={l} className="al-chip">{CARD_EMOJI[l]} {r.counts![l]}</span>)}
                      </div>
                      <div className="muted">เรียกคืนได้ ≈ {r.recoverable} คะแนน</div>
                    </>
                  ) : <div className="muted">ยังไม่มีผลครบ</div>}
                </div>
              ))}
              <div className={`al-round${v.set5.done ? '' : ' wait'}`}>
                <b>ทดสอบปิดท้าย (ชุดที่ 5)</b>
                {v.set5.done
                  ? <div style={{ marginTop: 6 }}>ได้ <b>{scoreText(v.set5.score ?? 0)}/{scoreText(v.set5.maxScore ?? 0)}</b> คะแนน<div className="muted">ใช้เทียบอย่างเดียว ไม่ปรับระดับการ์ด</div></div>
                  : <div className="muted">ยังไม่ได้ทำ</div>}
              </div>
            </div>
          </section>
        </>
      )}

      <section className="card" style={{ marginBottom: 12 }}>
        <div className="al-sec-head">
          <h3 style={{ margin: 0 }}>การ์ดทักษะทั้ง {v.cards.length} ใบ</h3>
          {filter && <button type="button" className="btn ghost" onClick={() => setFilter(null)}>แสดงทุกระดับ (ตอนนี้: {CARD_EMOJI[filter]} {CARD_LABEL[filter]})</button>}
        </div>
        <p className="sub" style={{ marginTop: 4 }}>ตั้งต้น = ชุด 1–2 รวมกัน · กลางคอร์ส = ชุด 3–4 รวมกัน (การ์ดที่ตั้งต้นรอประเมินใช้ชุด 1–4) · ชุด 5 แสดงสัดส่วนที่ทำได้อย่างเดียว</p>
        <div className="table-wrap">
          <table className="onet-items al-cards" data-testid="alevel-cards">
            <thead><tr><th>การ์ดทักษะ</th><th className="num">น้ำหนัก</th><th>ตั้งต้น</th><th>กลางคอร์ส</th><th>เปลี่ยน</th><th>ปัจจุบัน</th>
              <th className="num">ชุด 1–2</th><th className="num">ชุด 3–4</th><th className="num">ชุด 5</th><th className="num">gain</th><th className="num">ลำดับ</th></tr></thead>
            {v.strands.map((st) => {
              const rows = shown(st);
              if (!rows.length) return null;
              return (
                <tbody key={st}>
                  <tr className="al-strand"><th colSpan={11}>{st}</th></tr>
                  {rows.map((c) => (
                    <tr key={c.code} data-level={c.current ?? ''}>
                      <td><b>{c.code}</b> {c.name}{c.pendingText && <div className="muted">{c.pendingText}</div>}<div><CardButtons card={links?.get(c.code)} /></div></td>
                      <td className="num">{c.weight}</td>
                      <td><Level l={c.a} short /></td><td><Level l={c.b} short /></td><td><Move c={c} /></td><td><Level l={c.current} /></td>
                      <td className="num">{pct(c.m12)}</td><td className="num">{pct(c.m34)}</td><td className="num">{pct(c.m5)}</td>
                      <td className="num">{c.current === 'red' || c.current === 'orange' ? <b>{c.gain}</b> : (c.gain ?? '–')}</td>
                      <td className="num">{c.rank ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      </section>
    </>
  );
}
