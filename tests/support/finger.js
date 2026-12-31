// 指で押す・動かす・離す操作を、ブラウザごとの方法で送る。
//   Chrome・Edge・Androidの中のChrome: ブラウザの開発者向けの窓口（CDP）から、画面に触れたのと同じ合図を送る
//   iPhoneシミュレータのSafari: safaridriver から、シミュレータの画面に触れる
//   Firefox: タップはPlaywrightから送る。動かす操作と長押しは送る方法がないので、ページの中で touch イベントを作る

const sessions = new WeakMap();

async function touchWithCdp(page, points, { hold, step }) {
	let cdp = sessions.get(page);
	if (!cdp) {
		cdp = await page.context().newCDPSession(page);
		sessions.set(page, cdp);
	}
	const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
	const [start, ...rest] = points;
	await send('touchStart', [start]);
	await page.waitForTimeout(hold);
	for (const point of rest) {
		await send('touchMove', [point]);
		await page.waitForTimeout(step);
	}
	await send('touchEnd', []);
}

/** 本物の指と同じく、最初に触れた要素に最後まで合図を送る */
function touchInPage([points, hold, step]) {
	const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const target = document.elementFromPoint(points[0].x, points[0].y);
	const send = (type, { x, y }) => {
		const touch = new Touch({
			identifier: 1, target, clientX: x, clientY: y, pageX: x + scrollX, pageY: y + scrollY, screenX: x, screenY: y,
		});
		const on = type === 'touchend' ? [] : [touch];
		target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: on, targetTouches: on, changedTouches: [touch] }));
	};
	return (async () => {
		send('touchstart', points[0]);
		await wait(hold);
		for (const point of points.slice(1)) {
			send('touchmove', point);
			await wait(step);
		}
		send('touchend', points[points.length - 1]);
	})();
}

/** points[0] を押し、hold ミリ秒たってから残りの点へ動かして離す */
async function touch(page, points, { hold = 50, step = 16 } = {}) {
	if (page.touch) {
		await page.touch(points, { hold, step });
	} else if (page.context().browser().browserType().name() === 'firefox') {
		if (points.length === 1 && hold < 500) {
			await page.touchscreen.tap(points[0].x, points[0].y);
		} else {
			await page.evaluate(touchInPage, [points, hold, step]);
		}
	} else {
		await touchWithCdp(page, points, { hold, step });
	}
}

/** from から to までの間を steps 個に分ける */
function line(from, to, steps) {
	return Array.from({ length: steps + 1 }, (_, i) => ({
		x: from.x + (to.x - from.x) * i / steps,
		y: from.y + (to.y - from.y) * i / steps,
	}));
}

module.exports = { touch, line };
