// Opens the built page and runs a scene. node tools/shoot.cjs scene.cjs outdir [--video] [--phone] [--size=1920x1080]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../dist'), MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' };
(async () => {
  const [scene, out] = process.argv.slice(2), video = process.argv.includes('--video'), phone = process.argv.includes('--phone'), wh = process.argv.join(' ').match(/--size=(\d+)x(\d+)/); fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split(/[?#]/)[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
  const size = wh ? { width: +wh[1], height: +wh[2] } : phone ? { width: 390, height: 800 } : { width: 1440, height: 900 }, b = await chromium.launch(), c = await b.newContext({ viewport: size, deviceScaleFactor: video || wh ? 1 : 2, hasTouch: phone, ignoreHTTPSErrors: true, ...(video ? { recordVideo: { dir: out, size } } : {}) }), p = await c.newPage(), bad = [];
  p.on('pageerror', e => bad.push(e.stack || e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && bad.push(m.text()));
  await p.goto(`http://localhost:${srv.address().port}/#empty`); await p.waitForFunction(() => window.angelus);
  try { await require(path.resolve(scene))(p, async n => { await p.screenshot({ path: path.join(out, n + '.png') }); }); } catch (e) { bad.push(e.stack); await p.screenshot({ path: path.join(out, 'failed.png') }); }
  await c.close(); await b.close(); srv.close(); console.log(bad.length ? 'PROBLEMS:\n' + bad.join('\n') : 'no page errors'); process.exitCode = bad.length ? 1 : 0;
})();
