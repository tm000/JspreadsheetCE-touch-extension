// 本物のSafariを、Mac付属の safaridriver で動かすための橋渡し。
// テストが使うPlaywrightの page と expect(locator) のうち、必要なものだけを同じ名前で用意する。
const { spawn, spawnSync } = require('child_process');
const { expect: baseExpect } = require('@playwright/test');

const DRIVER = 'http://localhost:4445';
const ORIGIN = 'http://localhost:4173';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// WebDriverの規格で決まっているキーの番号
const KEYS = {
	Backspace: '\uE003', Tab: '\uE004', Enter: '\uE007', Shift: '\uE008', Control: '\uE009', Escape: '\uE00C',
	Space: '\uE00D', PageUp: '\uE00E', PageDown: '\uE00F', End: '\uE010', Home: '\uE011',
	ArrowLeft: '\uE012', ArrowUp: '\uE013', ArrowRight: '\uE014', ArrowDown: '\uE015',
	Delete: '\uE017', F2: '\uE032', Meta: '\uE03D', ControlOrMeta: '\uE03D',
};

/** safaridriver を起動し、Safariとの接続を1つ開く。同時に開けるのは1つだけ */
class SafariSession {
	static async start(ios) {
		const session = new SafariSession();
		session.ios = ios;
		if (ios) {
			// 前の接続が途中で切れていると、シミュレータのSafariが次の接続を断るので、終わらせておく
			spawnSync('xcrun', ['simctl', 'terminate', 'booted', 'com.apple.mobilesafari'], { stdio: 'ignore', timeout: 30_000 });
		}
		session.driver = spawn('safaridriver', ['-p', '4445'], { stdio: 'inherit' });
		for (let i = 1; ; i++) {
			try {
				await fetch(`${DRIVER}/status`);
				break;
			} catch (e) {
				if (i > 150) throw e;
				// 前のテストの片付けが終わっていないと、すぐに終わってしまうことがある
				if (session.driver.exitCode !== null) {
					session.driver = spawn('safaridriver', ['-p', '4445'], { stdio: 'inherit' });
				}
				await sleep(400);
			}
		}
		const capabilities = ios
			? { platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone' }
			: { browserName: 'safari' };
		// iPhoneシミュレータは起動した直後だとつながらないことがあるので、つながるまでやり直す
		let created;
		for (let i = 1; !created; i++) {
			created = await session.request('POST', '/session', { capabilities: { alwaysMatch: capabilities } }, 240_000)
				.catch((e) => {
					if (i < 4) return;
					session.driver.kill('SIGKILL');
					throw e;
				});
		}
		session.id = created.sessionId;
		const c = created.capabilities;
		console.log(`Safari ${c.browserVersion} / ${c.platformName} ${c['safari:platformVersion'] || ''} (${c['safari:platformBuildVersion'] || ''}) ${c['safari:deviceName'] || ''}`);
		await session.command('POST', '/timeouts', { script: 20000, pageLoad: 30000 });
		if (!ios) await session.command('POST', '/window/rect', { x: 0, y: 0, width: 1280, height: 800 });
		return session;
	}

	/** ms ミリ秒たっても返事がなければ、Safariが止まったとみなす */
	async request(method, path, body, ms = 45_000) {
		let value;
		try {
			const res = await fetch(DRIVER + path, {
				method,
				headers: { 'Content-Type': 'application/json' },
				body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify(body || {}),
				signal: AbortSignal.timeout(ms),
			});
			({ value } = await res.json());
		} catch (e) {
			this.broken = true;
			throw e;
		}
		if (value && value.error) throw new Error(`${method} ${path}: ${value.error} ${value.message}`);
		return value;
	}

	command(method, path, body) {
		return this.request(method, `/session/${this.id}${path}`, body);
	}

	async stop() {
		if (!this.broken) await this.request('DELETE', `/session/${this.id}`).catch(() => {});
		if (this.driver.exitCode !== null || this.driver.signalCode) return;
		const exited = new Promise((resolve) => this.driver.once('exit', resolve));
		this.driver.kill(this.broken ? 'SIGKILL' : 'SIGTERM');
		await exited;
	}
}

/** Playwrightの page の代わり */
class SafariPage {
	constructor(session) {
		this.session = session;
		this.address = 'about:blank';
		this.pointer = { x: 0, y: 0 };
		this.listeners = [];
		this.keyboard = {
			press: (combo) => this.pressKeys(combo),
			type: (text) => this.keyActions([...text].flatMap((c) => [['keyDown', c], ['keyUp', c]])),
		};
		this.mouse = {
			move: (x, y, { steps = 1 } = {}) => this.move(x, y, steps),
			down: () => this.pointerActions([{ type: 'pointerDown', button: 0 }]),
			up: () => this.pointerActions([{ type: 'pointerUp', button: 0 }]),
			click: (x, y, { button } = {}) => this.click(x, y, 1, button === 'right' ? 2 : 0),
			dblclick: (x, y) => this.click(x, y, 2),
		};
	}

	url() {
		return this.address;
	}

	on(event, listener) {
		if (event === 'pageerror') this.listeners.push(listener);
	}

	async goto(path) {
		this.address = path.startsWith('about:') ? path : ORIGIN + path;
		await this.session.command('POST', '/url', { url: this.address });
		await this.run(() => {
			window.pageErrors = [];
			window.addEventListener('error', (e) => window.pageErrors.push(e.message));
			window.addEventListener('unhandledrejection', (e) => window.pageErrors.push(String(e.reason)));
			// 失敗したときに原因を調べられるよう、届いた操作を残しておく
			window.received = [];
			['touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousedown', 'contextmenu', 'scroll'].forEach((type) => {
				window.addEventListener(type, (e) => {
					const point = e.changedTouches ? e.changedTouches[0] : e;
					const where = point.clientX === undefined ? '' : `(${Math.round(point.clientX)},${Math.round(point.clientY)})`;
					window.received.push(`${Math.round(performance.now())} ${type}${where} ${e.target.id || e.target.className || e.target.nodeName}`);
				}, true);
			});
			// Macが遅いと、すぐ離したつもりのタップが0.5秒を超え、Jspreadsheetの長押し（編集）になる。
			// タップのあいだは長押しの時計だけを遅らせる。拡張機能がメニューを出す時計は、そのままにする
			const { setTimeout } = window;
			window.setTimeout = (fn, ms, ...args) => {
				const slow = window.tapping && ms === 500 && !new Error().stack.includes('jspreadsheet_touch_extension');
				return setTimeout(fn, slow ? 10_000 : ms, ...args);
			};
		});
	}

	async run(fn, ...args) {
		const script = `
			const done = arguments[arguments.length - 1];
			new Promise((resolve) => resolve((${fn}).apply(null, arguments[0])))
				.then((value) => done({ value }), (e) => done({ error: String(e) }));`;
		const result = await this.session.command('POST', '/execute/async', { script, args: [args] });
		if (result.error) throw new Error(result.error);
		return result.value;
	}

	async evaluate(fn, arg) {
		const value = await this.run(fn, arg);
		await this.reportErrors();
		return value;
	}

	async reportErrors() {
		const errors = await this.run(() => (window.pageErrors || []).splice(0));
		errors.forEach((message) => this.listeners.forEach((listener) => listener({ message })));
	}

	async waitForTimeout(ms) {
		await sleep(ms);
		await this.reportErrors();
	}

	locator(css) {
		return new SafariLocator(this, [css]);
	}

	keyActions(actions) {
		return this.session.command('POST', '/actions', {
			actions: [{ type: 'key', id: 'keyboard', actions: actions.map(([type, value]) => ({ type, value })) }],
		});
	}

	async pressKeys(combo) {
		const keys = combo.split('+').map((k) => KEYS[k] || k);
		await this.keyActions([...keys.map((k) => ['keyDown', k]), ...keys.reverse().map((k) => ['keyUp', k])]);
	}

	pointerActions(actions, pointerType = 'mouse') {
		return this.session.command('POST', '/actions', {
			actions: [{ type: 'pointer', id: pointerType, parameters: { pointerType }, actions }],
		});
	}

	static moveTo(x, y) {
		return { type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(x), y: Math.round(y) };
	}

	async move(x, y, steps) {
		const from = this.pointer;
		const actions = [];
		for (let i = 1; i <= steps; i++) {
			actions.push(SafariPage.moveTo(from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps));
		}
		this.pointer = { x, y };
		await this.pointerActions(actions);
	}

	async click(x, y, count, button = 0) {
		this.pointer = { x, y };
		const once = [{ type: 'pointerDown', button }, { type: 'pointerUp', button }];
		await this.pointerActions([SafariPage.moveTo(x, y), ...Array(count).fill(once).flat()]);
	}

	/** points[0] を指で押し、hold ミリ秒たってから残りの点へ動かして離す（iPhoneのSafariだけ） */
	async touch(points, { hold, step }) {
		const isTap = points.length === 1 && hold < 500;
		// iPhoneシミュレータでは、画面の左上ではなくページの左上から数えた位置が押される
		const releases = () => window.received.filter((line) => /touch(end|cancel)/.test(line)).length;
		const released = await this.run(releases);
		const scroll = await this.run((tapping) => {
			window.tapping = tapping;
			return { x: window.scrollX, y: window.scrollY };
		}, isTap);
		const [start, ...rest] = points.map(({ x, y }) => SafariPage.moveTo(x + scroll.x, y + scroll.y));
		await this.pointerActions([
			start,
			{ type: 'pointerDown', button: 0 },
			...(isTap ? [] : [{ type: 'pause', duration: hold }]),
			...rest.map((move) => ({ ...move, duration: step })),
			{ type: 'pointerUp', button: 0 },
		], 'touch');
		// pointerUp だけでは指が離れないので、操作の終わりを伝える。
		// 指を動かした直後に伝えると、safaridriver が止まることがあるので、少し待つ
		if (!isTap) await sleep(150);
		await this.session.command('DELETE', '/actions');
		// シミュレータが遅いと、指を離した合図が何秒も遅れて届くことがあるので、届くまで待つ
		for (let i = 0; i < 100 && await this.run(releases) === released; i++) await sleep(150);
	}

	async screenshot() {
		return Buffer.from(await this.session.command('GET', '/screenshot'), 'base64');
	}
}

/** Playwrightの locator の代わり。steps はCSSセレクタか、何番目かを表す数字 */
class SafariLocator {
	constructor(page, steps) {
		this.page = page;
		this.steps = steps;
	}

	locator(css) {
		return new SafariLocator(this.page, [...this.steps, css]);
	}

	nth(index) {
		return new SafariLocator(this.page, [...this.steps, index]);
	}

	first() {
		return this.nth(0);
	}

	/** 見つかった要素の配列を fn(elements, arg) に渡す */
	async all(fn, arg) {
		return this.page.evaluate(`([steps, arg]) => {
			let elements = [document];
			for (const step of steps) {
				elements = typeof step === 'number'
					? elements.slice(step, step + 1)
					: [...new Set(elements.flatMap((e) => [...e.querySelectorAll(step)]))];
			}
			return (${fn})(elements, arg);
		}`, [this.steps, arg]);
	}

	evaluate(fn, arg) {
		return this.all(`([element], arg) => (${fn})(element, arg)`, arg);
	}

	boundingBox() {
		return this.all(([element]) => {
			const r = element && element.getBoundingClientRect();
			return r && (r.width || r.height) ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
		});
	}
}

const clean = (text) => text.replace(/\s+/g, ' ').trim();
const visible = ([e]) => {
	const r = e && e.getBoundingClientRect();
	return !!r && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
};

/** expect(locator) の代わり。それぞれ [実際の値を読む関数, 期待どおりか] */
const matchers = {
	toBeVisible: (l) => [() => l.all(visible), (v) => v],
	toBeHidden: (l) => [() => l.all(visible), (v) => !v],
	toBeFocused: (l) => [() => l.all(([e]) => !!e && document.activeElement === e), (v) => v],
	toHaveCount: (l, n) => [() => l.all((es) => es.length), (v) => v === n],
	toHaveText: (l, text, { useInnerText } = {}) => [
		() => l.all(([e], inner) => (inner ? e.innerText : e.textContent), useInnerText), (v) => clean(v) === clean(text)],
	toContainText: (l, text) => [() => l.all(([e]) => e.textContent), (v) => clean(v).includes(clean(text))],
	toHaveClass: (l, pattern) => [() => l.all(([e]) => e.className), (v) => pattern.test(v)],
	toHaveCSS: (l, name, value) => [() => l.all(([e], n) => getComputedStyle(e).getPropertyValue(n), name), (v) => v === value],
};

function expectLocator(locator, negate = false) {
	const result = {};
	for (const [name, matcher] of Object.entries(matchers)) {
		result[name] = async (...args) => {
			const [read, matches] = matcher(locator, ...args);
			const deadline = Date.now() + 5000;
			// シミュレータが遅れると、1回読むだけで5秒を超えることがある。時間だけで打ち切らず、10回は読む
			for (let reads = 1; ; reads++) {
				const actual = await read();
				if (!!matches(actual) !== negate) return;
				if (Date.now() > deadline && reads >= 10) {
					throw new Error(`${locator.steps.join(' > ')} が期待と違います: ${negate ? 'not.' : ''}${name}(${args.map(String).join(', ')})\n実際の値: ${JSON.stringify(actual)}`);
				}
				await sleep(100);
			}
		};
	}
	if (!negate) result.not = expectLocator(locator, true);
	return result;
}

const expect = new Proxy(baseExpect, {
	apply: (target, self, args) => (args[0] instanceof SafariLocator ? expectLocator(args[0]) : target(...args)),
});

/**
 * page をSafariに置き換える。Safariとの接続は使い回し、途中で止まったら次のテストでつなぎ直す。
 * つながらない、止まったという失敗は、test.fail と書いたテストの「失敗するのが期待どおり」に数えない。
 */
const fixtures = {
	safari: [async ({}, use) => {
		const holder = {};
		await use(holder);
		if (holder.session) await holder.session.stop();
	}, { scope: 'worker', timeout: 120_000 }],
	page: [async ({ safari }, use, testInfo) => {
		const { expectedStatus } = testInfo;
		testInfo.expectedStatus = 'passed';
		if (safari.session && safari.session.broken) {
			await safari.session.stop();
			safari.session = null;
		}
		if (!safari.session) safari.session = await SafariSession.start(process.env.JTE_SAFARI === 'ios');
		const page = new SafariPage(safari.session);
		await page.goto('about:blank');
		testInfo.expectedStatus = expectedStatus;
		await use(page);
		if (safari.session.broken) {
			testInfo.expectedStatus = 'passed';
			throw new Error('テストの途中でSafariが止まった');
		}
		if (testInfo.status !== testInfo.expectedStatus) {
			console.log((await page.run(() => window.received.slice(-40))).join('\n'));
			await testInfo.attach('screenshot', { body: await page.screenshot(), contentType: 'image/png' });
		}
	}, { timeout: 600_000 }],
};

module.exports = { expect, fixtures };
