const { test: base, expect: baseExpect } = require('@playwright/test');
const { touch, line } = require('./finger');

// playwright.safari.config.js で動かすときだけ、ブラウザを本物のSafariに差し替える
const safari = process.env.JTE_SAFARI && require('./safari');
const expect = safari ? safari.expect : baseExpect;
// playwright.android.config.js で動かすときだけ、Androidの中のChromeに差し替える
const android = process.env.JTE_ANDROID && require('./android');
const device = safari || android;

// ページの中でJavaScriptのエラーが起きたら、そのテストを失敗にする
const test = (device ? base.extend(device.fixtures) : base).extend({
	pageErrors: [async ({ page }, use) => {
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await use(errors);
		if (safari) await page.reportErrors();
		expect(errors, 'ページ内でJavaScriptのエラーが起きていないこと').toEqual([]);
	}, { auto: true }],
});

/** 要素の中央の座標。まだ出ていなければ、出るまで待つ */
async function center(locator) {
	await expect(locator).toBeVisible();
	const box = await locator.boundingBox();
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** 要素の中央を指でタップする */
const tap = async (page, locator) => touch(page, [await center(locator)]);

/** 要素の中央を指で0.8秒押し続ける */
const longPress = async (page, locator) => touch(page, [await center(locator)], { hold: 800 });

/** 要素の中央を押し、(dx, dy) だけ指を動かして離す */
async function dragBy(page, locator, dx, dy, steps = 20) {
	const from = await center(locator);
	await touch(page, line(from, { x: from.x + dx, y: from.y + dy }, steps));
}

/** 表の外をタップする */
const tapOutside = (page) => tap(page, page.locator('#outside'));

/** ページを縦にスクロールし、画面が落ち着くまで待つ */
async function scrollPage(page, top) {
	await page.evaluate((y) => window.scrollTo(0, y), top);
	await page.waitForTimeout(500);
}

/** 'B3' → { x: 1, y: 2 } */
function coords(name) {
	const [, col, row] = /^([A-Z])(\d+)$/.exec(name);
	return { x: col.charCodeAt(0) - 65, y: Number(row) - 1 };
}

/** 画面上の1つのスプレッドシート（ワークシート1枚分）を操作する */
class Sheet {
	constructor(page, id, worksheet = 0) {
		this.page = page;
		this.id = id;
		this.index = worksheet;
		this.root = page.locator(`#${id} .jss_container`).nth(worksheet);
		this.content = this.root.locator('.jss_content');
		this.menu = page.locator(`#${id} .jss_contextmenu`);
		this.topLeft = this.root.locator('#selHandleTL');
		this.bottomRight = this.root.locator('#selHandleBR');
		this.resizer = this.root.locator('#rszHandle');
	}

	cell(name) {
		const { x, y } = coords(name);
		return this.root.locator(`tbody td[data-x="${x}"][data-y="${y}"]`);
	}

	/** 列の見出し。'B' のように書く */
	column(name) {
		return this.root.locator(`thead td[data-x="${name.charCodeAt(0) - 65}"]`);
	}

	/** 行の見出し。1から数える */
	row(number) {
		return this.root.locator(`tbody td.jss_row[data-y="${number - 1}"]`);
	}

	/** メニューの項目。0から数える（先頭の見出しは除く） */
	menuItem(index) {
		return this.menu.locator('div:not(.header)').nth(index);
	}

	tap(name) {
		return tap(this.page, this.cell(name));
	}

	/** 選択範囲のハンドルを指でつかみ、指定したセルの角まで動かす */
	async dragHandle(handle, name) {
		const which = handle === this.topLeft ? -1 : 1;
		const from = await center(handle);
		const box = await this.cell(name).boundingBox();
		// 範囲を広げるときは、角を少し越えるまで動かさないと、そのセルまで入らない
		const outer = which < 0 ? { x: box.x - 10, y: box.y - 10 } : { x: box.x + box.width + 10, y: box.y + box.height + 10 };
		const inner = await center(this.cell(name));
		const to = {
			x: (outer.x - from.x) * which > 10 ? outer.x : inner.x,
			y: (outer.y - from.y) * which > 10 ? outer.y : inner.y,
		};
		await touch(this.page, line(from, to, 25));
	}

	/** 表をスクロールし、スクロールの合図がページに届くまで待つ */
	scroll(position) {
		return this.content.evaluate((el, value) => new Promise((resolve) => {
			el.addEventListener('scroll', () => setTimeout(resolve, 50), { once: true });
			el.scrollTo(value);
		}), position);
	}

	value(name) {
		return this.page.evaluate(([id, index, cell]) => String(window.sheets[id][index].getValue(cell)), [this.id, this.index, name]);
	}

	/** 1列目の値を上から並べて返す */
	firstColumn() {
		return this.page.evaluate(([id, index]) => window.sheets[id][index].getData().map((row) => row[0]), [this.id, this.index]);
	}

	/** 選択範囲を 'A1' や 'A1:B2' の形で返す */
	selected() {
		return this.page.evaluate(([id, index]) => {
			const s = window.sheets[id][index].selectedCell;
			if (!s) return null;
			const name = (x, y) => String.fromCharCode(65 + Number(x)) + (Number(y) + 1);
			const a = name(s[0], s[1]);
			const b = name(s[2], s[3]);
			return a === b ? a : `${a}:${b}`;
		}, [this.id, this.index]);
	}

	isEditing() {
		return this.page.evaluate(([id, index]) => !!window.sheets[id][index].edition, [this.id, this.index]);
	}

	/** ワークシートのメソッドを呼ぶ */
	call(method, ...args) {
		return this.page.evaluate(([id, index, m, a]) => { window.sheets[id][index][m](...a); }, [this.id, this.index, method, args]);
	}

	async size(locator) {
		const { width, height } = await locator.boundingBox();
		return { width: Math.round(width * 10) / 10, height: Math.round(height * 10) / 10 };
	}

	async expectSelected(expected) {
		await expect.poll(() => this.selected(), { message: '選択中のセル' }).toBe(expected);
	}

	/** 2つのハンドルの中心が、範囲の左上と右下の角に重なっていること */
	async expectHandlesOn(first, last = first) {
		await expect(this.topLeft).toBeVisible();
		await expect(this.bottomRight).toBeVisible();
		await expect.poll(async () => {
			const a = await this.cell(first).boundingBox();
			const b = await this.cell(last).boundingBox();
			const tl = await center(this.topLeft);
			const br = await center(this.bottomRight);
			return Math.max(
				Math.abs(tl.x - a.x), Math.abs(tl.y - a.y),
				Math.abs(br.x - b.x - b.width), Math.abs(br.y - b.y - b.height),
			);
		}, { message: `ハンドルと${first}:${last}の角のずれ（px）` }).toBeLessThanOrEqual(3);
	}

	async expectNoHandles() {
		for (const handle of [this.topLeft, this.bottomRight, this.resizer]) await expect(handle).toBeHidden();
	}

	/** メニューが画面からはみ出していないこと。幅の狭い画面では、jSuitesの枠線の分（2px）だけ出る */
	async expectMenuOnScreen() {
		await expect(this.menu).toBeVisible();
		// 幅の狭い画面では、メニューが下からすべって出てくる。止まるまで待たないと、項目を押しそこなう
		await expect.poll(async () => {
			const before = await this.menu.boundingBox();
			await this.page.waitForTimeout(100);
			const after = await this.menu.boundingBox();
			return !!before && !!after && before.x === after.x && before.y === after.y;
		}, { message: 'メニューの動きが止まっている' }).toBe(true);
		await expect.poll(async () => {
			const box = await this.menu.boundingBox();
			const view = await this.page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
			return Math.max(-box.x, -box.y, box.x + box.width - view.width, box.y + box.height - view.height);
		}, { message: 'メニューが画面からはみ出した長さ（px）' }).toBeLessThanOrEqual(3);
	}
}

/** 値が 'A1' 'B1' … と入った表 */
const table = (columns, rows) => Array.from({ length: rows }, (_, y) => (
	Array.from({ length: columns }, (__, x) => String.fromCharCode(65 + x) + (y + 1))));
const widths = (n, width = 80) => Array.from({ length: n }, () => ({ width }));

/** テスト用のスプレッドシートを作る。関数を含む設定は、先に window.config に入れて useWindowConfig を付ける */
async function createSpreadsheet(page, { id = 'sheet1', worksheets, options, config = {}, useWindowConfig } = {}) {
	if (!page.url().includes('/fixture.html')) {
		await page.goto('/tests/support/fixture.html');
	}
	await page.evaluate(async ({ id, worksheets, options, config, useWindowConfig }) => {
		const before = jspreadsheet.spreadsheet.length;
		window.sheets = window.sheets || {};
		window.sheets[id] = jspreadsheet(document.getElementById(id), {
			...(useWindowConfig ? window.config : config),
			worksheets,
			plugins: { touchPlugin: touchPlugin.plugin(options) },
		});
		while (jspreadsheet.spreadsheet.length === before) {
			await new Promise((resolve) => setTimeout(resolve, 5));
		}
	}, { id, worksheets, options, config, useWindowConfig });
	return worksheets.map((_, i) => new Sheet(page, id, i));
}

/** 1枚だけのシートを作る。data を省くと4列×6行 */
async function createSheet(page, { data = table(4, 6), columns, worksheet = {}, ...rest } = {}) {
	const [sheet] = await createSpreadsheet(page, {
		...rest,
		worksheets: [{ data, columns: columns || widths(data[0].length), ...worksheet }],
	});
	return sheet;
}

module.exports = {
	test, expect, Sheet, createSheet, createSpreadsheet, table, widths, center, touch, line, tap, tapOutside, longPress, dragBy, scrollPage,
};
