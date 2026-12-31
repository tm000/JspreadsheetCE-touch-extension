// まだ直していない不具合。「正しくはこう動くはず」を書いてあり、今は失敗するのが期待どおり。
// 直すとこのファイルのテストが赤くなるので、test.fail を test に変えて普通のテストにする。
// 番号は tests/README.md の一覧と同じ。
const { test, expect, Sheet, createSheet, createSpreadsheet, table, widths, center, touch, line, tap, tapOutside, longPress, dragBy } = require('./support/helpers');

const small = () => ({ data: table(4, 4), columns: widths(4) });
const scrolling = { data: table(10, 60), worksheet: { tableOverflow: true, tableWidth: '340px', tableHeight: '300px' } };
// メニューに隠されずにハンドルをつかめるよう、メニューが出るまでの時間を長くする
const quiet = { contextMenuShowDelay: 60_000 };

/** 関数を含む contextMenu の設定で表を作る */
async function createWithMenu(page, items) {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate((list) => { window.config = { contextMenu: () => list.map((item) => ({ ...item })) }; }, items);
	return createSheet(page, { useWindowConfig: true });
}

test.fail('1 ページをスクロールして見出しが画面の上に張り付いているときも、ハンドルが選んだセルの角に出る @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 60), options: quiet });
	await page.evaluate(() => window.scrollTo(0, 300));
	await sheet.tap('B20');
	await sheet.expectSelected('B20');
	await sheet.expectHandlesOn('B20');
});

test.fail('2 表を縦にスクロールしたあとも、列の幅を変えるハンドルが見出しに出る @touch', async ({ page }) => {
	const sheet = await createSheet(page, { ...scrolling, options: quiet });
	await sheet.tap('A1');
	await sheet.scroll({ left: 0, top: 260 });
	await tap(page, sheet.column('B'));
	await expect(sheet.resizer).toBeVisible();
	const header = await center(sheet.column('B'));
	expect(Math.abs((await center(sheet.resizer)).y - header.y)).toBeLessThanOrEqual(5);
});

test.fail('3a 表を開いた直後、セルを選ぶ前にスクロールしてもエラーにならない', async ({ page, pageErrors }) => {
	const sheet = await createSheet(page, scrolling);
	await sheet.scroll({ left: 0, top: 100 });
	await page.waitForTimeout(300);
	expect(pageErrors).toEqual([]);
});

test.fail('3b 表の外をタップしたあとにスクロールしてもエラーにならない @touch', async ({ page, pageErrors }) => {
	const sheet = await createSheet(page, scrolling);
	await sheet.tap('B2');
	await tapOutside(page);
	await sheet.expectSelected(null);
	await sheet.scroll({ left: 0, top: 100 });
	await page.waitForTimeout(300);
	expect(pageErrors).toEqual([]);
});

test.fail('4a createWorksheet でシートを追加してもエラーにならない', async ({ page }) => {
	const [first] = await createSpreadsheet(page, { worksheets: [small()], config: { tabs: true } });
	await first.call('createWorksheet', small());
});

test.fail('4b 「＋」で追加したシートでも、タップするとハンドルがセルの角に出る @touch', async ({ page }) => {
	await createSpreadsheet(page, { worksheets: [small()], config: { tabs: true } });
	await tap(page, page.locator('#sheet1 .jtabs-add'));
	const added = new Sheet(page, 'sheet1', 1);
	await expect(added.cell('B2')).toBeVisible();
	await added.tap('B2');
	await added.expectSelected('B2');
	await added.expectHandlesOn('B2');
});

test.fail('5 メニューが出ていても、右下のハンドルをつかめる @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await sheet.tap('A1');
	await sheet.expectMenuOnScreen();
	const touched = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).id, await center(sheet.bottomRight));
	expect(touched, 'ハンドルの中央に触れたときに反応するもの').toBe('selHandleBR');
});

test.fail('6 指で表をスクロールしただけでは、メニューが出ない @touch', async ({ page }) => {
	test.skip(process.env.JTE_SAFARI === 'ios', 'iPhoneシミュレータでは、指でスクロールしている間、テストからの命令が届かなくなる');
	const sheet = await createSheet(page, scrolling);
	const from = await center(sheet.cell('B9'));
	await touch(page, line(from, { x: from.x, y: from.y - 120 }, 15));
	await page.waitForTimeout(1000);
	await expect(sheet.menu).toBeHidden();
});

test.fail('7 長押しで編集を始めたとき、メニューが重ならず、指を離しても編集が続く @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await longPress(page, sheet.cell('B2'));
	await page.waitForTimeout(500);
	expect([await sheet.isEditing(), await sheet.menu.boundingBox()]).toEqual([true, null]);
});

test.fail('8 表の外をタップしたあと、最初のタップでもメニューが出る @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await sheet.tap('B2');
	await tapOutside(page);
	await sheet.expectSelected(null);
	await page.waitForTimeout(800);
	await sheet.tap('B2');
	await sheet.expectSelected('B2');
	await expect(sheet.menu).toBeVisible();
});

test.fail('9 表ごとに contextMenuMode を変えたとき、ハンドルを離したあとも、その表のメニューが出る @touch', async ({ page }) => {
	const [top] = await createSpreadsheet(page, { id: 'sheet1', worksheets: [small()], options: { contextMenuMode: 'expand', contextMenuShowDelay: 2000 } });
	await createSpreadsheet(page, { id: 'sheet2', worksheets: [small()], options: { contextMenuMode: 'normal', contextMenuShowDelay: 2000 } });
	await top.tap('A1');
	await top.dragHandle(top.bottomRight, 'B3');
	await top.expectSelected('A1:B3');
	await expect(top.menu).toBeVisible();
	await expect(top.menuItem(0)).toHaveText('･･･');
});

test.fail('10 列の幅を変えたあと、1回の「元に戻す」で元の幅に戻る @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await tap(page, sheet.column('B'));
	const before = await sheet.size(sheet.column('B'));
	await dragBy(page, sheet.resizer, 40, 0);
	await expect.poll(async () => (await sheet.size(sheet.column('B'))).width - before.width).toBeGreaterThan(30);
	await sheet.call('undo');
	expect(Math.abs((await sheet.size(sheet.column('B'))).width - before.width)).toBeLessThanOrEqual(1);
});

test.fail('11 列の幅を変えて指を離すと、変更中を表す点線が消える @touch', async ({ page }) => {
	const sheet = await createSheet(page);
	await tap(page, sheet.column('B'));
	await dragBy(page, sheet.resizer, 40, 0);
	await expect(page.locator('#sheet1 .resizing')).toHaveCount(0);
});

test.fail('12a columnResize が false なら、列の幅を変えるハンドルが出ない @touch', async ({ page }) => {
	const sheet = await createSheet(page, { worksheet: { columnResize: false } });
	await tap(page, sheet.column('B'));
	await sheet.expectSelected('B1:B6');
	await expect(sheet.resizer).toBeHidden();
});

test.fail('12b rowResize が false なら、行の高さを変えるハンドルが出ない @touch', async ({ page }) => {
	const sheet = await createSheet(page, { worksheet: { rowResize: false } });
	await tap(page, sheet.row(2));
	await sheet.expectSelected('A2:D2');
	await expect(sheet.resizer).toBeHidden();
});

test.fail('13 拡張機能を読み込んだあとに setDictionary で日本語にしても、アイコンが出る @touch', async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => jspreadsheet.setDictionary({ Copy: 'コピー', 'Insert a new row before': '上に行を追加' }));
	const sheet = await createSheet(page);
	await sheet.tap('B2');
	await sheet.expectMenuOnScreen();
	await expect(sheet.menu).toContainText('content_copy');
});

test.fail('14 contextMenu で作った項目にアイコンの指定がなくても、undefined と出ない @touch', async ({ page }) => {
	const sheet = await createWithMenu(page, [{ title: 'My menu' }]);
	await sheet.tap('B2');
	await expect(sheet.menu).toBeVisible();
	await expect(sheet.menuItem(0)).not.toHaveText('undefined');
});

test.fail('15 contextMenu に区切り線（divisor）があっても、メニューが開く @touch', async ({ page }) => {
	const sheet = await createWithMenu(page, [{ title: 'My menu', icon: 'star' }, { type: 'divisor' }]);
	await sheet.tap('B2');
	await expect(sheet.menu).toBeVisible();
});

test.fail('16 利用者が設定した onfocus が呼ばれる @touch', async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => { window.config = { onfocus: () => { window.called = true; } }; });
	const sheet = await createSheet(page, { useWindowConfig: true });
	await sheet.tap('B2');
	await sheet.expectSelected('B2');
	expect(await page.evaluate(() => window.called)).toBe(true);
});

test.fail('17 1行だけの表でも、列の幅を変えるハンドルが出る @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 1) });
	await tap(page, sheet.column('B'));
	await sheet.expectSelected('B1');
	await expect(sheet.resizer).toBeVisible();
});

test.fail('18 ハンドルを素早く動かして離しても、指の下の行まで広がる @touch', async ({ page }) => {
	const sheet = await createSheet(page, { data: table(4, 20), options: quiet });
	await sheet.tap('A1');
	const from = await center(sheet.bottomRight);
	const last = await sheet.cell('A20').boundingBox();
	// 60分の1秒ごとに合図が届く画面で、0.15秒ほどで動かしたときと同じ
	await touch(page, line(from, { x: from.x, y: last.y + last.height + 5 }, 9));
	await sheet.expectSelected('A1:A20');
});

test.fail('19 スマートフォンの幅の画面で列の見出しのメニューを開いても、アイコンが画面に収まる @mouse', async ({ page }) => {
	test.skip(process.env.JTE_SAFARI === 'mac', 'Safariは、ウィンドウをスマートフォンの幅まで狭くできない');
	await page.setViewportSize({ width: 412, height: 800 });
	const sheet = await createSheet(page);
	const { x, y } = await center(sheet.column('C'));
	await page.mouse.click(x, y, { button: 'right' });
	await sheet.expectMenuOnScreen();
});
