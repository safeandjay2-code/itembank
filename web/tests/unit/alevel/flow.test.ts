// เส้นทางห้อง A-Level ในโหมดสาธิต: ภาพถ่ายกระดาษ → อ่าน → จับคู่ผู้เรียนจากเลขที่ → ตรวจ (เลียนแบบเซิร์ฟเวอร์) → รายงานการ์ด
import { describe, expect, test } from 'vitest';
import { Resvg } from '@resvg/resvg-js';
import { photograph } from '../scan/synth';
import { alevelSheetSvg } from '../../../src/modules/print/alevelSheetSvg';
import { alAsOnet, getAlevelTemplate } from '../../../src/modules/print/alevelTemplate';
import { on1AllBubbles } from '../../../src/modules/print/onetTemplate';
import { readAlevelSheet } from '../../../src/modules/scan/omr';
import { toGray } from '../../../src/modules/scan/image';
import { MemoryAlevel, alevelDemoKey } from '../../../src/data/alevelMemory';
import { AlevelStabilizer, alevelSubmitInput, learnerForRead, processAlevelRead } from '../../../src/modules/alevel/scanFlow';
import { analyzeLearner, outcomesOf } from '../../../src/modules/alevel/analyze';
import { recoverable } from '../../../src/modules/alevel/cards';

const T = getAlevelTemplate(1);
const BY = new Map(on1AllBubbles(alAsOnet(T)).map((b) => [b.key, b]));

function sheet(setNo: number, seat: number, answers: Array<string | null>) {
  const keys = [`set:${setNo}`, `seat:c0:${Math.floor(seat / 10)}`, `seat:c1:${seat % 10}`];
  answers.forEach((a, i) => {
    if (a == null) return;
    if (i < 25) { keys.push(`q${i + 1}:${a}`); return; }
    const [ip, fp = ''] = a.split('.');
    const ds = (ip.padStart(4, '0') + fp.padEnd(2, '0')).split('');
    ds.forEach((d, c) => keys.push(`q${i + 1}:c${c}:${d}`));
  });
  let svg = alevelSheetSvg(T, { setCode: `S0${setNo}`, subtitle: 'ทดสอบ' });
  svg = svg.replace(/<\/svg>\s*$/, keys.map((k) => { const b = BY.get(k)!;
    return `<ellipse cx="${b.p.x}" cy="${b.p.y}" rx="${b.r * 0.85}" ry="${b.r * 0.8}" fill="rgb(40,40,40)"/>`; }).join('') + '</svg>');
  const img = new Resvg(svg, { fitTo: { mode: 'width', value: T.paper.width * 5 }, background: 'white', font: { loadSystemFonts: true } }).render();
  return photograph(toGray(img.pixels, img.width, img.height), { outW: 1080, outH: 1920, fill: 0.78, seed: setNo * 11 + seat });
}

/** คำตอบของชุดสาธิต: ถูกตามเฉลยปลอม ยกเว้นข้อใน wrong ที่ตอบตัวเลือกถัดไป (= ตัวลวงสาธิต) หรือค่า+1 */
function answersFor(setNo: number, wrong: number[]) {
  return alevelDemoKey(setNo).map((k, i) => {
    if (!wrong.includes(i + 1)) return i < 25 ? k : String(Number(k));
    return i < 25 ? String((Number(k) % 5) + 1) : String(Number(k) + 1);
  });
}

describe('ห้อง A-Level (โหมดสาธิต)', () => {
  test('เฉพาะผู้ดูแล', async () => {
    await expect(new MemoryAlevel(() => false).catalog()).rejects.toThrow('เฉพาะผู้ดูแลระบบ');
  });

  test('สแกน → จับคู่ผู้เรียน → ตรวจ → ซ้ำ/แทนที่ → รายงานการ์ด', async () => {
    const api = new MemoryAlevel(() => true);
    const id = await api.learnerSave(null, 'พี่ตงตง', 7, 'ม.6');
    await api.learnerSave(null, 'อีกคน', 12, null);
    await expect(api.learnerSave(null, 'ซ้ำ', 7, null)).rejects.toThrow('เลขที่ 7');
    const { sets } = await api.catalog();
    const learners = await api.learnerList();

    for (const [setNo, wrong] of [[1, [2, 5, 26]], [2, [2, 7, 27, 28]]] as const) {
      const ans = answersFor(setNo, [...wrong]);
      const r = readAlevelSheet(sheet(setNo, 7, ans));
      expect(r.ok, (r as any).message).toBe(true);
      const p = processAlevelRead(r, sets);
      expect(p.kind).toBe('read');
      if (p.kind !== 'read') return;
      expect(p.interp.answers).toEqual(ans);
      const l = learnerForRead(p, learners);
      expect(l?.id).toBe(id);
      const res = await api.submit(alevelSubmitInput(l!.id, p));
      expect(res.status).toBe('saved');
      if (res.status === 'duplicate') return;
      expect(res.correctCount).toBe(30 - wrong.length);
      expect(res.score).toBe(sets[setNo - 1].maxScore - wrong.reduce((a, n) => a + (n <= 25 ? 3 : 5), 0));
      expect(res.setMismatch).toBe(false);
      wrong.forEach((n) => expect(res.errors[n - 1]?.errorId, `ข้อ ${n}`).toMatch(/^E-D/));
      expect(res.errors.filter(Boolean).length).toBe(wrong.length);

      expect((await api.submit(alevelSubmitInput(id, p))).status).toBe('duplicate');
      expect((await api.submit(alevelSubmitInput(id, p, true))).status).toBe('replaced');
    }

    const rep = await api.report(id);
    expect(rep.results.map((r) => r.setNo)).toEqual([1, 2]);
    expect(outcomesOf(rep)).toHaveLength(60);
    const an = analyzeLearner(rep);
    expect(an.cards.haveSet[1] && an.cards.haveSet[2]).toBe(true);
    expect(an.recoverable).toBe(recoverable(an.cards));
    const levels = Object.values(an.cards.groups).map((g) => g.current);
    expect(levels.every((l) => l !== null)).toBe(true);           // ชุด 1–2 ครบ → ทุกกลุ่มมีระดับตั้งต้น
    expect(levels.some((l) => l === 'yellow' || l === 'green')).toBe(true);
    expect((await api.learnerList()).find((l) => l.id === id)!.results.map((r) => r.setNo)).toEqual([1, 2]);

    await api.resultDelete(id, 'S02');
    expect((await api.report(id)).results).toHaveLength(1);
    await api.learnerDelete(id);
    await expect(api.report(id)).rejects.toThrow('ไม่พบผู้เรียน');
  }, 120_000);

  test('เลขที่ไม่ตรงผู้เรียนคนใด → ต้องถามครู', async () => {
    const api = new MemoryAlevel(() => true);
    await api.learnerSave(null, 'พี่ตงตง', 7, null);
    const p = processAlevelRead(readAlevelSheet(sheet(3, 15, answersFor(3, []))), (await api.catalog()).sets);
    expect(p.kind).toBe('read');
    if (p.kind === 'read') expect(learnerForRead(p, await api.learnerList())).toBeNull();
  }, 60_000);

  test('กล้อง: รับเมื่ออ่านได้ค่าเดียวกัน 2 เฟรม และไม่รับแผ่นเดิมซ้ำ', () => {
    const fake = (seat: number) => ({ kind: 'read' as const, setCode: 'S01', setNo: 1,
      interp: { seat: { value: seat, status: 'ok' as const, suggested: null, digits: [], calls: [] }, answers: ['1'] } as any });
    const s = new AlevelStabilizer(2, 1500);
    expect(s.push(fake(7), 0)).toBeNull();
    expect(s.push(fake(7), 100)).not.toBeNull();
    expect(s.push(fake(7), 200)).toBeNull();
    expect(s.push(fake(7), 300)).toBeNull();
    expect(s.push(null, 2000)).toBeNull();
    expect(s.push(fake(7), 4000)).toBeNull();
    expect(s.push(fake(7), 4100)).not.toBeNull();
  });
});
