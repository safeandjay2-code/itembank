// เลขที่นั่งสอบ 8 หลักของห้อง (ใช้กับกระดาษแบบใหม่ ON2): ครูใส่แค่จำนวนนักเรียน → ใบเซ็นชื่อ + ป้ายติดโต๊ะ
//   เลขคิดจาก id ห้อง ได้ค่าเดิมทุกครั้ง · ไม่เก็บชื่อนักเรียน (เด็กเขียนชื่อเองบนใบเซ็นชื่อ)
import { useEffect, useState } from 'react';
import { repo } from '../../data';
import { href, navigate, type Route } from '../../ui/router';
import { Icon } from './Icon';
import { roomCode, seatNumber } from './seatNumber';
import type { OnetRoom } from './types';
import './onet.css';

const keyFor = (id: string) => `onet.seats.${id}`;
const load = (id: string) => { try { return localStorage.getItem(keyFor(id)) ?? ''; } catch { return ''; } };
const save = (id: string, v: string) => { try { localStorage.setItem(keyFor(id), v); } catch { /* โหมดส่วนตัว — ไม่จำก็ใช้งานได้ */ } };

function Digits({ s }: { s: string }) {
  return <span className="seat-digits" aria-label={s}>{[...s].map((d, i) => <i key={i}>{d}</i>)}</span>;
}

export function OnetSeatsPage({ id, route }: { id: string; route: Route }) {
  const [room, setRoom] = useState<OnetRoom | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(() => load(id));
  const view = route.params.get('view') === 'labels' ? 'labels' : 'sign';
  useEffect(() => {
    repo.onet.roomList().then((rs) => setRoom(rs.find((r) => r.id === id) ?? null), (e) => setError((e as Error).message));
  }, [id]);
  if (error) return <div className="error" role="alert">{error}</div>;
  if (room === undefined) return <p className="sub">กำลังโหลด…</p>;
  if (room === null) return <div className="card">ไม่พบห้องนี้ · <a href={href('/onet/rooms')}>กลับไปห้องของฉัน</a></div>;

  const count = Number(n);
  const valid = Number.isInteger(count) && count >= 1 && count <= 99;
  const code = roomCode(id);
  const seats = valid ? Array.from({ length: count }, (_, i) => ({ no: i + 1, num: seatNumber(code, i + 1) })) : [];
  const setView = (v: string) => navigate(`/onet/rooms/${id}/seats`, { view: v }, true);
  return (
    <>
      <div className="no-print">
        <div className="crumb"><a href={href('/onet')}>ห้อง O-NET</a> › <a href={href('/onet/rooms')}>ห้องของฉัน</a> › {room.name}</div>
        <div className="page-head">
          <div>
            <h1>เลขที่นั่งสอบ · {room.name}</h1>
            <p className="sub">ใช้กับกระดาษคำตอบแบบใหม่ (2569) · เลขของแต่ละคนเหมือนเดิมทุกครั้ง ใช้ได้กับทุกชุด</p>
          </div>
          <button className="btn" onClick={() => window.print()} disabled={!valid}><Icon name="print" /> พิมพ์</button>
        </div>
        <div className="card onet-room">
          <label>
            <span className="sub" style={{ display: 'block', margin: '0 0 4px' }}>จำนวนนักเรียนในห้อง (1–99 คน)</span>
            <input inputMode="numeric" className="seat-count" aria-label="จำนวนนักเรียน" value={n}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); setN(v); save(id, v); }} />
          </label>
          <p className="sub" style={{ flex: 1, minWidth: 220 }}>8 หลัก = รหัสห้อง {code} + เลขที่ 2 หลัก + เลขตรวจ 1 หลัก · ถ้านักเรียนระบายผิด ระบบจะถามครูก่อนบันทึก</p>
        </div>
        <div className="tabs" role="group" aria-label="เอกสารที่จะพิมพ์">
          <button aria-pressed={view === 'sign'} onClick={() => setView('sign')}>ใบเซ็นชื่อ</button>
          <button aria-pressed={view === 'labels'} onClick={() => setView('labels')}>ป้ายติดโต๊ะ</button>
        </div>
      </div>
      {!valid && <p className="sub no-print">ใส่จำนวนนักเรียนก่อน ระบบจะออกเลขที่นั่งสอบให้ทุกคน</p>}
      {valid && view === 'sign' && (
        <div className="seat-print" data-testid="seat-sign">
          <h2>ใบเซ็นชื่อผู้เข้าสอบ O-NET คณิตศาสตร์ ป.6</h2>
          <p>ห้อง {room.name}<span>ชุดที่ ............</span><span>วันที่สอบ ..............................</span></p>
          <table>
            <thead><tr><th>เลขที่</th><th>เลขที่นั่งสอบ</th><th>ชื่อ-สกุล</th><th>ลายมือชื่อ</th></tr></thead>
            <tbody>{seats.map((s) => <tr key={s.no}><td>{s.no}</td><td><Digits s={s.num} /></td><td /><td /></tr>)}</tbody>
          </table>
        </div>
      )}
      {valid && view === 'labels' && (
        <div className="seat-print seat-labels" data-testid="seat-labels">
          {seats.map((s) => <div key={s.no}><small>เลขที่ {s.no} · เลขที่นั่งสอบ</small><Digits s={s.num} /></div>)}
        </div>
      )}
    </>
  );
}
