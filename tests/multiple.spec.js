// 1つのスプレッドシートに複数のシート、1つのページに複数のスプレッドシート
const { test, expect, createSpreadsheet, table, widths, tap } = require('./support/helpers');

// 右下のハンドルがメニューの下に隠れないようにする（known-issues.spec.js の5）
const slow = { contextMenuShowDelay: 2000 };
const small = () => ({ data: table(4, 4), columns: widths(4) });

test.describe('複数のシート（タブ） @touch', () => {
	const openTab = async (page, index) => {
		const tab = page.locator('#sheet1 .jtabs-headers > div:not(.jtabs-border)').nth(index);
		await tap(page, tab);
		await expect(tab).toHaveClass(/jtabs-selected/);
	};

	test('タブを切り替えても、それぞれのシートで選んで広げられる', async ({ page }) => {
		const [first, second] = await createSpreadsheet(page, { worksheets: [small(), small()], config: { tabs: true }, options: slow });
		await openTab(page, 0);
		await first.tap('A1');
		await first.expectHandlesOn('A1');
		await first.dragHandle(first.bottomRight, 'B3');
		await first.expectSelected('A1:B3');

		await openTab(page, 1);
		await second.tap('B2');
		await second.expectHandlesOn('B2');
		await second.dragHandle(second.bottomRight, 'D3');
		await second.expectSelected('B2:D3');
		await second.expectMenuOnScreen();

		await openTab(page, 0);
		await first.tap('C2');
		await first.expectHandlesOn('C2');
	});
});

test.describe('1つのページに2つのスプレッドシート @touch', () => {
	test('それぞれで選んで広げられ、ハンドルは操作している方にだけ出る', async ({ page }) => {
		const [top] = await createSpreadsheet(page, { id: 'sheet1', worksheets: [small()], options: slow });
		const [bottom] = await createSpreadsheet(page, { id: 'sheet2', worksheets: [small()], options: slow });

		await top.tap('A1');
		await top.expectHandlesOn('A1');
		await bottom.tap('B2');
		await bottom.expectHandlesOn('B2');
		await expect(page.locator('#selHandleBR')).toHaveCount(1);
		await bottom.dragHandle(bottom.bottomRight, 'C4');
		await bottom.expectSelected('B2:C4');
		await top.expectSelected(null);

		await top.tap('B2');
		await top.dragHandle(top.bottomRight, 'D3');
		await top.expectSelected('B2:D3');
	});

	test('メニューは、操作している方の表に効く', async ({ page }) => {
		const [top] = await createSpreadsheet(page, { id: 'sheet1', worksheets: [small()] });
		const [bottom] = await createSpreadsheet(page, { id: 'sheet2', worksheets: [small()] });
		await top.tap('A1');
		await top.expectMenuOnScreen();
		await bottom.tap('A4');
		await bottom.expectMenuOnScreen();
		await expect(top.menu).toBeHidden();
		await tap(page, bottom.menuItem(1));
		await expect.poll(() => bottom.firstColumn()).toEqual(['A1', 'A2', 'A3', 'A4', '']);
		expect(await top.firstColumn()).toEqual(['A1', 'A2', 'A3', 'A4']);
	});

	test('見た目のオプションが、表ごとに分かれている', async ({ page }) => {
		const [top] = await createSpreadsheet(page, { id: 'sheet1', worksheets: [small()], options: { selectionHandleColor: 'rgb(255, 0, 0)' } });
		const [bottom] = await createSpreadsheet(page, { id: 'sheet2', worksheets: [small()], options: { selectionHandleColor: 'rgb(0, 0, 255)' } });
		await top.tap('A1');
		await expect(top.bottomRight).toHaveCSS('background-color', 'rgb(255, 0, 0)');
		await bottom.tap('A1');
		await expect(bottom.bottomRight).toHaveCSS('background-color', 'rgb(0, 0, 255)');
	});
});
