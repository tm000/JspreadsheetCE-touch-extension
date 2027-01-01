// スクロールや固定列、画面の回転のあとも、ハンドルが正しい位置に出るか
const { test, expect, createSheet, table, tap, center, dragBy, scrollPage } = require('./support/helpers');

const big = { data: table(10, 60), worksheet: { tableOverflow: true, tableWidth: '340px', tableHeight: '300px' } };
const quiet = { contextMenuShowDelay: 60_000 };

test.describe('ハンドルの位置 @touch', () => {
	test('縦と横にスクロールしたあとに選んでも、角に出る', async ({ page }) => {
		const sheet = await createSheet(page, { ...big, options: quiet });
		await sheet.tap('A1');
		await sheet.scroll({ left: 170, top: 260 });
		await sheet.tap('E15');
		await sheet.expectSelected('E15');
		await sheet.expectHandlesOn('E15');
		await sheet.dragHandle(sheet.bottomRight, 'F17');
		await sheet.expectSelected('E15:F17');
		await sheet.expectHandlesOn('E15', 'F17');
	});

	test('選んだあとにスクロールしても、角から離れない', async ({ page }) => {
		const sheet = await createSheet(page, { ...big, options: quiet });
		await sheet.tap('C6');
		await sheet.expectSelected('C6');
		await sheet.scroll({ left: 60, top: 40 });
		await sheet.expectHandlesOn('C6');
	});

	test('固定列（freezeColumns）のセルを選んで横にスクロールしても、角から離れない', async ({ page }) => {
		const sheet = await createSheet(page, { ...big, worksheet: { ...big.worksheet, freezeColumns: 2 }, options: quiet });
		await sheet.tap('A4');
		await sheet.expectSelected('A4');
		await sheet.scroll({ left: 200, top: 0 });
		await sheet.expectHandlesOn('A4');
	});

	test('横にスクロールしたあとでも、列の幅を変えられる', async ({ page }) => {
		const sheet = await createSheet(page, { ...big, options: quiet });
		await sheet.tap('A1');
		await sheet.scroll({ left: 170, top: 0 });
		await tap(page, sheet.column('E'));
		await expect(sheet.resizer).toBeVisible();
		const column = await sheet.column('E').boundingBox();
		expect(Math.abs((await center(sheet.resizer)).x - column.x - column.width)).toBeLessThanOrEqual(2);
		await dragBy(page, sheet.resizer, 30, 0);
		await expect.poll(async () => (await sheet.size(sheet.column('E'))).width - column.width).toBeCloseTo(30, -0.7);
	});

	test('縦にスクロールしたあとでも、行の高さを変えられる', async ({ page }) => {
		const sheet = await createSheet(page, { ...big, options: quiet });
		await sheet.tap('A1');
		await sheet.scroll({ left: 0, top: 260 });
		await tap(page, sheet.row(15));
		await expect(sheet.resizer).toBeVisible();
		const row = await sheet.row(15).boundingBox();
		await dragBy(page, sheet.resizer, 0, 30);
		await expect.poll(async () => (await sheet.size(sheet.row(15))).height - row.height).toBeCloseTo(30, -0.7);
	});

	test('ページをスクロールしても、見出しが見えている間は、選んで広げられる', async ({ page }) => {
		const sheet = await createSheet(page, { data: table(4, 60), options: quiet });
		await scrollPage(page, 40);
		await sheet.tap('B5');
		await sheet.expectSelected('B5');
		await sheet.expectHandlesOn('B5');
		await sheet.dragHandle(sheet.bottomRight, 'C7');
		await sheet.expectSelected('B5:C7');
	});

	test('画面を横向きにしたあとも、角に出る', async ({ page }) => {
		test.skip(process.env.JTE_SAFARI === 'ios', 'iPhoneシミュレータのSafariは、テストから回転できない');
		const sheet = await createSheet(page, { options: quiet });
		await sheet.tap('B2');
		if (page.rotate) {
			await page.rotate();
		} else {
			const { width, height } = page.viewportSize();
			await page.setViewportSize({ width: height, height: width });
		}
		await sheet.expectHandlesOn('B2');
		await sheet.dragHandle(sheet.bottomRight, 'C4');
		await sheet.expectSelected('B2:C4');
	});
});
