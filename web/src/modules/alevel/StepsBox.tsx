// กล่องบนหน้ารายงานครู: ทางเข้าวิเคราะห์รายขั้นของแต่ละชุด + จุดที่ควรซ่อมก่อน
import { href } from '../../ui/router';
import { commonGaps, itemName, nearlyDone, stepItems, stepsOfSet } from './steps';
import type { AlevelReportData } from './types';

export function StepsBox({ data }: { data: AlevelReportData }) {
  const sets = data.results.filter((r) => stepsOfSet(data, r.setNo).length > 0);
  if (!sets.length) return null;
  const items = stepItems(data);
  const near = nearlyDone(items), gaps = commonGaps(items).filter((g) => g.items.length > 1).slice(0, 6);
  return (
    <section className="card" style={{ marginBottom: 12 }} data-testid="alevel-steps-box">
      <h3 style={{ marginTop: 0 }}>วิเคราะห์รายขั้นจากรอยทด</h3>
      <div className="st-sets">
        {sets.map((r) => {
          const m = data.marks?.find((x) => x.setNo === r.setNo);
          const n = m ? m.marks.filter((x) => x.some((y) => y != null)).length : 0;
          return (
            <a key={r.setCode} className={`btn ${m?.doneAt ? 'ghost' : ''}`} href={href(`/alevel/learners/${data.learner.id}/steps/${r.setCode}`)}>
              ชุดที่ {r.setNo} · {m?.doneAt ? 'วิเคราะห์ครบแล้ว ✓' : n ? `ทำค้างไว้ ${n} ข้อ` : 'เริ่มวิเคราะห์'}
            </a>
          );
        })}
      </div>
      <p className="sub">เมื่อวิเคราะห์ครบ ระดับการ์ดจะคิดจากขั้นที่ติ๊กแทนผลถูก/ผิดรายข้อ และรายงานจะพร้อมส่งให้นักเรียนกับผู้ปกครอง</p>
      {gaps.length > 0 && (
        <div data-testid="alevel-gaps"><b>จุดที่ซ่อมครั้งเดียวได้หลายข้อ</b>
          <ul>{gaps.map((g) => <li key={g.group + g.label}>{g.label} <span className="muted">(การ์ด {g.group} · {g.items.map(itemName).join(', ')})</span></li>)}</ul></div>
      )}
      {near.length > 0 && (
        <div data-testid="alevel-near"><b>ข้อที่เหลืออีกขั้นเดียว ({near.length} ข้อ)</b>
          <ul>{near.map((i) => { const s = i.steps.find((x) => x.mark !== 'ok')!; return <li key={itemName(i)}>{itemName(i)}: {s.label} <span className="muted">(การ์ด {s.group})</span></li>; })}</ul></div>
      )}
    </section>
  );
}
