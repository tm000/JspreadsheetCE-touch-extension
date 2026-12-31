// どの送り方なら指を動かす操作が終わるかを調べる
process.env.JTE_SAFARI = 'ios';
const { spawn, execSync } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const D = 'http://localhost:4445'; let driver, id;
const req = async (m, p, b, t = 10000) => { const r = await fetch(D + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: m === 'POST' ? JSON.stringify(b || {}) : undefined, signal: AbortSignal.timeout(t) }); const { value } = await r.json(); if (value && value.error) throw new Error(value.error + ' ' + value.message); return value; };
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
const g = {
	tap: () => [mv(100, 200, 0), down, up],
	long: () => [mv(100, 200, 0), down, pause(800), up],
	five50: () => [mv(100, 200, 0), down, pause(50), ...pts(5).map((p) => mv(...p, 50)), up],
	twenty16: () => [mv(100, 200, 0), down, pause(50), ...pts(20).map((p) => mv(...p, 16)), up],
	twenty16pause: () => [mv(100, 200, 0), down, pause(50), ...pts(20).map((p) => mv(...p, 16)), pause(200), up, pause(50)],
};
const del = () => req('DELETE', `/session/${id}/actions`);
const lifts = {
	pause150: async () => { await sleep(150); await act([pause(0)]); },
	del150: async () => { await sleep(150); await del(); },
	up150: async () => { await sleep(150); await act([up]); },
	pause0: () => act([pause(0)]),
	del0: del,
};
(async () => {
	spawn('node', ['tests/support/server.js', '4173'], { stdio: 'inherit' }); await start();
	const sum = {};
	for (const n of [1, 2, 3, 4, 5]) for (const lift of Object.keys(lifts)) for (const name of ['tap', 'long', 'five50', 'twenty16']) {
		const out = []; const key = lift + ' ' + name; sum[key] = sum[key] || [];
		const step = async (label, f) => { const t = Date.now(); try { const r = await f(); out.push(label + ' ' + (Date.now() - t) + 'ms' + (r ? ' ' + r : '')); return r; } catch (x) { out.push(label + ' FAIL'); throw x; } };
		try {
			await req('POST', `/session/${id}/url`, { url: 'http://localhost:4173/tests/support/fixture.html' });
			await js(`document.body.innerHTML='<div id=a style="position:absolute;left:80px;top:180px;width:60px;height:60px;background:red"></div><div style="height:3000px"></div>';window.log=[];const a=document.getElementById('a');for(const t of ['touchstart','touchmove','touchend','touchcancel','mousedown','mouseup','click'])addEventListener(t,e=>{if(t!=='touchmove'||log[log.length-1]!=='m')log.push(t==='touchmove'?'m':t.replace('touch','')+(e.touches&&e.touches[0]?Math.round(e.touches[0].clientX):''));},true);a.addEventListener('touchmove',e=>{e.preventDefault();a.style.display='none';},{passive:false});`);
			await step('g', () => act(g[name]()));
			await step('lift', lifts[lift]);
			await sleep(400);
			sum[key].push((await step('log', () => js('return log.splice(0).join(" ")+" y="+scrollY'))));
		} catch (x) { sum[key].push('HANG'); console.log('DIAG', key, n, out.join(' | '), x.message); await start(); }
	}
	for (const [k, v] of Object.entries(sum)) console.log('DIAG', k, JSON.stringify(v));
	process.exit(0);
})();
