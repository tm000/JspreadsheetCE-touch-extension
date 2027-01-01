// Androidエミュレータの画面に、Androidの機能（adb）で本当に触れる。
// ブラウザに合図を送るほかのテストと違い、Android自身の「長押し」や「スクロール」の判断も通る。
const { execFileSync } = require('child_process');
const { test, expect, createSheet, table, center } = require('./support/helpers');
const { adb } = require('./support/android');

const quiet = { contextMenuShowDelay: 60_000 };
let screen; // ページの座標を、画面の座標に直すための値

const input = (...args) => adb('shell', 'input', ...args.map((v) => (typeof v === 'number' ? String(Math.round(v)) : v)));

/** 画面の決まった1点に触れ、ページに届いた座標と比べて、ずれと倍率を求める */
test.beforeEach(async ({ page }) => {
	if (screen) return;
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => addEventListener('touchstart', (e) => { window.touched = [e.touches[0].clientX, e.touches[0].clientY]; }));
	await expect(async () => {
		input('tap', 540, 1400);
		await page.waitForFunction(() => window.touched, null, { timeout: 3000 });
	}).toPass({ timeout: 60_000 });
	const [x, y] = await page.evaluate(() => window.touched);
	const scale = await page.evaluate(() => window.devicePixelRatio);
	screen = ({ x: px, y: py }) => [540 + (px - x) * scale, 1400 + (py - y) * scale];
	await page.goto('about:blank');
});

const tap = async (locator) => input('tap', ...screen(await center(locator)));
const longPress = async (locator) => {
	const point = screen(await center(locator));
	input('swipe', ...point, ...point, 1000);
};
/** 要素の中央を押し、(dx, dy) だけ動かして離す */
const swipe = async (locator, dx, dy, ms = 800) => {
	const from = await center(locator);
	input('swipe', ...screen(from), ...screen({ x: from.x + dx, y: from.y + dy }), ms);
};

test('画面に触れてセルを選ぶと、ハンドルとメニューが出て操作できる @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 3) });
	await tap(sheet.cell('B2'));
	await sheet.expectSelected('B2');
	await sheet.expectHandlesOn('B2');
	await sheet.expectMenuOnScreen();
	await tap(sheet.menuItem(0));
	await expect.poll(() => sheet.firstColumn()).toEqual(['A1', '', 'A2', 'A3']);
	await expect(sheet.menu).toBeHidden();
});

test('画面の上でハンドルを動かすと範囲が広がり、ページは動かない @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 60), options: quiet });
	await tap(sheet.cell('B6'));
	await sheet.expectHandlesOn('B6');
	await swipe(sheet.topLeft, -90, -26 * 3 - 10);
	await sheet.expectSelected('A3:B6');
	await sheet.expectHandlesOn('A3', 'B6');
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('画面の上で列の幅と行の高さを変えられる @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await tap(sheet.column('B'));
	await expect(sheet.resizer).toBeVisible();
	const column = await sheet.size(sheet.column('B'));
	await swipe(sheet.resizer, 40, 0);
	await expect.poll(async () => (await sheet.size(sheet.column('B'))).width - column.width).toBeCloseTo(40, -0.7);
	await tap(sheet.row(3));
	await expect(sheet.resizer).toHaveClass(/rotate90/);
	const row = await sheet.size(sheet.row(3));
	await swipe(sheet.resizer, 0, 40);
	await expect.poll(async () => (await sheet.size(sheet.row(3))).height - row.height).toBeCloseTo(40, -0.7);
});

test('選んであるセルを長押しすると編集が始まり、指を離しても続く @touch', async ({ page }) => {
	const sheet = await createSheet(page, { options: quiet });
	await tap(sheet.cell('B2'));
	await sheet.expectHandlesOn('B2');
	await page.waitForTimeout(1000); // 続けて触れて、ダブルタップにならないようにする
	await longPress(sheet.cell('B2'));
	await page.waitForTimeout(500);
	expect(await sheet.isEditing()).toBe(true);
	await sheet.expectSelected('B2');
});

test('列の見出しを長押しすると、列のメニューが開く @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await longPress(sheet.column('C'));
	await expect(sheet.menu).toBeVisible();
	await expect(sheet.menu.locator('div:not(.header)')).toHaveCount(11);
});

test('画面の上で表を指ではじくと、表がスクロールする @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 60), worksheet: { tableOverflow: true, tableWidth: '340px', tableHeight: '300px' }, options: quiet });
	await tap(sheet.cell('B2'));
	await sheet.expectHandlesOn('B2');
	await swipe(sheet.cell('B9'), 0, -150, 300);
	await expect.poll(() => sheet.content.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
});

test('列の見出しを長押しして出るアイコンが、画面に収まる（直した不具合の19） @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await longPress(sheet.column('C'));
	await sheet.expectMenuOnScreen();
	await expect(sheet.menuItem(10)).toHaveText('close');
});

test('選んであるセルを長押しすると、メニューは消えて編集だけが残る（直した不具合の7） @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await tap(sheet.cell('B2'));
	await sheet.expectMenuOnScreen();
	await page.waitForTimeout(1000);
	await longPress(sheet.cell('B2'));
	await page.waitForTimeout(700);
	expect([await sheet.isEditing(), await sheet.menu.boundingBox()]).toEqual([true, null]);
});

// 選んでいないセルの長押しは、Android自身がメニューを開き、Jspreadsheetは編集を始めない。拡張機能がなくても同じ
test('選んでいないセルを長押しすると、メニューだけが出る @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await longPress(sheet.cell('B2'));
	await sheet.expectMenuOnScreen();
	expect(await sheet.isEditing()).toBe(false);
});

test.afterEach(async ({}, testInfo) => {
	if (testInfo.status === testInfo.expectedStatus) return;
	const body = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7, timeout: 30_000 });
	await testInfo.attach('エミュレータの画面', { body, contentType: 'image/png' });
});
