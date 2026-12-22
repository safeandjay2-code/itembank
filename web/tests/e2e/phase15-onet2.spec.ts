// กระดาษคำตอบ O-NET แบบใหม่ (ON2): ครูเลือกแบบ → พิมพ์ 1 หน้า A4 → ออกเลขที่นั่งสอบ → สแกน → ได้คะแนน
//   แบบเดิม (ON1) ยังเป็นค่าเริ่มต้น และสแกนปนกันในห้องเดียวได้
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { roomCode, seatNumber } from '../../src/modules/onet/seatNumber';
import { loadSheets, loginAs, marksFor, marksFor2, onetDemoKey, onetPhotoFile } from './onetTools';
import { decodeQr, pdfInfo, rasterize } from './pdfTools';
import { TMP } from './scanTools';

test.beforeEach(async ({ page }) => { page.on('pageerror', (e) => { throw e; }); });

test('เลือกแบบใหม่ → พิมพ์ → เลขที่นั่งสอบ → สแกนได้คะแนน · แบบเดิมใช้ได้เหมือนเดิม', async ({ page }, info) => {
  test.setTimeout(120_000);
  await loginAs(page, 'onet@itembank.local');
  await expect(page.getByRole('heading', { name: 'ห้อง O-NET คณิตศาสตร์ ป.6' })).toBeVisible();
  await loadSheets(page);
  const go = (h: string) => page.evaluate((x) => { location.hash = x; }, h);
  const sheet = page.getByTestId('onet-sheet').locator('svg');

  // ปุ่มพิมพ์เดิม = แบบเดิม
  await go('/onet/sets/S01');
  await page.getByRole('link', { name: 'พิมพ์กระดาษคำตอบ' }).click();
  await expect(sheet).toHaveAttribute('data-template', 'ON1');
  await page.getByRole('button', { name: 'แบบใหม่ 2569' }).click();
  await expect(sheet).toHaveAttribute('data-template', 'ON2');
  await expect(page.getByTestId('onet-new-tip')).toBeVisible();
  await go('/onet/sets/S01');
  await page.getByRole('link', { name: 'กระดาษแบบใหม่ 2569' }).click();
  await expect(sheet).toHaveAttribute('data-template', 'ON2');
  await page.evaluate(() => document.fonts.ready);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const f = join(TMP, `onet2-${info.project.name}.pdf`);
  writeFileSync(f, pdf);
  const pi = pdfInfo(f);
  expect(pi.pages).toBe(1);
  expect(pi.wMm).toBeCloseTo(210, 0); expect(pi.hMm).toBeCloseTo(297, 0);
  const px = 200 / 25.4;
  expect(decodeQr(rasterize(pdf, 200).pages[0], 144 * px, 124 * px, 40 * px, 40 * px)).toBe('ON1:S01:2');

  // ข้อความในกล่องต้องไม่ล้นขอบกระดาษ/ทับช่องข้าง ๆ เมื่อใช้ฟอนต์จริง
  const over = await sheet.evaluate((svg) => {
    const box = (t: SVGTextElement) => t.getBBox();
    return [...svg.querySelectorAll('text')].filter((t) => { const b = box(t); return b.x < 19.5 || b.x + b.width > 190.5; }).map((t) => t.textContent);
  });
  expect(over).toEqual([]);

  // ห้อง → เลขที่นั่งสอบ
  await go('/onet/rooms');
  await page.getByLabel('ชื่อห้องใหม่').fill('ป.6 กระดาษใหม่');
  await page.getByTestId('room-create').click();
  await expect(page.getByRole('heading', { name: 'สแกน · ป.6 กระดาษใหม่' })).toBeVisible();
  const roomId = /rooms\/([^/]+)\/scan/.exec(page.url())![1];
  const code = roomCode(roomId);
  await go('/onet/rooms');
  await page.getByTestId('room').filter({ hasText: 'ป.6 กระดาษใหม่' }).getByRole('link', { name: 'เลขที่นั่งสอบ' }).click();
  await page.getByLabel('จำนวนนักเรียน').fill('19');
  await expect(page.getByTestId('seat-sign').locator('tbody tr')).toHaveCount(19);
  await expect(page.getByTestId('seat-sign').locator('tbody tr').nth(6)).toContainText(seatNumber(code, 7));
  const sign = join(TMP, `onet2-sign-${info.project.name}.pdf`);
  writeFileSync(sign, await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  expect(pdfInfo(sign).pages).toBe(1);
  await page.getByRole('button', { name: 'ป้ายติดโต๊ะ' }).click();
  await expect(page.getByTestId('seat-labels').locator('> div')).toHaveCount(19);

  // สแกนแบบใหม่
  await go(`/onet/rooms/${roomId}/scan?tab=upload`);
  const up = page.getByTestId('onet-upload-input'), last = page.getByTestId('onet-last'), ask = page.getByTestId('onet-ask');
  const k1 = onetDemoKey(1);
  await up.setInputFiles(onetPhotoFile(1, marksFor2(1, seatNumber(code, 7), k1), { version: 2 }));
  await expect(last).toContainText('เลขที่ 7 · ชุดที่ 1 · 100 คะแนน', { timeout: 20_000 });

  // เลขตรวจผิด → ถามครู ไม่เดา
  const s8 = seatNumber(code, 8);
  await up.setInputFiles(onetPhotoFile(1, marksFor2(1, s8.slice(0, 7) + ((Number(s8[7]) + 1) % 10), k1), { version: 2, rotate: -3 }));
  await expect(ask).toContainText('ไม่ถูกต้อง', { timeout: 20_000 });
  await expect(ask.getByLabel('เลขที่')).toHaveValue('');
  await ask.getByLabel('เลขที่').fill('8');
  await ask.getByRole('button', { name: 'บันทึกเลขที่ 8' }).click();
  await expect(last).toContainText('เลขที่ 8 · ชุดที่ 1 · 100 คะแนน');

  // กรรมการระบายขาดสอบ → ข้ามได้ ไม่บันทึก
  await up.setInputFiles(onetPhotoFile(1, [...seatNumber(code, 9)].map((d, i) => `seat:c${i}:${d}`).concat('proctor:absent', 'set:100'), { version: 2 }));
  await expect(ask).toContainText('ขาดสอบ', { timeout: 20_000 });
  await ask.getByRole('button', { name: 'ข้ามแผ่นนี้' }).click();

  // กระดาษแบบเดิมในห้องเดียวกัน
  await up.setInputFiles(onetPhotoFile(1, marksFor(1, [1, 0], k1)));
  await expect(last).toContainText('เลขที่ 10 · ชุดที่ 1 · 100 คะแนน', { timeout: 20_000 });
  await page.getByRole('button', { name: /ผลในห้อง/ }).click();
  await expect(page.getByTestId('onet-results-S01').locator('tbody tr')).toHaveCount(3);
});
