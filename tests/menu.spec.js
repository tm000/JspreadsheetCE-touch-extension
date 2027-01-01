// セルを選んだときに出るメニュー（contextMenuMode の3種類）
const { test, expect, createSheet, table, tap, tapOutside } = require('./support/helpers');

// タップしたときのメニューと、ハンドルを離したときのメニューを取り違えないよう、ゆっくり出す
const slow = { contextMenuShowDelay: 2000 };
// アイコンの並びでの番号
const ICON = { insertBefore: 0, insertAfter: 1, deleteRows: 2, copy: 4, close: 8 };

test.afterEach(async ({ page }, info) => {
	if (info.status === info.expectedStatus) return;
	const out = await page.evaluate(() => {
		const m = document.querySelector('#sheet1 .jss_contextmenu');
		const w = window.sheets && window.sheets.sheet1[0];
		return JSON.stringify({ dbg: window.dbg, cls: m.className, style: m.getAttribute('style'), n: m.children.length, disp: getComputedStyle(m).display, rect: m.getBoundingClientRect(), edition: !!(w && w.edition), sel: w && w.selectedCell, cur: !!window.jspreadsheet.current, focus: document.hasFocus(), vis: document.visibilityState, active: document.activeElement.outerHTML.slice(0, 80) }, null, 1);
	}, null);
	console.log('DIAG ' + info.title + '\n' + out);
});

test.describe('アイコンの並び（icon、既定） @touch', () => {
	test('セルをタップすると、アイコンが横に並んで出る', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await expect(sheet.menu.locator('div:not(.header)')).toHaveCount(9);
		await expect(sheet.menuItem(ICON.copy)).toHaveText('content_copy');
		await expect(sheet.menuItem(ICON.close)).toHaveText('close');
		const first = await sheet.menuItem(0).boundingBox();
		const last = await sheet.menuItem(ICON.close).boundingBox();
		expect(Math.abs(first.y - last.y)).toBeLessThanOrEqual(1);
		expect((await sheet.menu.boundingBox()).height).toBeCloseTo(46, 0);
		await sheet.expectHandlesOn('B2');
	});

	test('行を追加するアイコンで、選んだ行の上と下に行が増える', async ({ page }) => {
		const sheet = await createSheet(page, { data: table(4, 3) });
		await sheet.tap('A2');
		await sheet.expectMenuOnScreen();
		await tap(page, sheet.menuItem(ICON.insertBefore));
		await expect.poll(() => sheet.firstColumn()).toEqual(['A1', '', 'A2', 'A3']);
		await expect(sheet.menu).toBeHidden();

		await page.waitForTimeout(500); // 続けて触れて、ダブルタップ（編集）にならないようにする
		await sheet.tap('A1');
		await sheet.expectMenuOnScreen();
		await tap(page, sheet.menuItem(ICON.insertAfter));
		await expect.poll(() => sheet.firstColumn()).toEqual(['A1', '', '', 'A2', 'A3']);
	});

	test('ハンドルで広げた範囲の行をまとめて消せる', async ({ page }) => {
		const sheet = await createSheet(page, { options: slow });
		await sheet.tap('A2');
		await sheet.dragHandle(sheet.bottomRight, 'B4');
		await sheet.expectSelected('A2:B4');
		await sheet.expectMenuOnScreen();
		await tap(page, sheet.menuItem(ICON.deleteRows));
		await expect.poll(() => sheet.firstColumn()).toEqual(['A1', 'A5', 'A6']);
	});

	test('コピーのアイコンで、選んだ範囲がコピーされる', async ({ page }) => {
		const sheet = await createSheet(page, { options: slow });
		await sheet.tap('B2');
		await sheet.dragHandle(sheet.bottomRight, 'C3');
		await sheet.expectMenuOnScreen();
		await tap(page, sheet.menuItem(ICON.copy));
		await expect(sheet.cell('B2')).toHaveClass(/copying/);
		await expect(sheet.cell('C3')).toHaveClass(/copying/);
		await expect(sheet.cell('D4')).not.toHaveClass(/copying/);
		await expect(sheet.menu).toBeHidden();
	});

	test('閉じるアイコンでメニューだけが閉じ、選択は残る', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await tap(page, sheet.menuItem(ICON.close));
		await expect(sheet.menu).toBeHidden();
		await sheet.expectSelected('B2');
		expect(await sheet.firstColumn()).toHaveLength(6);
	});

	test('一度閉じたあと、もう一度セルをタップするとまた出る', async ({ page }) => {
		const sheet = await createSheet(page);
		for (const name of ['A1', 'D6', 'A1']) {
			await sheet.tap(name);
			await sheet.expectMenuOnScreen();
			await tap(page, sheet.menuItem(ICON.close));
			await expect(sheet.menu).toBeHidden();
			await page.waitForTimeout(500);
		}
	});
});

test.describe('ふつうのメニュー（normal） @touch', () => {
	test('セルをタップすると、文字のメニューが出て操作できる', async ({ page }) => {
		const sheet = await createSheet(page, { data: table(4, 3), options: { contextMenuMode: 'normal' } });
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await expect(sheet.menuItem(0)).toHaveText('Insert a new row before');
		await tap(page, sheet.menuItem(0));
		await expect.poll(() => sheet.firstColumn()).toEqual(['A1', '', 'A2', 'A3']);
		await expect(sheet.menu).toBeHidden();
	});
});

test.describe('ボタンから開くメニュー（expand） @touch', () => {
	test('セルをタップすると「･･･」だけが出て、押すとメニューが開く', async ({ page }) => {
		const sheet = await createSheet(page, { data: table(4, 3), options: { contextMenuMode: 'expand' } });
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await expect(sheet.menu.locator('div:not(.header)')).toHaveCount(1);
		await expect(sheet.menuItem(0)).toHaveText('･･･');
		await tap(page, sheet.menuItem(0));
		await expect(sheet.menuItem(0)).toHaveText('Insert a new row before');
		await sheet.expectMenuOnScreen();
		await page.waitForTimeout(300); // 開いた直後に閉じないこと
		await expect(sheet.menu).toBeVisible();
		await tap(page, sheet.menuItem(1));
		await expect.poll(() => sheet.firstColumn()).toEqual(['A1', 'A2', '', 'A3']);
	});
});

test.describe('メニューの出方 @touch', () => {
	for (const contextMenuMode of ['icon', 'normal', 'expand']) {
		test(`画面の右下の端でも、はみ出さない（${contextMenuMode}）`, async ({ page }) => {
			const height = await page.goto('/tests/support/fixture.html').then(() => page.evaluate(() => window.innerHeight));
			const width = await page.evaluate(() => window.innerWidth);
			const sheet = await createSheet(page, {
				data: table(4, Math.floor((height - 100) / 26)),
				columns: Array.from({ length: 4 }, () => ({ width: Math.floor((width - 80) / 4) })),
				options: { contextMenuMode },
			});
			await sheet.tap(`D${Math.floor((height - 130) / 26)}`);
			await sheet.expectMenuOnScreen();
		});
	}

	test('ハンドルを離すと、メニューが出る', async ({ page }) => {
		const sheet = await createSheet(page, { options: slow });
		await sheet.tap('A1');
		await sheet.dragHandle(sheet.bottomRight, 'C4');
		await sheet.expectSelected('A1:C4');
		await expect(sheet.menu).toBeHidden();
		await sheet.expectMenuOnScreen();
	});

	test('メニューが出ているときに表の外をタップすると、メニューが閉じる', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await tapOutside(page);
		await expect(sheet.menu).toBeHidden();
	});

	test('表の設定 contextMenu で作った項目も、アイコンで出て動く', async ({ page }) => {
		await page.goto('/tests/support/fixture.html');
		await page.evaluate(() => {
			window.config = {
				contextMenu: () => [{ title: 'My menu', icon: 'star', onclick: () => { window.clicked = true; } }],
			};
		});
		const sheet = await createSheet(page, { useWindowConfig: true });
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await expect(sheet.menuItem(0)).toHaveText('star');
		await tap(page, sheet.menuItem(0));
		await expect.poll(() => page.evaluate(() => window.clicked)).toBe(true);
	});
});
