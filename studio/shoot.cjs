// Pictures of single moments: node studio/shoot.cjs FILM.json out.png 3.2 12 how+1.5     (seconds, or a line's name; KEEP=1 keeps the full-size ones too)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), http = require('http'), { execFileSync } = require('child_process'), ROOT = path.join(__dirname, '..');
const KIND = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
exports.serve = () => new Promise(ok => { const s = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT + path.sep)) return r.writeHead(403).end(); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': KIND[path.extname(f)] || 'text/plain' }); r.end(d || ''); }); }).listen(0, '127.0.0.1', () => ok(s)); });
/** Everything about a film: its file, its size and speed, and the folder with its voice, times and sounds. */
exports.film = file => { const f = path.resolve(file), ep = JSON.parse(fs.readFileSync(f, 'utf8')), name = path.basename(f, '.json'), work = path.resolve(path.dirname(f), ep.work || path.join(__dirname, 'out', name)); return { file: f, ep, name, work, size: ep.size || [1920, 1080], fps: ep.fps || 30, clear: !!ep.clear, times: JSON.parse(fs.readFileSync(path.join(work, 'times.json'))) }; };
exports.open = async (server, m) => {
  const web = f => '/' + path.relative(ROOT, f).split(path.sep).join('/'), b = await chromium.launch(), p = await b.newPage({ viewport: { width: m.size[0], height: m.size[1] } });
  p.on('console', c => c.type() === 'error' && !/404/.test(c.text()) && console.log('PAGE', c.text())); p.on('pageerror', e => console.log('PAGE', e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}/studio/stage.html?film=${encodeURIComponent(web(m.file))}&times=${encodeURIComponent(web(path.join(m.work, 'times.json')))}`); await p.waitForFunction('window.ready', null, { timeout: 30000 }); return { b, p };
};
if (require.main === module) (async () => {
  const [file, out, ...at] = process.argv.slice(2), m = exports.film(file), s = await exports.serve(), { b, p } = await exports.open(s, m), files = [];
  for (const a of at) { const l = /^([a-z][\w-]*?)(?:\+([\d.]+))?$/.exec(a), t = l ? m.times[l[1]].start + +(l[2] || 0) : +a; await p.evaluate(t => seek(t), t); const f = `${out}.${files.length}.${m.clear ? 'png' : 'jpg'}`; await p.screenshot({ path: f, ...(m.clear ? { omitBackground: true } : { type: 'jpeg', quality: 88 }) }); files.push(f); }
  await b.close(); s.close(); const wide = m.size[0] > m.size[1], cols = wide ? Math.min(3, files.length) : files.length, w = wide ? 860 : 432;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap(f => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}:v]scale=${w}:-2,setsar=1${m.clear ? `,split[p${i}][q${i}];[p${i}]drawbox=c=0x3a6b52:t=fill[r${i}];[r${i}][q${i}]overlay` : ''}[a${i}]`).join(';') + ';' + files.map((_, i) => `[a${i}]`).join('') + (files.length > 1 ? `concat=n=${files.length}:v=1:a=0,tile=${cols}x${Math.ceil(files.length / cols)}:padding=4` : 'null'), '-frames:v', '1', out]); if (!process.env.KEEP) files.forEach(f => fs.unlinkSync(f)); console.log(out);
})();
