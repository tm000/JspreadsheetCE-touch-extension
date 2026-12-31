// Macの本物のSafariで動かす設定。Macでだけ使える。
//   JTE_SAFARI=mac  MacのSafari。画面に触れる操作がないので、マウスのテストだけを動かす
//   JTE_SAFARI=ios  iPhoneシミュレータのSafari。指で操作するテストを動かす
const { defineConfig } = require('@playwright/test');
const config = require('./playwright.config');

const projects = {
	mac: { name: 'safari', grepInvert: /@touch/ },
	// シミュレータが遅れて操作を取りこぼすことがあるので、失敗したら2回までやり直す
	ios: { name: 'iphone-safari', retries: 2, grepInvert: /@mouse/ },
};

module.exports = defineConfig({
	...config,
	timeout: 90_000,
	reporter: [['list'], ['html', { open: 'never', outputFolder: `playwright-report-${process.env.JTE_SAFARI}` }]],
	use: {},
	projects: [projects[process.env.JTE_SAFARI]],
});
