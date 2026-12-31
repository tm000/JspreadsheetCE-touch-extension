// マウスで使うときに、拡張機能が邪魔をしないか
const { test, expect, createSheet, table, center } = require('./support/helpers');

test.describe('マウスでの操作 @mouse', () => {
	const click = async (page, locator) => {
		const { x, y } = await center(locator);
		await page.mouse.click(x, y);
	};

	test('クリックで選んでも、ハンドルもメニューも出ない', async ({ page }) => {
		const sheet = await createSheet(page);
		await click(page, sheet.cell('B2'));
		await sheet.expectSelected('B2');
		await page.waitForTimeout(700);
		await sheet.expectNoHandles();
		await expect(sheet.menu).toBeHidden();
	});

	test('ドラッグで範囲を選べる', async ({ page }) => {
		const sheet = await createSheet(page);
		const from = await center(sheet.cell('A2'));
		const to = await center(sheet.cell('C4'));
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(to.x, to.y, { steps: 5 });
		await page.mouse.up();
		await sheet.expectSelected('A2:C4');
		await sheet.expectNoHandles();
	});

	test('列の見出しをクリックしても、幅を変えるハンドルは出ない', async ({ page }) => {
		const sheet = await createSheet(page);
		await click(page, sheet.column('B'));
		await sheet.expectSelected('B1:B6');
		await sheet.expectNoHandles();
	});

	test('列の境目をドラッグして幅を変えられる', async ({ page }) => {
		const sheet = await createSheet(page);
		const box = await sheet.column('B').boundingBox();
		const y = box.y + box.height / 2;
		await page.mouse.move(box.x + box.width - 3, y);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width + 37, y, { steps: 5 });
		await page.mouse.up();
		await expect.poll(async () => (await sheet.size(sheet.column('B'))).width - box.width).toBeCloseTo(40, -0.7);
	});

	test('ダブルクリックで編集し、Enterで保存できる', async ({ page }) => {
		const sheet = await createSheet(page);
		const { x, y } = await center(sheet.cell('B2'));
		await page.mouse.dblclick(x, y);
		await expect.poll(() => sheet.isEditing()).toBe(true);
		await page.keyboard.press('ControlOrMeta+a');
		await page.keyboard.type('new');
		await page.keyboard.press('Enter');
		await expect.poll(() => sheet.value('B2')).toBe('new');
	});

	for (const [contextMenuMode, text] of [['icon', 'content_copy'], ['normal', 'Copy'], ['expand', 'Copy']]) {
		test(`右クリックでメニューが開き、操作できる（${contextMenuMode}）`, async ({ page }) => {
			const sheet = await createSheet(page, { data: table(4, 3), options: { contextMenuMode } });
			const { x, y } = await center(sheet.cell('B2'));
			await page.mouse.click(x, y, { button: 'right' });
			await sheet.expectMenuOnScreen();
			await expect(sheet.menu).toContainText(text);
			await click(page, sheet.menuItem(0));
			await expect.poll(() => sheet.firstColumn()).toEqual(['A1', '', 'A2', 'A3']);
			await expect(sheet.menu).toBeHidden();
		});
	}
});

test('指で選んだあとにマウスでクリックすると、ハンドルが消える @mouse @touch', async ({ page }) => {
	const sheet = await createSheet(page, { options: { contextMenuShowDelay: 60_000 } });
	await sheet.tap('B2');
	await sheet.expectHandlesOn('B2');
	const { x, y } = await center(sheet.cell('C4'));
	await page.mouse.click(x, y);
	await sheet.expectSelected('C4');
	await sheet.expectNoHandles();
});
