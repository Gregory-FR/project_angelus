// The whole film: node shorts/make.cjs out/short.mp4 [--small] [--from 10 --to 20] [--parts 4]
// Several browsers each draw a stretch of the frames; FFmpeg joins them with out/mix.wav (or out/voice.wav).
const { serve, open } = require('./shoot.cjs'), fs = require('fs'), { spawn, execFileSync } = require('child_process');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : +process.argv[i + 1]; };
(async () => {
  const out = process.argv[2], small = process.argv.includes('--small'), ep = process.env.EP || 'ratadrabik-boromir', fps = small ? 15 : 30, total = JSON.parse(fs.readFileSync(__dirname + '/out/times.json')).total, from = arg('from', 0), to = Math.min(arg('to', total), total), N = Math.floor((to - from) * fps), parts = arg('parts', 4), s = await serve(), files = [], t0 = Date.now();
  await Promise.all([...Array(parts)].map(async (_, k) => {
    const a = Math.floor(N * k / parts), b = Math.floor(N * (k + 1) / parts), f = `${out}.${k}.mp4`; files[k] = f; const { b: br, p } = await open(s, ep);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-vf', small ? 'scale=540:-2:in_range=pc:out_range=tv,format=yuv420p' : 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-threads', '1', '-preset', small ? 'veryfast' : 'fast', '-crf', small ? '24' : '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', f], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise(ok => ff.on('close', ok));
    for (let i = a; i < b; i++) { await p.evaluate(t => seek(t), from + i / fps); const pic = await p.screenshot({ type: 'jpeg', quality: small ? 80 : 94 }); if (!ff.stdin.write(pic)) await new Promise(ok => ff.stdin.once('drain', ok)); }
    ff.stdin.end(); await done; await br.close();
  }));
  s.close(); fs.writeFileSync(out + '.txt', files.map(f => `file '${require('path').resolve(f)}'`).join('\n'));
  const mix = __dirname + '/out/mix.wav', snd = fs.existsSync(mix) ? mix : __dirname + '/out/voice.wav';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', out + '.txt', '-ss', String(from), '-t', String(N / fps), '-i', snd, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]); for (const f of [...files, out + '.txt']) fs.unlinkSync(f);
  console.log(out, N, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + ' s');
})();
