// เฟส 4 หน้ารายงานผู้ปกครอง — เปิดจากลิงก์เฉพาะนักเรียนแต่ละคน (#/r/<รหัส>) ไม่ต้องล็อกอิน
import { useEffect, useState } from 'react';
import { repo } from '../../data';
import { ParentReportView } from './ParentReportView';
import type { AlevelParentReport } from './types';
import './parent.css';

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
