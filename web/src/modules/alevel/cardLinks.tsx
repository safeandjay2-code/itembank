// ปุ่มเปิดการ์ดทักษะ (ฉบับนักเรียน / เฉลยครู) — ไฟล์อยู่ใน Drive ของครู เปิดในแท็บใหม่ · ใช้เฉพาะหน้าครู
import { useEffect, useState } from 'react';
import { repo } from '../../data';
import { Icon } from '../onet/Icon';
import type { AlevelCardLink } from './types';

/** การ์ดของแต่ละทักษะ (รหัสทักษะ → การ์ด) · โหลดไม่ได้ = ไม่มีปุ่ม หน้ารายงานยังใช้ได้ตามปกติ */
export function useCardLinks(): Map<string, AlevelCardLink> {
  const [m, setM] = useState<Map<string, AlevelCardLink>>(new Map());
  useEffect(() => {
    let on = true;
    repo.alevel.cardList().then((cs) => { if (on) setM(new Map(cs.map((c) => [c.code, c]))); }, () => {});
    return () => { on = false; };
  }, []);
  return m;
}

export function CardButtons({ card }: { card: AlevelCardLink | undefined }) {
  if (!card || (!card.studentUrl && !card.keyUrl)) return null;
  const a = (url: string | null, text: string, icon: 'book' | 'check') => url && (
    <a className="al-card-btn" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${text} ${card.code} ${card.name}`}>
      <Icon name={icon} size={14} /> {text}</a>
  );
  return <span className="al-card-btns">{a(card.studentUrl, 'การ์ดนักเรียน', 'book')}{a(card.keyUrl, 'เฉลยครู', 'check')}</span>;
}
