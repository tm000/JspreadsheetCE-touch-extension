// セルの選択と、選択範囲を変える2つのハンドル
const { test, expect, createSheet: create, table, tapOutside, longPress, dragBy } = require('./support/helpers');

// 右下のハンドルはメニューの下に隠れることがある（known-issues.spec.js の5）ので、メニューが出ないようにしておく
const createSheet = (page, settings) => create(page, { options: { contextMenuShowDelay: 60_000 }, ...settings });

test.describe('選択とハンドル @touch', () => {
	test('セルをタップすると、左上と右下の角にハンドルが出る', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		await sheet.expectSelected('B2');
		await sheet.expectHandlesOn('B2');
		await expect(sheet.resizer).toBeHidden();
		expect(await sheet.isEditing()).toBe(false);
	});

	test('別のセルをタップすると、ハンドルがそこへ移る', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		await sheet.expectHandlesOn('B2');
		await sheet.tap('D5');
		await sheet.expectSelected('D5');
		await sheet.expectHandlesOn('D5');
	});

	test('表の外をタップすると、選択とハンドルが消える', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		await sheet.expectHandlesOn('B2');
		await tapOutside(page);
		await sheet.expectSelected(null);
		await sheet.expectNoHandles();
	});

	test('右下のハンドルを動かすと、右と下へ広がる', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		await sheet.dragHandle(sheet.bottomRight, 'D5');
		await sheet.expectSelected('B2:D5');
		await sheet.expectHandlesOn('B2', 'D5');
		await expect(sheet.cell('C3')).toHaveClass(/highlight/);
		await expect(sheet.cell('A1')).not.toHaveClass(/highlight/);
	});

	test('左上のハンドルを動かすと、左と上へ広がる', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('C4');
		await sheet.dragHandle(sheet.topLeft, 'A2');
		await sheet.expectSelected('A2:C4');
		await sheet.expectHandlesOn('A2', 'C4');
	});

	test('横だけ、縦だけにも広げられる', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('A3');
		await sheet.dragHandle(sheet.bottomRight, 'C3');
		await sheet.expectSelected('A3:C3');
		await sheet.tap('B1');
		await sheet.dragHandle(sheet.bottomRight, 'B4');
		await sheet.expectSelected('B1:B4');
	});

	test('広げた範囲を、両方のハンドルで縮められる', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('A1');
		await sheet.dragHandle(sheet.bottomRight, 'D6');
		await sheet.expectSelected('A1:D6');
		await sheet.dragHandle(sheet.bottomRight, 'C4');
		await sheet.expectSelected('A1:C4');
		await sheet.dragHandle(sheet.topLeft, 'B3');
		await sheet.expectSelected('B3:C4');
		await sheet.expectHandlesOn('B3', 'C4');
	});

	test('表の端を越えて動かしても、範囲は表の中に収まる', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('C5');
		await dragBy(page, sheet.bottomRight, 90, 150);
		await sheet.expectSelected('C5:D6');
		await sheet.expectHandlesOn('C5', 'D6');
	});

	test('ハンドルを動かしても、値は変わらず、画面も表もスクロールしない', async ({ page }) => {
		const sheet = await createSheet(page, {
			data: table(8, 60),
			worksheet: { tableOverflow: true, tableWidth: '340px', tableHeight: '300px' },
		});
		await sheet.tap('C5');
		await sheet.dragHandle(sheet.topLeft, 'A2');
		await sheet.expectSelected('A2:C5');
		expect(await sheet.value('A2')).toBe('A2');
		expect(await sheet.content.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([0, 0]);
		expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
	});

	test('隠した列があっても、見えている列の角にハンドルが出る', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.call('hideColumn', 2);
		await sheet.tap('B2');
		await sheet.dragHandle(sheet.bottomRight, 'D3');
		await sheet.expectSelected('B2:D3');
		await sheet.expectHandlesOn('B2', 'D3');
	});

	test('長押しすると編集が始まり、別のセルをタップすると保存される', async ({ page }) => {
		const sheet = await createSheet(page);
		await longPress(page, sheet.cell('B2'));
		await expect.poll(() => sheet.isEditing()).toBe(true);
		await sheet.cell('B2').locator('input').evaluate((input) => { input.value = 'new'; });
		await sheet.tap('B4');
		await expect.poll(() => sheet.value('B2')).toBe('new');
		await sheet.expectSelected('B4');
		await sheet.expectHandlesOn('B4');
	});
});
