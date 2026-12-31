const { test, expect, createSheet, table, center } = require('./support/helpers');
const { adb } = require('./support/android');
let screen;
const input = (...a) => adb('shell', 'input', ...a.map((v) => (typeof v === 'number' ? String(Math.round(v)) : v)));
test.beforeEach(async ({ page }) => {
	if (screen) return;
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => addEventListener('touchstart', (e) => { window.touched = [e.touches[0].clientX, e.touches[0].clientY]; }));
	await expect(async () => { input('tap', 540, 1400); await page.waitForFunction(() => window.touched, null, { timeout: 3000 }); }).toPass({ timeout: 60_000 });
	const [x, y] = await page.evaluate(() => window.touched); const s = await page.evaluate(() => devicePixelRatio);
	screen = (p) => [540 + (p.x - x) * s, 1400 + (p.y - y) * s]; await page.goto('about:blank');
});
for (const mode of ['none', 'quiet', 'default', 'none-after', 'quiet-after']) for (const ms of [1000]) test(`${mode} ${ms}`, async ({ page }) => {
	await page.goto('/tests/support/fixture.html');
	await page.evaluate(() => {
		window.log = []; const t0 = performance.now(); const l = (x) => log.push(Math.round(performance.now() - window.t0) + ':' + x); window.l = l; window.t0 = t0;
		for (const t of ['touchstart', 'touchend', 'touchcancel', 'touchmove', 'pointercancel', 'mousedown', 'mouseup', 'click', 'contextmenu', 'dblclick', 'focusout', 'scroll']) addEventListener(t, (e) => { if (t === 'touchstart') window.t0 = performance.now(); l(t + (e.isTrusted ? '' : '*') + '>' + (e.target.id || e.target.className || e.target.tagName)); }, true);
	});
	const sheet = await createSheet(page, { options: mode.startsWith('quiet') ? { contextMenuShowDelay: 60000 } : {}, noPlugin: mode.startsWith('none') });
	await page.evaluate(() => { let p = ''; setInterval(() => { const w = sheets.sheet1[0]; const m = document.querySelector('.jss_contextmenu').getBoundingClientRect(); const s = `edit=${!!w.edition} menu=${m.width ? [m.x, m.y, m.width, m.height].map(Math.round) : 0} input=${!!document.querySelector('td input')}`; if (s !== p) { l('== ' + s); p = s; } }, 10); });
	const pt = screen(await center(sheet.cell('B2')));
	if (mode.endsWith('after')) { input('tap', ...pt); await page.waitForTimeout(3000); }
	input('swipe', ...pt, ...pt, ms);
	await page.waitForTimeout(2500);
	console.log('DIAG', mode, ms, (await page.evaluate(() => log)).join('\n   '));
});
