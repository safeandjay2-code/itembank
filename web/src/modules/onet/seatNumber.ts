// เลขที่นั่งสอบ 8 หลักของกระดาษ ON2 = รหัสห้อง 5 หลัก + เลขที่ 2 หลัก + เลขตรวจ 1 หลัก
//   รหัสห้องคิดจาก id ของห้อง (ได้ค่าเดิมเสมอ) จึงไม่ต้องเก็บอะไรเพิ่มในฐานข้อมูล · ไม่มีชื่อนักเรียน
//   เลขตรวจแบบ Damm: จับระบายผิด 1 หลัก และสลับหลักติดกันได้ทุกกรณี
const DAMM = ['0317598642', '7092154863', '4206871359', '1750983426', '6123045978',
  '3674209581', '5869720134', '8945362017', '9438617205', '2581436790'];

export const SEAT_NUMBER_LEN = 8;
export const ROOM_CODE_LEN = 5;

const damm = (s: string): number => [...s].reduce((q, c) => Number(DAMM[q][Number(c)]), 0);

/** รหัสห้อง 5 หลัก (10000–99999) จาก id ของห้อง — FNV-1a 32 บิต */
export function roomCode(roomId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < roomId.length; i++) h = Math.imul(h ^ roomId.charCodeAt(i), 0x01000193) >>> 0;
  return String(10000 + (h % 90000));
}

/** เลขที่นั่งสอบของเลขที่ n (1–99) ในห้องที่มีรหัส code */
export function seatNumber(code: string, n: number): string {
  if (!/^\d{5}$/.test(code)) throw new Error('รหัสห้องต้องเป็นตัวเลข 5 หลัก');
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error('เลขที่ต้องอยู่ระหว่าง 1–99');
  const body = code + String(n).padStart(2, '0');
  return body + damm(body);
}

export interface SeatParts { room: string; seat: number; checkOk: boolean }

export function parseSeatNumber(s: string): SeatParts | null {
  if (!/^\d{8}$/.test(s)) return null;
  return { room: s.slice(0, 5), seat: Number(s.slice(5, 7)), checkOk: damm(s) === 0 };
}

/** เว้นวรรคให้อ่านง่าย: 10482073 → "10482 07 3" */
export const formatSeatNumber = (s: string) => `${s.slice(0, 5)} ${s.slice(5, 7)} ${s.slice(7)}`;
