// READMEの Options にある6つ（contextMenuMode の3種類の動きは menu.spec.js）
const { test, expect, createSheet, tap, center, dragBy } = require('./support/helpers');

/** 枠の太さ。画面の細かさに合わせて、1pxより少し細くなることがある */
const borderWidth = (locator) => locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));

test.describe('オプション @touch', () => {
	test('既定の見た目: 白い30pxの丸に黒い枠、アイコンは32px', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.tap('B2');
		for (const handle of [sheet.topLeft, sheet.bottomRight]) {
			await expect(handle).toHaveCSS('width', '30px');
			await expect(handle).toHaveCSS('height', '30px');
			await expect(handle).toHaveCSS('background-color', 'rgb(255, 255, 255)');
			await expect(handle).toHaveCSS('border-top-color', 'rgb(0, 0, 0)');
			expect(await borderWidth(handle)).toBeCloseTo(1, 0);
		}
		await sheet.expectMenuOnScreen();
		await expect(sheet.menuItem(4)).toHaveCSS('font-size', '32px');
	});

	test('selectionHandleColor と selectionHandleBorder で、ハンドルの色と枠を変えられる', async ({ page }) => {
		const sheet = await createSheet(page, { options: { selectionHandleColor: 'rgb(255, 0, 0)', selectionHandleBorder: 'blue 3px solid' } });
		await sheet.tap('B2');
		await expect(sheet.bottomRight).toHaveCSS('background-color', 'rgb(255, 0, 0)');
		await expect(sheet.bottomRight).toHaveCSS('border-top-color', 'rgb(0, 0, 255)');
		expect(await borderWidth(sheet.bottomRight)).toBeCloseTo(3, 0);
	});

	for (const handleSize of [20, 48]) {
		test(`handleSize: ${handleSize} にしても、角に出て動かせる`, async ({ page }) => {
			const sheet = await createSheet(page, { options: { handleSize, selectionHandleBorder: 'none', contextMenuShowDelay: 60_000 } });
			await sheet.tap('B2');
			await expect(sheet.bottomRight).toHaveCSS('width', `${handleSize}px`);
			await sheet.expectHandlesOn('B2');
			await dragBy(page, sheet.bottomRight, 80 + handleSize - 20, 26 * 2 + handleSize - 13);
			await sheet.expectSelected('B2:C4');

			await tap(page, sheet.column('B'));
			await expect(sheet.resizer).toBeVisible();
			const zoom = await sheet.resizer.evaluate((el) => getComputedStyle(el).getPropertyValue('--rszHandleZoom'));
			expect(Number(zoom)).toBeCloseTo(handleSize / 30);
			const header = await sheet.column('B').boundingBox();
			expect(Math.abs((await center(sheet.resizer)).x - header.x - header.width)).toBeLessThanOrEqual(2);
		});
	}

	test('iconSize でアイコンの大きさを変えられる', async ({ page }) => {
		const sheet = await createSheet(page, { options: { iconSize: 24 } });
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await expect(sheet.menuItem(4)).toHaveCSS('font-size', '24px');
		expect((await sheet.menuItem(4).boundingBox()).width).toBeLessThanOrEqual(29);
	});

	test('contextMenuShowDelay で、メニューが出るまでの時間を変えられる', async ({ page }) => {
		const sheet = await createSheet(page, { options: { contextMenuShowDelay: 2000 } });
		await sheet.tap('B2');
		await page.waitForTimeout(700);
		await expect(sheet.menu).toBeHidden();
		await sheet.expectMenuOnScreen();
	});
});
