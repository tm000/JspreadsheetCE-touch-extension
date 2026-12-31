// どの送り方なら指を動かす操作が終わるかを調べる
process.env.JTE_SAFARI = 'ios';
const { spawn, execSync } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const D = 'http://localhost:4445'; let driver, id;
const req = async (m, p, b, t = 20000) => { const r = await fetch(D + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: m === 'POST' ? JSON.stringify(b || {}) : undefined, signal: AbortSignal.timeout(t) }); const { value } = await r.json(); if (value && value.error) throw new Error(value.error + ' ' + value.message); return value; };
async function start() {
	try { execSync('pkill -9 safaridriver'); } catch (e) {}
	try { execSync('xcrun simctl terminate booted com.apple.mobilesafari'); } catch (e) {}
	await sleep(2000);
	driver = spawn('safaridriver', ['-p', '4445'], { stdio: 'inherit' }); await sleep(3000);
	for (let i = 0; i < 5; i++) { try { const s = await req('POST', '/session', { capabilities: { alwaysMatch: { platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone' } } }, 240000); id = s.sessionId; break; } catch (e) { console.log('start', e.message); await sleep(5000); } }
	await req('POST', `/session/${id}/timeouts`, { script: 15000, pageLoad: 30000 });
}
const js = (s) => req('POST', `/session/${id}/execute/sync`, { script: s, args: [] });
const act = (a) => req('POST', `/session/${id}/actions`, { actions: [{ type: 'pointer', id: 'touch', parameters: { pointerType: 'touch' }, actions: a }] });
const mv = (x, y, d) => ({ type: 'pointerMove', duration: d, origin: 'viewport', x, y });
const down = { type: 'pointerDown', button: 0 }, up = { type: 'pointerUp', button: 0 }, pause = (d) => ({ type: 'pause', duration: d });
const pts = (n) => Array.from({ length: n }, (_, i) => [100 + (i + 1) * 5, 200 + (i + 1) * 5]);
const variants = {
	one200: [[mv(100, 200, 0), down, pause(50), mv(200, 300, 200), up]],
	one0: [[mv(100, 200, 0), down, pause(50), mv(200, 300, 0), up]],
	five50: [[mv(100, 200, 0), down, pause(50), ...pts(5).map((p) => mv(...p, 50)), up]],
	five16: [[mv(100, 200, 0), down, pause(50), ...pts(5).map((p) => mv(...p, 16)), up]],
	twenty50: [[mv(100, 200, 0), down, pause(50), ...pts(20).map((p) => mv(...p, 50)), up]],
	twenty16: [[mv(100, 200, 0), down, pause(50), ...pts(20).map((p) => mv(...p, 16)), up]],
	five0pause: [[mv(100, 200, 0), down, pause(50), ...pts(5).flatMap((p) => [mv(...p, 0), pause(20)]), up]],
	separate: [[mv(100, 200, 0), down], ...pts(5).map((p) => [mv(...p, 0)]), [up]],
};
(async () => {
	spawn('node', ['tests/support/server.js', '4173'], { stdio: 'inherit' }); await start();
	for (const page of ['plain', 'prevent', 'hide']) for (const [name, calls] of Object.entries(variants)) {
		try {
			await req('POST', `/session/${id}/url`, { url: 'http://localhost:4173/tests/support/fixture.html' });
			await js(`document.body.innerHTML='<div id=a style="position:absolute;left:80px;top:180px;width:60px;height:60px;background:red"></div><div style="height:3000px"></div>';window.log=[];const a=document.getElementById('a');const t0=performance.now();for(const t of ['touchstart','touchmove','touchend','touchcancel','scroll'])addEventListener(t,e=>log.push(t+'@'+Math.round(performance.now()-t0)+(e.touches&&e.touches[0]?':'+Math.round(e.touches[0].clientX)+','+Math.round(e.touches[0].clientY):'')),true);if('${page}'!=='plain')a.addEventListener('touchmove',e=>{e.preventDefault();if('${page}'==='hide')a.style.display='none';},{passive:false});`);
			const t = Date.now(); let e = '';
			try { for (const c of calls) await act(c); e = 'ok'; } catch (x) { e = 'HUNG ' + x.message; }
			const ms = Date.now() - t; if (e === 'ok') await req('DELETE', `/session/${id}/actions`).catch((x) => { e += ' del:' + x.message; });
			let log = ''; try { log = (await js('return log.join(" ")')); } catch (x) { log = 'nolog ' + x.message; }
			console.log('DIAG', page, name, e, ms + 'ms', log);
			if (e !== 'ok') await start();
		} catch (x) { console.log('DIAG', page, name, 'ERR', x.message); await start(); }
	}
	process.exit(0);
})();
