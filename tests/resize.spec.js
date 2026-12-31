// 列の幅と行の高さを変えるハンドル
const { test, expect, createSheet, center, tap, dragBy } = require('./support/helpers');

test.describe('列の幅と行の高さ @touch', () => {
	for (const name of ['A', 'C']) {
		test(`列${name}の見出しをタップし、出たハンドルを横に動かすと幅が変わる`, async ({ page }) => {
			const sheet = await createSheet(page);
			await tap(page, sheet.column(name));
			await sheet.expectSelected(`${name}1:${name}6`);
			await expect(sheet.resizer).toBeVisible();
			const header = await sheet.column(name).boundingBox();
			const handle = await center(sheet.resizer);
			expect(Math.abs(handle.x - header.x - header.width)).toBeLessThanOrEqual(2);
			const other = await sheet.size(sheet.column('B'));

			await dragBy(page, sheet.resizer, 40, 0);
			await expect.poll(async () => (await sheet.size(sheet.column(name))).width - header.width, { message: '広がった幅' }).toBeCloseTo(40, -0.7);
			await dragBy(page, sheet.resizer, -60, 0);
			await expect.poll(async () => (await sheet.size(sheet.column(name))).width - header.width, { message: '縮んだ幅' }).toBeCloseTo(-20, -0.7);
			expect(await sheet.size(sheet.column('B'))).toEqual(other);
		});
	}

	for (const number of [1, 3]) {
		test(`行${number}の見出しをタップし、出たハンドルを縦に動かすと高さが変わる`, async ({ page }) => {
			const sheet = await createSheet(page);
			await tap(page, sheet.row(number));
			await sheet.expectSelected(`A${number}:D${number}`);
			await expect(sheet.resizer).toBeVisible();
			const header = await sheet.row(number).boundingBox();
			const handle = await center(sheet.resizer);
			expect(Math.abs(handle.y - header.y - header.height)).toBeLessThanOrEqual(4);
			const other = await sheet.size(sheet.row(5));

			await dragBy(page, sheet.resizer, 0, 40);
			await expect.poll(async () => (await sheet.size(sheet.row(number))).height - header.height, { message: '広がった高さ' }).toBeCloseTo(40, -0.7);
			await dragBy(page, sheet.resizer, 0, -20);
			await expect.poll(async () => (await sheet.size(sheet.row(number))).height - header.height, { message: '縮んだ高さ' }).toBeCloseTo(20, -0.7);
			expect(await sheet.size(sheet.row(5))).toEqual(other);
		});
	}

	test('幅を変えている間も、ハンドルが列の端に付いてくる', async ({ page }) => {
		const sheet = await createSheet(page);
		await tap(page, sheet.column('B'));
		await dragBy(page, sheet.resizer, 40, 0);
		const header = await sheet.column('B').boundingBox();
		expect(Math.abs((await center(sheet.resizer)).x - header.x - header.width)).toBeLessThanOrEqual(2);
		await sheet.expectHandlesOn('B1', 'B6');
	});

	test('セルをタップすると、幅と高さのハンドルは消える', async ({ page }) => {
		const sheet = await createSheet(page);
		await tap(page, sheet.row(2));
		await expect(sheet.resizer).toBeVisible();
		await sheet.tap('C4');
		await sheet.expectHandlesOn('C4');
		await expect(sheet.resizer).toBeHidden();
	});

	test('隠した列があっても、行の高さを変えられる', async ({ page }) => {
		const sheet = await createSheet(page);
		await sheet.call('hideColumn', 0);
		await tap(page, sheet.row(2));
		await expect(sheet.resizer).toBeVisible();
		const before = await sheet.size(sheet.row(2));
		await dragBy(page, sheet.resizer, 0, 30);
		await expect.poll(async () => (await sheet.size(sheet.row(2))).height - before.height).toBeCloseTo(30, -0.7);
	});
});
