const { defineConfig, devices } = require('@playwright/test');

const PORT = 4173;
// 名前に @mouse と付いたテストはPCだけで動かす。@touch は指で操作するテストで、MacのSafari以外の全部で動かす
const pc = { use: { hasTouch: true } };

module.exports = defineConfig({
	testDir: './tests',
	testIgnore: /android-finger\.spec\.js/,
	timeout: 30_000,
	expect: { timeout: 5_000 },
	// クリップボードとフォーカスは同じPCの中で取り合いになるため、1件ずつ順番に動かす
	workers: 1,
	forbidOnly: !!process.env.CI,
	reporter: [['list'], ['html', { open: 'never' }]],
	use: {
		baseURL: `http://localhost:${PORT}`,
		screenshot: 'only-on-failure',
		trace: 'retain-on-failure',
	},
	webServer: {
		command: `node tests/support/server.js ${PORT}`,
		url: `http://localhost:${PORT}/tests/support/fixture.html`,
		reuseExistingServer: false,
	},
	projects: [
		// 画面に触れるWindowsのPCのつもりで、マウスとタッチの両方を使えるようにする。
		// 入っているGoogle ChromeとMicrosoft Edgeをそのまま使い、FirefoxはPlaywright付属のものを使う
		{ name: 'chrome', use: { ...devices['Desktop Chrome'], ...pc.use, channel: 'chrome' } },
		{ name: 'edge', use: { ...devices['Desktop Edge'], ...pc.use, channel: 'msedge' } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'], ...pc.use } },
		// 中身はPCのChrome。画面の大きさとタッチ操作だけをPixel 7に合わせたもので、Androidではない
		{ name: 'chrome-phone', grepInvert: /@mouse/, use: { ...devices['Pixel 7'], channel: 'chrome' } },
		// Safariは playwright.safari.config.js、Androidは playwright.android.config.js で動かす
	],
});
