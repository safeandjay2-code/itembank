// หน้ารวมการ์ดทักษะ A-Level ทุกใบ แยกตามบท — หยิบใช้ได้โดยไม่ต้องสอบก่อน
import { useEffect, useMemo, useState } from 'react';
import { repo } from '../../data';
import { href } from '../../ui/router';
import { CardButtons } from './cardLinks';
import type { AlevelCardLink } from './types';
import '../onet/onet.css';
import './alevel.css';

export function AlevelCardsPage() {
  const [cards, setCards] = useState<AlevelCardLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { repo.alevel.cardList().then(setCards, (e) => setError((e as Error).message)); }, []);
  const strands = useMemo(() => {
    const k = q.trim().toLowerCase();
    const m = new Map<string, AlevelCardLink[]>();
    for (const c of cards ?? []) {
      if (k && !`${c.code} ${c.name} ${c.strand}`.toLowerCase().includes(k)) continue;
      m.set(c.strand, [...(m.get(c.strand) ?? []), c]);
    }
    return [...m];
  }, [cards, q]);
  const skills = (cards ?? []).filter((c) => c.code === c.group), base = (cards?.length ?? 0) - skills.length;

  return (
    <>
      <div className="crumb"><a href={href('/alevel')}>ห้อง A-Level</a> › การ์ดทักษะ</div>
      <div className="page-head">
        <div>
          <h1>การ์ดทักษะ</h1>
          <p className="sub">{cards ? `การ์ดทักษะ ${skills.filter((c) => c.studentUrl).length} ใบ · การ์ดปูพื้น ${base} ใบ · ` : ''}ไฟล์เปิดจาก Google Drive ของครู</p>
        </div>
        <label className="al-card-search">ค้นหา<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="เช่น L3 หรือ อสมการ" /></label>
      </div>
      {error && <div className="error box" role="alert">{error}</div>}
      {!cards && !error && <p className="sub">กำลังโหลด…</p>}
      {cards && !strands.length && <p className="sub">ไม่พบการ์ดที่ค้นหา</p>}
      <div data-testid="alevel-card-list">
        {strands.map(([st, cs]) => (
          <section key={st} className="card" style={{ marginBottom: 12 }}>
            <h3 style={{ marginTop: 0 }}>{st}</h3>
            <ul className="al-card-list">
              {cs.map((c) => (
                <li key={c.code}>
                  <span><b className="al-card-code">{c.code}</b> {c.name}{c.code !== c.group && <span className="muted"> · ปูพื้น</span>}</span>
                  {c.studentUrl || c.keyUrl ? <CardButtons card={c} /> : <span className="muted">ยังไม่มีการ์ด</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
