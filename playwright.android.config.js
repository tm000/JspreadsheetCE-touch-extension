// Androidエミュレータの中のChromeで動かす設定。
process.env.JTE_ANDROID = '1';
const { defineConfig } = require('@playwright/test');
const config = require('./playwright.config');

const FINGER = /android-finger\.spec\.js/;

module.exports = defineConfig({
	...config,
	testIgnore: undefined,
	timeout: 120_000,
	globalTimeout: 25 * 60_000,
	// エミュレータが遅れて操作を取りこぼすことがあるので、失敗したら2回までやり直す
	retries: 2,
	use: {},
	projects: [
		{ name: 'android-chrome', testIgnore: FINGER, grepInvert: /@mouse/ },
		// ブラウザではなく、Androidの画面そのものに触れるテスト
		{ name: 'android-finger', testMatch: FINGER },
	],
});
