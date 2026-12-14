// ห้อง A-Level (โหมดสาธิต · เจ้าของระบบ): เพิ่มผู้เรียน → อัปโหลดภาพกระดาษ AL1 ชุด 1–2 → ผลทันที → รายงานการ์ดทักษะ
import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { loginAs } from './onetTools';
import { TMP } from './scanTools';

/** กระดาษ AL1 + ตำแหน่งวง + เฉลยสาธิต ดึงจากแอป (แบบกระดาษ/ตัววาดตัวเดียวกับที่ครูพิมพ์) */
interface SheetSpec { svg: string; paper: { width: number; height: number }; bubbles: Array<{ key: string; x: number; y: number; r: number }>; key: string[] }
async function sheet(page: Page, setNo: number): Promise<SheetSpec> {
  return page.evaluate((n) => (window as any).__itembankDemo.alevelSheet(n), setNo);
}

/** ภาพถ่ายกระดาษ AL1 ที่ฝนตามเฉลยสาธิต ยกเว้นข้อใน wrong (เอียงเล็กน้อย บนโต๊ะเทา) */
function photo(spec: SheetSpec, setNo: number, seat: number, wrong: number[]): string {
  const by = new Map(spec.bubbles.map((b) => [b.key, b]));
  const keys = [`set:${setNo}`, `seat:c0:${Math.floor(seat / 10)}`, `seat:c1:${seat % 10}`];
  spec.key.forEach((k, i) => {
    const bad = wrong.includes(i + 1);
    if (i < 25) { keys.push(`q${i + 1}:${bad ? (Number(k) % 5) + 1 : k}`); return; }
    const [ip, fp = ''] = String(Number(k) + (bad ? 1 : 0)).split('.');
    (ip.padStart(4, '0') + fp.padEnd(2, '0')).split('').forEach((d, c) => keys.push(`q${i + 1}:c${c}:${d}`));
  });
  const W = spec.paper.width, H = spec.paper.height, m = 8;
  const inner = spec.svg.replace(/<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const pencil = keys.map((k) => { const b = by.get(k)!; return `<ellipse cx="${b.x}" cy="${b.y}" rx="${b.r * 0.85}" ry="${b.r * 0.8}" fill="#2a2a2a"/>`; }).join('');
  const scene = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${W + 2 * m} ${H + 2 * m}"><rect x="${-m}" y="${-m}" width="${W + 2 * m}" height="${H + 2 * m}" fill="#6b6b6b"/>`
    + `<g transform="rotate(2 ${W / 2} ${H / 2})"><rect width="${W}" height="${H}" fill="#fff"/>${inner}${pencil}</g></svg>`;
  const png = new Resvg(scene, { fitTo: { mode: 'width', value: 1400 }, background: '#6b6b6b', font: { loadSystemFonts: true } }).render().asPng();
  const f = join(TMP, `alevel-${setNo}-${seat}.png`);
  writeFileSync(f, png);
  return f;
}

test('ห้อง A-Level: ผู้เรียน → สแกนชุด 1–2 → รายงานการ์ด', async ({ page }) => {
  await loginAs(page, 'demo@itembank.local');
  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'ห้อง A-Level' }).click();
  await expect(page.getByRole('heading', { name: 'ห้อง A-Level' })).toBeVisible();
  await page.getByTestId('alevel-add').click();
  await page.getByTestId('alevel-name').fill('พี่ตงตง');
  await page.getByTestId('alevel-seat').fill('7');
  await page.getByTestId('alevel-save').click();
  await expect(page.getByTestId('alevel-learners')).toContainText('พี่ตงตง');

  await page.getByTestId('alevel-go-scan').click();
  await page.getByRole('button', { name: 'อัปโหลดภาพ/PDF' }).click();
  await page.getByTestId('alevel-upload-input').setInputFiles([photo(await sheet(page, 1), 1, 7, [2, 26]), photo(await sheet(page, 2), 2, 7, [3])]);
  const rows = page.getByTestId('alevel-upload-results');
  await expect(rows).toContainText('ชุดที่ 1 · พี่ตงตง · 92 คะแนน', { timeout: 20_000 });
  await expect(rows).toContainText('ชุดที่ 2 · พี่ตงตง · 97 คะแนน', { timeout: 20_000 });

  await page.getByRole('link', { name: 'ดูระดับการ์ดทักษะ ›' }).click();
  await expect(page.getByTestId('alevel-scores')).toContainText('92/100');
  await expect(page.getByTestId('alevel-recoverable')).toBeVisible();
  await expect(page.getByTestId('alevel-cards')).toContainText('ผ่านเกณฑ์');
  await page.getByTestId('alevel-items-S01').locator('summary').click();
  await expect(page.getByTestId('alevel-items-S01')).toContainText('(สาธิต)');
});

test('ห้อง A-Level ไม่อยู่ในเมนูของบัญชี O-NET', async ({ page }) => {
  await loginAs(page, 'onet@itembank.local');
  await expect(page.getByRole('link', { name: 'ชุดติว O-NET' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'ห้อง A-Level' })).toHaveCount(0);
  // เข้าทางลิงก์ตรงก็ไม่เห็นหน้า A-Level
  for (const path of ['/alevel', '/alevel/scan', '/alevel/sheets', '/alevel/learners/x']) {
    await page.goto(`/#${path}`);
    await expect(page.getByRole('link', { name: 'ชุดติว O-NET' })).toBeVisible();
    await expect(page.getByText('A-Level')).toHaveCount(0);
  }
});
