// リポジトリに入っているページがそのまま動くか
const { test, expect, tap, center } = require('./support/helpers');

const highlighted = (page) => page.evaluate(() => [...document.querySelectorAll('td.highlight')].map((td) => td.textContent));

test('sample.html が開き、指で選ぶとハンドルとアイコンが出る @touch', async ({ page }) => {
	// CDNを読む部分だけを手元のnode_modulesに置き換えたもの（support/server.js）
	await page.goto('/sample.local.html');
	const cell = page.locator('.jss_container').first().locator('tbody td[data-x="0"][data-y="1"]');
	await expect(cell).toHaveText('Civic');
	await tap(page, cell);
	await expect(page.locator('#selHandleBR')).toBeVisible();
	await expect(page.locator('.jss_contextmenu')).toContainText('content_copy');
	expect(await highlighted(page)).toEqual(['Civic']);
});

test('sample.html が開き、マウスで選べる @mouse', async ({ page }) => {
	await page.goto('/sample.local.html');
	const cell = page.locator('.jss_container').first().locator('tbody td[data-x="0"][data-y="1"]');
	await expect(cell).toHaveText('Civic');
	const { x, y } = await center(cell);
	await page.mouse.click(x, y);
	expect(await highlighted(page)).toEqual(['Civic']);
});

test('手で確かめるためのページ（manual.html）が開き、操作が記録される @touch', async ({ page }) => {
	await page.goto('/tests/manual.html');
	await tap(page, page.locator('#icon tbody td[data-x="1"][data-y="1"]'));
	await expect(page.locator('#icon #selHandleBR')).toBeVisible();
	await expect(page.locator('#log')).toContainText('touchstart');
	await expect(page.locator('#log')).toContainText('touchend');
});
