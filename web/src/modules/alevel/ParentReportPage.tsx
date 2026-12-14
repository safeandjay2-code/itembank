// หน้าที่เปิดจากลิงก์ ไม่ต้องล็อกอิน: #/r/<รหัส> ผู้ปกครอง (ฉบับที่ครูยืนยัน) · #/s/<รหัส> นักเรียน (เห็นก่อน + รับทราบ)
import { useEffect } from 'react';
import { repo } from '../../data';
import { ParentReportScreen, StudentReportScreen } from './sendFlow';

export function ParentReportPage({ token }: { token: string }) {
  useEffect(() => { document.title = 'รายงานผลการประเมินทักษะ · คณิตครูวรวุฒิ'; }, []);
  return <ParentReportScreen api={repo.alevel} token={token} mock={repo.mode === 'memory'} />;
}

export function StudentReportPage({ token }: { token: string }) {
  useEffect(() => { document.title = 'รายงานผลการประเมินทักษะ (ฉบับนักเรียน) · คณิตครูวรวุฒิ'; }, []);
  return <StudentReportScreen api={repo.alevel} token={token} mock={repo.mode === 'memory'} />;
}
