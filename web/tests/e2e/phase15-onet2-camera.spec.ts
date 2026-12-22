// กระดาษ O-NET แบบใหม่ (ON2): สแกนด้วยกล้อง (วิดีโอจำลอง)
import { test, expect } from '@playwright/test';
import { FAKE_VIDEO, writeY4m } from './scanTools';
import { roomCode, seatNumber } from '../../src/modules/onet/seatNumber';
import { loadSheets, loginAs, marksFor2, onetDemoKey, onetPhoto } from './onetTools';

const VIDEO = FAKE_VIDEO.replace('.y4m', '-onet2.y4m');
test.use({ launchOptions: {
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${VIDEO}`],
} });

test('ส่องกระดาษแบบใหม่ → บันทึกเอง ไม่ซ้ำ', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await loginAs(page, 'onet@itembank.local');
  await loadSheets(page);
  await page.getByTestId('go-rooms').click();
  await page.getByLabel('ชื่อห้องใหม่').fill('ห้องกล้องแบบใหม่');
  await page.getByTestId('room-create').click();
  await expect(page.getByTestId('onet-camera-start')).toBeVisible();
  const id = /rooms\/([^/]+)\/scan/.exec(page.url())![1];
  const shot = onetPhoto(2, marksFor2(2, seatNumber(roomCode(id), 12), onetDemoKey(2)), { rotate: 3, widthPx: 1000, version: 2 });
  writeY4m(VIDEO, shot.rgba, shot.w, shot.h);
  await page.getByTestId('onet-camera-start').click();
  await expect(page.getByTestId('onet-last')).toContainText('เลขที่ 12 · ชุดที่ 2 · 100 คะแนน', { timeout: 30_000 });
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('onet-ask')).toHaveCount(0);
  await expect(page.getByTestId('onet-scan-meta')).toContainText('บันทึกแล้ว 1 แผ่น');
});
