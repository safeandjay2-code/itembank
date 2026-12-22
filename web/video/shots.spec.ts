// ถ่ายภาพทุกขั้น + ตำแหน่งปุ่ม (px ของหน้าจอ) → out/*.png + shots.json
import { test, expect, type Page, type Locator } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { roomCode, seatNumber } from '../src/modules/onet/seatNumber';
import { loadSheets, loginAs, marksFor2, onetDemoKey, onetPhotoFile } from '../tests/e2e/onetTools';

const OUT = fileURLToPath(new URL('./out', import.meta.url));
mkdirSync(OUT, { recursive: true });
const VIDEO = join(tmpdir(), 'video-cam.y4m');
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${VIDEO}`] } });
const meta: Record<string, unknown> = {};
const EMAIL = 'teacher@example.com';
const CSS = '.banner{display:none!important} *{caret-color:transparent!important}';

async function shot(page: Page, name: string, targets: Array<Locator> = [], keepScroll = false) {
  await page.addStyleTag({ content: CSS });
  await page.evaluate(() => document.fonts.ready);
  if (targets[0] && !keepScroll) await targets[0].evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(350);
  const boxes = [];
  for (const t of targets) boxes.push(await t.boundingBox());
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  meta[name] = { boxes, vp: page.viewportSize(), hash: await page.evaluate(() => location.hash) };
  writeFileSync(join(OUT, 'shots.json'), JSON.stringify(meta, null, 1));
}
const go = (page: Page, h: string) => page.evaluate((x) => { location.hash = x; }, h);

/** คำตอบสมมติของห้อง: แต่ละคนผิดไม่เท่ากัน และหลายคนผิดข้อ 4 ไปทางเดียวกัน */
function answers(seat: number): string[] {
  const k = onetDemoKey(1);
  const wrong = new Set<number>();
  for (let i = 0; i < 15; i++) if ((seat * 7 + i * 5 + seat * i) % 11 < 1 + (seat % 4)) wrong.add(i);
  if (seat % 2 === 0) wrong.add(3);
  return k.map((a, i) => !wrong.has(i) ? a : i < 11 ? String((Number(a) % 4) + 1) : String((Number(a) + 10) % 1000).padStart(3, '0'));
}
const fill = (page: Page, room: string, seats: number[]) => page.evaluate(async ({ room, rows }) => {
  for (const [seatNo, a] of rows as Array<[number, string[]]>) await (window as any).__itembankDemo.onetSubmit({ roomId: room, setCode: 'S01', seatNo, answers: a, bubbledSet: '100', remarks: [] });
}, { room, rows: seats.map((s) => [s, answers(s)]) });

/** ภาพกระดาษคำตอบจากหน้าพิมพ์จริง (ฟอนต์จริง) + รอยดินสอ */
async function paper(page: Page, version: 1 | 2, marks: string[]): Promise<Buffer> {
  await go(page, `/onet/sets/S01/sheet${version === 2 ? '?form=new' : ''}`);
  const svg = page.getByTestId('onet-sheet').locator('svg').first();
  await expect(svg).toHaveAttribute('data-template', `ON${version}`);
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: 900, height: 1200 });
  const st = await page.addStyleTag({ content: '.topbar,.nav{display:none!important}.sheet-print{width:760px!important;max-width:none!important;box-shadow:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  await svg.evaluate((el, { version, marks }) => {
    const sh = (window as any).__itembankDemo.onetSheet('S01', version);
    const by = new Map(sh.bubbles.map((b: any) => [b.key, b]));
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    for (const k of marks) {
      const b: any = by.get(k); if (!b) throw new Error('ไม่มีวง ' + k);
      const e = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
      for (const [n, v] of Object.entries({ cx: b.x + 0.1, cy: b.y - 0.1, rx: b.r * 0.88, ry: b.r * 0.84, fill: '#2b2d33' })) e.setAttribute(n, String(v));
      g.appendChild(e);
    }
    el.appendChild(g);
  }, { version, marks });
  await page.waitForTimeout(300);
  const buf = await svg.screenshot();
  await st.evaluate((e) => (e as Element).remove());
  await page.setViewportSize(vp);
  return buf;
}

test.describe('คอม', () => {
  test.use({ viewport: { width: 1100, height: 688 }, deviceScaleFactor: 2.5 });
  test('หน้าจอคอมพิวเตอร์', async ({ page }) => {
    await loginAs(page, EMAIL);
    await expect(page.getByTestId('set-S06')).toBeVisible();
    await loadSheets(page);
    await shot(page, 'home', []);
    await shot(page, 'home-set1', [page.getByTestId('set-S01')]);
    await page.getByTestId('set-S01').click();
    await expect(page.getByTestId('set-actions')).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, 'set-exam', [page.getByRole('button', { name: 'ข้อสอบ (PDF)' })]);
    await shot(page, 'set-sheet', [page.getByRole('link', { name: 'พิมพ์กระดาษคำตอบ' }), page.getByRole('link', { name: 'กระดาษแบบใหม่ 2569' })]);
    await shot(page, 'set-slides', [page.getByRole('link', { name: 'เปิดสไลด์เฉลย' })]);
    await page.getByRole('link', { name: 'พิมพ์กระดาษคำตอบ' }).click();
    const bOld = page.getByRole('button', { name: 'แบบเดิม' }), bNew = page.getByRole('button', { name: 'แบบใหม่ 2569' });
    const print = page.getByRole('button', { name: 'พิมพ์', exact: true });
    await expect(bNew).toBeVisible();
    await shot(page, 'sheet-old', [bOld, print], true);
    await bNew.click();
    await expect(page.getByTestId('onet-new-tip')).toBeVisible();
    await shot(page, 'sheet-new', [bNew, print], true);

    const navRooms = page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'ห้องของฉัน' });
    await go(page, '/onet'); await expect(page.getByTestId('set-S01')).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, 'nav-rooms', [navRooms], true);
    await navRooms.click();
    const name = page.getByLabel('ชื่อห้องใหม่'), create = page.getByTestId('room-create');
    await expect(name).toBeVisible();
    await shot(page, 'room-empty', [name], true);
    await name.fill('ป.6/1 ปี 2569');
    await shot(page, 'room-named', [create], true);
    await create.click();
    await expect(page.getByTestId('onet-camera-start')).toBeVisible();
    const room = /rooms\/([^/]+)\/scan/.exec(page.url())![1];
    await shot(page, 'room-created', [navRooms], true);
    await navRooms.click();
    const card = page.getByTestId('room').first();
    await expect(card).toBeVisible();
    await shot(page, 'room-seats', [card.getByRole('link', { name: 'เลขที่นั่งสอบ' })], true);
    await card.getByRole('link', { name: 'เลขที่นั่งสอบ' }).click();
    const cnt = page.getByLabel('จำนวนนักเรียน');
    await expect(cnt).toBeVisible();
    await shot(page, 'seats-empty', [cnt], true);
    await cnt.fill('12');
    await expect(page.getByTestId('seat-sign')).toBeVisible();
    await shot(page, 'seats-count', [cnt], true);
    await shot(page, 'seats-sign', [print, page.getByRole('button', { name: 'ใบเซ็นชื่อ' })], true);
    await page.getByRole('button', { name: 'ป้ายติดโต๊ะ' }).click();
    await expect(page.getByTestId('seat-labels')).toBeVisible();
    await shot(page, 'seats-labels', [page.getByRole('button', { name: 'ป้ายติดโต๊ะ' }), print], true);

    // กระดาษที่ระบายแล้ว (ภาพใหญ่) + กระดาษเปล่าทั้งสองแบบ
    const seat = seatNumber(roomCode(room), 1);
    writeFileSync(join(OUT, 'paper-old.png'), await paper(page, 1, []));
    writeFileSync(join(OUT, 'paper-new.png'), await paper(page, 2, []));
    writeFileSync(join(OUT, 'paper-filled.png'), await paper(page, 2, marksFor2(1, seat, answers(1))));
    meta.seat = seat;
    meta.bubbles = await page.evaluate(() => { const s = (window as any).__itembankDemo.onetSheet('S01', 2); return { paper: s.paper, bubbles: s.bubbles }; });
    meta.bubblesOld = await page.evaluate(() => { const s = (window as any).__itembankDemo.onetSheet('S01', 1); return { paper: s.paper, bubbles: s.bubbles }; });

    // ผลสมมติทั้งห้อง → รายงาน
    await fill(page, room, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    await go(page, '/onet'); await expect(page.getByTestId('set-S01')).toBeVisible();
    await navRooms.click();
    await expect(card).toContainText('12 แผ่น');
    await shot(page, 'room-report', [card.getByRole('link', { name: 'รายงาน' })], true);
    await card.getByRole('link', { name: 'รายงาน' }).click();
    await expect(page.getByTestId('onet-set-avg')).toBeVisible();
    await shot(page, 'report-room', [page.getByRole('button', { name: 'ภาพรวมห้อง' })], true);
    await shot(page, 'report-weak', [page.getByTestId('onet-weak-topic')]);
    await shot(page, 'report-lures', [page.getByTestId('onet-lures')]);
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, 'report-tabstudents', [page.getByRole('button', { name: 'รายคน' })], true);
    await page.getByRole('button', { name: 'รายคน' }).click();
    const see = page.getByTestId('onet-students').getByRole('link', { name: 'ดู' }).first();
    await expect(see).toBeVisible();
    await shot(page, 'report-students', [see, page.getByTestId('onet-students')], true);
    await see.click();
    await expect(page.getByTestId('onet-focus')).toBeVisible();
    await shot(page, 'report-student', [page.getByTestId('onet-focus')], true);
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, 'report-excel', [page.getByTestId('onet-export')], true);
    await go(page, '/onet/sets/S01/slides');
    await expect(page.frameLocator('[data-testid=slides-frame]').locator('#t')).toBeVisible();
    await shot(page, 'slides', [page.getByRole('button', { name: 'เต็มจอ' })], true);
  });
});

test.describe('มือถือ', () => {
  test.use({ viewport: { width: 400, height: 820 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  test('หน้าจอมือถือ', async ({ page, context }) => {
    await context.grantPermissions(['camera']);
    await loginAs(page, EMAIL);
    await expect(page.getByTestId('set-S01')).toBeVisible();
    await loadSheets(page);
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'ห้องของฉัน' }).click();
    await page.getByLabel('ชื่อห้องใหม่').fill('ป.6/1 ปี 2569');
    await page.getByTestId('room-create').click();
    const start = page.getByTestId('onet-camera-start');
    await expect(start).toBeVisible();
    const room = /rooms\/([^/]+)\/scan/.exec(page.url())![1];
    const code = roomCode(room);
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name: 'ห้องของฉัน' }).click();
    const card = page.getByTestId('room').first();
    await shot(page, 'm-room', [card.getByRole('link', { name: 'สแกน' })]);
    await card.getByRole('link', { name: 'สแกน' }).click();
    await shot(page, 'm-start', [start]);

    // ภาพกล้องจำลอง (สี)
    const roomHash = await page.evaluate(() => location.hash);
    const png = await paper(page, 2, marksFor2(1, seatNumber(code, 1), answers(1)));
    const scene = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-9 -9 228 315"><rect x="-9" y="-9" width="228" height="315" fill="#8a7461"/>`
      + `<g transform="rotate(1.5 105 148)"><image width="210" height="297" preserveAspectRatio="none" href="data:image/png;base64,${png.toString('base64')}"/></g></svg>`;
    const im = new Resvg(scene, { fitTo: { mode: 'width', value: 1000 } }).render();
    const p = { rgba: im.pixels, w: im.width, h: im.height };
    await go(page, roomHash.slice(1));
    await expect(start).toBeVisible();
    writeColorY4m(VIDEO, p.rgba, p.w, p.h);
    await start.click();
    await page.waitForFunction(() => { const v = document.querySelector('video') as HTMLVideoElement; return v && v.videoWidth > 0; });
    await page.locator('.video-box').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(250);
    await shot(page, 'm-camera', [page.locator('.video-box')]);
    await expect(page.getByTestId('onet-last')).toContainText('เลขที่ 1 ', { timeout: 30_000 });
    await shot(page, 'm-scored', [page.getByTestId('onet-last')]);

    // เลขที่นั่งสอบผิด → ระบบถามครู
    await fill(page, room, [2, 3, 4, 5, 6, 7]);
    await go(page, '/onet/rooms'); await expect(card).toContainText('7 แผ่น');
    await go(page, `/onet/rooms/${room}/scan?tab=upload`);
    const s8 = seatNumber(code, 8);
    await page.getByTestId('onet-upload-input').setInputFiles(onetPhotoFile(1, marksFor2(1, s8.slice(0, 7) + ((Number(s8[7]) + 1) % 10), answers(8)), { version: 2 }));
    const ask = page.getByTestId('onet-ask');
    await expect(ask).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => scrollTo(0, 0));
    await ask.getByLabel('เลขที่').fill('8');
    await shot(page, 'm-ask', [ask, ask.getByRole('button', { name: /บันทึกเลขที่/ })]);
    await ask.getByRole('button', { name: /บันทึกเลขที่/ }).click();
    await expect(page.getByTestId('onet-last')).toContainText('เลขที่ 8');
    const rt = page.getByRole('button', { name: /ผลในห้อง/ });
    await shot(page, 'm-upload', [page.getByRole('button', { name: 'อัปโหลดภาพ/PDF' })]);
    await rt.click();
    await expect(page.getByTestId('onet-results-S01')).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, 'm-results', [rt, page.getByTestId('onet-results-S01')], true);
  });
});

function writeColorY4m(file: string, rgba: Uint8Array, w: number, h: number) {
  const W = w & ~1, H = h & ~1, y = Buffer.alloc(W * H), u = Buffer.alloc(W * H / 4), v = Buffer.alloc(W * H / 4);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = (r * w + c) * 4, R = rgba[i], G = rgba[i + 1], B = rgba[i + 2], Y = 0.299 * R + 0.587 * G + 0.114 * B;
    y[r * W + c] = Math.round(Y);
    if (!(r & 1) && !(c & 1)) { const k = (r >> 1) * (W >> 1) + (c >> 1); u[k] = Math.round(128 + 0.5 * (B - Y)); v[k] = Math.round(128 + 0.5 * (R - Y)); }
  }
  const f = Buffer.concat([Buffer.from('FRAME\n'), y, u, v]);
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), f, f]));
}
