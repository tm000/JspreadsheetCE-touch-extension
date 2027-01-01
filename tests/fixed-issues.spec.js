// 前にあった不具合が、また起きないか。番号は tests/README.md の「直した不具合」と同じ。
const { test, expect, Sheet, createSheet, createSpreadsheet, table, widths, center, touch, line, tap, tapOutside, longPress, dragBy, scrollPage } = require('./support/helpers');

const small = () => ({ data: table(4, 4), columns: widths(4) });
const scrolling = { data: table(10, 60), worksheet: { tableOverflow: true, tableWidth: '340px', tableHeight: '300px' } };
// メニューが関係ないテストでは、出ないようにしておく
const quiet = { contextMenuShowDelay: 60_000 };

/** 関数を含む contextMenu の設定で表を作る */
async function createWithMenu(page, items) {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate((list) => { window.config = { contextMenu: () => list.map((item) => ({ ...item })) }; }, items);
	return createSheet(page, { useWindowConfig: true });
}

test('1 ページをスクロールして見出しが画面の上に張り付いているときも、ハンドルが選んだセルの角に出る @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 60), options: quiet });
	await scrollPage(page, 300);
	await sheet.tap('B20');
	await sheet.expectSelected('B20');
	await sheet.expectHandlesOn('B20');
});

test('2 表を縦にスクロールしたあとも、列の幅を変えるハンドルが見出しに出る @touch', async ({ page }) => {
	const sheet = await createSheet(page, { ...scrolling, options: quiet });
	await sheet.tap('A1');
	await sheet.scroll({ left: 0, top: 260 });
	await tap(page, sheet.column('B'));
	await expect(sheet.resizer).toBeVisible();
	const header = await center(sheet.column('B'));
	expect(Math.abs((await center(sheet.resizer)).y - header.y)).toBeLessThanOrEqual(5);

	const before = await sheet.size(sheet.column('B'));
	await dragBy(page, sheet.resizer, 40, 0);
	await expect.poll(async () => (await sheet.size(sheet.column('B'))).width - before.width).toBeCloseTo(40, -0.7);
});

test('2b 見出しを選んだあとにページをスクロールしても、列の幅を変えるハンドルが見出しから離れない @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 60), options: quiet });
	await tap(page, sheet.column('B'));
	await expect(sheet.resizer).toBeVisible();
	await scrollPage(page, 300);
	const header = await center(sheet.column('B'));
	expect(Math.abs((await center(sheet.resizer)).y - header.y)).toBeLessThanOrEqual(5);
});

test('3a 表を開いた直後、セルを選ぶ前にスクロールしてもエラーにならない', async ({ page, pageErrors }) => {
	const sheet = await createSheet(page, scrolling);
	await sheet.scroll({ left: 0, top: 100 });
	await page.waitForTimeout(300);
	expect(pageErrors).toEqual([]);
});

test('3b 表の外をタップしたあとにスクロールしてもエラーにならない @touch', async ({ page, pageErrors }) => {
	const sheet = await createSheet(page, scrolling);
	await sheet.tap('B2');
	await tapOutside(page);
	await sheet.expectSelected(null);
	await sheet.scroll({ left: 0, top: 100 });
	await page.waitForTimeout(300);
	expect(pageErrors).toEqual([]);
});

test('4a createWorksheet でシートを追加してもエラーにならない', async ({ page }) => {
	const [first] = await createSpreadsheet(page, { worksheets: [small()], config: { tabs: true } });
	await first.call('createWorksheet', small());
});

test('4b 「＋」で追加したシートでも、タップするとハンドルがセルの角に出る @touch', async ({ page }) => {
	await createSpreadsheet(page, { worksheets: [small()], config: { tabs: true } });
	await tap(page, page.locator('#sheet1 .jtabs-add'));
	const added = new Sheet(page, 'sheet1', 1);
	await expect(added.cell('B2')).toBeVisible();
	await added.tap('B2');
	await added.expectSelected('B2');
	await added.expectHandlesOn('B2');
	await added.expectMenuOnScreen();
});

test('4c createWorksheet で追加したシートでも、選んで広げられる @touch', async ({ page }) => {
	const [first] = await createSpreadsheet(page, { worksheets: [small()], config: { tabs: true }, options: quiet });
	await first.call('createWorksheet', small());
	const added = new Sheet(page, 'sheet1', 1);
	await expect(added.cell('B2')).toBeVisible();
	await added.tap('B2');
	await added.expectHandlesOn('B2');
	await added.dragHandle(added.bottomRight, 'C4');
	await added.expectSelected('B2:C4');
});

for (const contextMenuMode of ['icon', 'normal', 'expand']) {
	test(`5 メニューが出ていても、両方のハンドルをつかめる（${contextMenuMode}） @touch`, async ({ page }) => {
		const sheet = await createSheet(page, { options: { contextMenuMode } });
		const touched = async (handle) => page.evaluate(({ x, y }) => document.elementFromPoint(x, y).id, await center(handle));
		for (const name of ['A1', 'B4']) {
			await sheet.tap(name);
			await sheet.expectMenuOnScreen();
			expect(await touched(sheet.topLeft)).toBe('selHandleTL');
			expect(await touched(sheet.bottomRight)).toBe('selHandleBR');
			await tapOutside(page);
			await expect(sheet.menu).toBeHidden();
			await page.waitForTimeout(500);
		}
	});
}

test('6 指で表をスクロールしただけでは、メニューが出ない @touch', async ({ page }) => {
	test.skip(process.env.JTE_SAFARI === 'ios', 'iPhoneシミュレータでは、指でスクロールしている間、テストからの命令が届かなくなる');
	const sheet = await createSheet(page, scrolling);
	const from = await center(sheet.cell('B9'));
	await touch(page, line(from, { x: from.x, y: from.y - 120 }, 15));
	await page.waitForTimeout(1000);
	await expect(sheet.menu).toBeHidden();
});

test('7 長押しで編集を始めたとき、メニューが重ならず、指を離しても編集が続く @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await longPress(page, sheet.cell('B2'));
	await page.waitForTimeout(500);
	expect([await sheet.isEditing(), await sheet.menu.boundingBox()]).toEqual([true, null]);
});

test('7b 編集できないセルを長押ししたときは、指を離すとメニューが出る @touch', async ({ page, pageErrors }) => {
	const sheet = await createSheet(page, { columns: widths(4).map((column) => ({ ...column, readOnly: true })) });
	await longPress(page, sheet.cell('B2'));
	await sheet.expectMenuOnScreen();
	expect(await sheet.isEditing()).toBe(false);
	// 編集できないセルを長押しすると、Jspreadsheet 5.0.0 自身がエラーを出す（拡張機能がなくても同じ）
	if (pageErrors.length === 1 && /children|tagName/.test(pageErrors[0])) pageErrors.length = 0;
});

test('8 表の外をタップしたあと、最初のタップでもメニューが出る @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await sheet.tap('B2');
	await tapOutside(page);
	await sheet.expectSelected(null);
	await page.waitForTimeout(800);
	await sheet.tap('B2');
	await sheet.expectSelected('B2');
	await expect(sheet.menu).toBeVisible();
});

test('9 表ごとに contextMenuMode を変えたとき、ハンドルを離したあとも、その表のメニューが出る @touch', async ({ page }) => {
	const [top] = await createSpreadsheet(page, { id: 'sheet1', worksheets: [small()], options: { contextMenuMode: 'expand', contextMenuShowDelay: 2000 } });
	await createSpreadsheet(page, { id: 'sheet2', worksheets: [small()], options: { contextMenuMode: 'normal', contextMenuShowDelay: 2000 } });
	await top.tap('A1');
	await top.dragHandle(top.bottomRight, 'B3');
	await top.expectSelected('A1:B3');
	await expect(top.menu).toBeVisible();
	await expect(top.menuItem(0)).toHaveText('･･･');
});

test('10 列の幅を変えたあと、1回の「元に戻す」で元の幅に戻る @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await tap(page, sheet.column('B'));
	const before = await sheet.size(sheet.column('B'));
	await dragBy(page, sheet.resizer, 40, 0);
	await expect.poll(async () => (await sheet.size(sheet.column('B'))).width - before.width).toBeGreaterThan(30);
	await sheet.call('undo');
	expect(Math.abs((await sheet.size(sheet.column('B'))).width - before.width)).toBeLessThanOrEqual(1);
});

test('10b 行の高さを変えたあと、1回の「元に戻す」で元の高さに戻り、onresizerow は1回だけ呼ばれる @touch', async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => { window.called = 0; window.config = { onresizerow: () => { window.called++; } }; });
	const sheet = await createSheet(page, { useWindowConfig: true });
	await tap(page, sheet.row(2));
	const before = await sheet.size(sheet.row(2));
	await dragBy(page, sheet.resizer, 0, 40);
	await expect.poll(async () => (await sheet.size(sheet.row(2))).height - before.height).toBeGreaterThan(30);
	await expect(page.locator('#sheet1 .resizing')).toHaveCount(0);
	expect(await page.evaluate(() => window.called)).toBe(1);
	await sheet.call('undo');
	expect(Math.abs((await sheet.size(sheet.row(2))).height - before.height)).toBeLessThanOrEqual(1);
});

test('11 列の幅を変えて指を離すと、変更中を表す点線が消える @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await tap(page, sheet.column('B'));
	await dragBy(page, sheet.resizer, 40, 0);
	await expect(page.locator('#sheet1 .resizing')).toHaveCount(0);
});

test('12a columnResize が false なら、列の幅を変えるハンドルが出ない @touch', async ({ page }) => {
	const sheet = await createSheet(page, { worksheet: { columnResize: false } });
	await tap(page, sheet.column('B'));
	await sheet.expectSelected('B1:B6');
	await expect(sheet.resizer).toBeHidden();
});

test('12b rowResize が false なら、行の高さを変えるハンドルが出ない @touch', async ({ page }) => {
	const sheet = await createSheet(page, { worksheet: { rowResize: false } });
	await tap(page, sheet.row(2));
	await sheet.expectSelected('A2:D2');
	await expect(sheet.resizer).toBeHidden();
});

test('13 拡張機能を読み込んだあとに setDictionary で日本語にしても、アイコンが出る @touch', async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => jspreadsheet.setDictionary({ Copy: 'コピー', 'Insert a new row before': '上に行を追加' }));
	const sheet = await createSheet(page);
	await sheet.tap('B2');
	await sheet.expectMenuOnScreen();
	await expect(sheet.menu).toContainText('content_copy');
});

test('14 contextMenu で作った項目にアイコンの指定がなければ、項目の名前が出て押せる @touch', async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => {
		const items = [{ title: 'My menu', onclick: () => { window.clicked = true; } }];
		window.config = { contextMenu: () => items };
	});
	const sheet = await createSheet(page, { useWindowConfig: true });
	for (let i = 0; i < 2; i++) { // 2回目に開いたときも名前が消えないこと
		await sheet.tap('B2');
		await sheet.expectMenuOnScreen();
		await expect(sheet.menuItem(0)).toHaveText('My menu');
		await tap(page, sheet.menuItem(0));
		await expect.poll(() => page.evaluate(() => window.clicked)).toBe(true);
		await expect(sheet.menu).toBeHidden();
		await page.waitForTimeout(500);
	}
});

test('15 contextMenu に区切り線（divisor）があっても、メニューが開く @touch', async ({ page }) => {
	const sheet = await createWithMenu(page, [{ title: 'My menu', icon: 'star' }, { type: 'divisor' }]);
	await sheet.tap('B2');
	await expect(sheet.menu).toBeVisible();
});

test('16 利用者が設定した onfocus が呼ばれる @touch', async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => { window.config = { onfocus: () => { window.called = true; } }; });
	const sheet = await createSheet(page, { useWindowConfig: true });
	await sheet.tap('B2');
	await sheet.expectSelected('B2');
	expect(await page.evaluate(() => window.called)).toBe(true);
});

test('17 1行だけの表でも、列の幅を変えるハンドルが出る @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 1) });
	await tap(page, sheet.column('B'));
	await sheet.expectSelected('B1');
	await expect(sheet.resizer).toBeVisible();
});

test('18 ハンドルを素早く動かして離しても、指の下の行まで広がる @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 20), options: quiet });
	await sheet.tap('A1');
	const from = await center(sheet.bottomRight);
	const last = await sheet.cell('A20').boundingBox();
	// 60分の1秒ごとに合図が届く画面で、0.15秒ほどで動かしたときと同じ
	await touch(page, line(from, { x: from.x, y: last.y + last.height + 5 }, 9));
	await sheet.expectSelected('A1:A20');
});

test('18b ページ分けした表で、ハンドルを表の外まで動かしても、見えていない行まで広がらない @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 30), worksheet: { pagination: 5 }, options: quiet });
	await sheet.tap('B2');
	await dragBy(page, sheet.bottomRight, 0, 250);
	await sheet.expectSelected('B2:B5');
});

test('18c 隠した列を越えて、左へも広げられる @touch', async ({ page }) => {
	const sheet = await createSheet(page, { options: quiet });
	await sheet.call('hideColumn', 1);
	await sheet.tap('C4');
	await sheet.dragHandle(sheet.topLeft, 'A3');
	await sheet.expectSelected('A3:C4');
	await sheet.expectHandlesOn('A3', 'C4');
});

test('19 スマートフォンの幅の画面で列の見出しのメニューを開いても、アイコンが画面に収まる @mouse', async ({ page }) => {
	test.skip(process.env.JTE_SAFARI === 'mac', 'Safariは、ウィンドウをスマートフォンの幅まで狭くできない');
	await page.setViewportSize({ width: 412, height: 800 });
	const sheet = await createSheet(page);
	const { x, y } = await center(sheet.column('C'));
	await page.mouse.click(x, y, { button: 'right' });
	await sheet.expectMenuOnScreen();
	const menu = await sheet.menu.boundingBox();
	const last = await sheet.menuItem(10).boundingBox();
	await expect(sheet.menuItem(10)).toHaveText('close');
	expect(last.x + last.width).toBeLessThanOrEqual(menu.x + menu.width);
	expect(last.y + last.height).toBeLessThanOrEqual(menu.y + menu.height);
});

test('20 画面の下のほうで「･･･」を押して開いたメニューも、画面に収まる @touch', async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	const rows = await page.evaluate(() => Math.floor((window.innerHeight - 100) / 26));
	const sheet = await createSheet(page, { data: table(4, rows), options: { contextMenuMode: 'expand' } });
	await sheet.tap(`B${rows - 1}`);
	await sheet.expectMenuOnScreen();
	await tap(page, sheet.menuItem(0));
	await expect(sheet.menuItem(0)).toHaveText('Insert a new row before');
	await sheet.expectMenuOnScreen();
});

test('21 動きの遅い端末で、タップのマウスのイベントがメニューのあとに届いても、メニューは閉じない @mouse', async ({ page }) => {
	test.skip(!!process.env.JTE_SAFARI, 'MacのSafariには、指のイベントを作る手段がない');
	const sheet = await createSheet(page);
	const { x, y } = await center(sheet.cell('B2'));
	await page.evaluate(([x, y]) => {
		const target = document.elementFromPoint(x, y);
		const touch = new Touch({ identifier: 1, target, clientX: x, clientY: y, pageX: x, pageY: y });
		const fire = (type, touches) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: [touch] }));
		fire('touchstart', [touch]);
		setTimeout(() => fire('touchend', []), 50);
	}, [x, y]);
	await sheet.expectMenuOnScreen();
	await page.mouse.click(x, y);
	await sheet.expectMenuOnScreen();
	await page.waitForTimeout(700);
	await sheet.expectMenuOnScreen();
	await sheet.expectSelected('B2');
});
