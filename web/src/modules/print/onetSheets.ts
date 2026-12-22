// เลือกตัววาดกระดาษคำตอบ O-NET ตามรุ่น — รุ่น 1 ใช้ตัววาดเดิมทุกประการ
import { onetSheetSvg, type OnetSheetInfo } from './onetSheetSvg';
import { onet2SheetSvg } from './onet2SheetSvg';
import { getOnetTemplate, ONET_NEW_TEMPLATE } from './onetTemplate';

export function onetSheetInfo(setCode: string): OnetSheetInfo {
  const no = Number(setCode.slice(1));
  return { setCode, subtitle: `ชุดติว O-NET คณิตศาสตร์ ป.6 · ชุดที่ ${no}`, short: `ชุดติว ป.6 · ชุดที่ ${no}` };
}

export function onetSheetFor(version: number, setCode: string): string {
  const t = getOnetTemplate(version);
  return (version === ONET_NEW_TEMPLATE ? onet2SheetSvg : onetSheetSvg)(t, onetSheetInfo(setCode));
}
