// Films a story: node films/record.cjs story.json voice.wav out.mp4 [width=1280] [fps=30]     Only the moving parts are photographed frame by frame.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), { execFileSync, spawn } = require('child_process');
const [, , src, wav, out, width = '1280', fps = '30'] = process.argv, here = __dirname, STOCK = path.join(here, 'stock'), UA = { 'User-Agent': 'AngelusTools/1.0', Accept: 'application/json;q=0.9,*/*;q=0.8' }, zlib = require('zlib');
async function grab(url, f) { if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(url + ' ' + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); await new Promise(r => setTimeout(r, 120)); } return f; }
async function picture(name, all) {
  const f = path.join(STOCK, name.replace(/[^A-Za-z0-9]+/g, '-') + '.jpg'); if (fs.existsSync(f)) return f; const c = all.get(name.toLowerCase());
  if (c) return grab(`https://cards.scryfall.io/normal/front/${c.id[0]}/${c.id[1]}/${c.id}.jpg`, f);
  const n = name.replace(/ Token$/, ''), r = await (await fetch(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(`!"${n}" t:token -is:digital`)}&order=released`, { headers: UA })).json(); await new Promise(r => setTimeout(r, 120)); const k = r.data?.find(x => x.image_uris) || r.data?.[0]; if (!k) throw new Error('No picture for ' + name); return grab((k.image_uris || k.card_faces[0].image_uris).normal, f);
}
(async () => {
  const data = JSON.parse(fs.readFileSync(src)), all = new Map(); for (const c of JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(here, '../playtest/.cache/cards.json.gz'))))) { all.set(c.n.toLowerCase(), c); for (const f of c.f) if (!all.has(f.n.toLowerCase())) all.set(f.n.toLowerCase(), c); }
  const names = new Set(); for (const f of data.frames) { f.cards.forEach(c => names.add(c.name)); f.stack.filter(s => s.card).forEach(s => names.add(s.name)); f.graves.flat().forEach(g => names.add(g.name)); }
  const pics = {}; for (const n of names) pics[n] = 'data:image/jpeg;base64,' + fs.readFileSync(await picture(n, all)).toString('base64');
  const W = +width, R = +fps, long = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).toString(), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: W / 1920 }); p.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
  await p.goto('file://' + path.join(here, 'stage.html')); await p.evaluate(([d, x]) => start(d, x), [data, pics]); await p.evaluate(() => { draw(0); return Promise.all([...document.images].map(i => i.decode())); }); const busy = await p.evaluate(() => busy());
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(R), '-c:v', 'mjpeg', '-i', '-', '-i', wav, '-vf', 'noise=alls=5:allf=t,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }); let last = null, shots = 0;
  for (let i = 0; i < long * R; i++) { const t = i / R, moving = busy.some(([a, z]) => t >= a - 1 / R && t <= z + 1 / R); if (moving || !last) { await p.evaluate(t => draw(t), t); last = await p.screenshot({ type: 'jpeg', quality: 93 }); shots++; } if (!ff.stdin.write(last)) await new Promise(r => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close(); console.log(out, long.toFixed(1) + ' s', shots + ' pictures');
})();
