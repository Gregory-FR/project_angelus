// The whole film: node studio/make.cjs FILM.json out.mp4 [--small] [--from 10 --to 20] [--parts 4]
// Several browsers each draw a stretch; FFmpeg joins them with the sound. A film with "clear": true has no background: it becomes a .mov that can lie over another video.
const { serve, open, film } = require('./shoot.cjs'), fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : +process.argv[i + 1]; };
(async () => {
  const m = film(process.argv[2]), out = process.argv[3], small = process.argv.includes('--small'), fps = small ? 15 : m.fps, total = m.times.total, from = arg('from', 0), to = Math.min(arg('to', total), total), N = Math.floor((to - from) * fps + 1e-6), parts = arg('parts', 4), s = await serve(), files = [], t0 = Date.now(), end = m.clear ? '.mov' : '.mp4';
  const w = small ? m.size[0] / 2 : m.size[0], tv = `in_range=pc:out_range=tv:out_color_matrix=bt709`;
  const code = m.clear ? ['-vf', `scale=${w}:-2`, '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '8', '-qscale:v', small ? '11' : '9'] : ['-vf', small ? `scale=${w}:-2:${tv},format=yuv420p` : `scale=${tv},format=yuv420p`, '-c:v', 'libx264', '-threads', '1', '-preset', small ? 'veryfast' : 'fast', '-crf', small ? '24' : '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
  await Promise.all([...Array(parts)].map(async (_, k) => {
    const a = Math.floor(N * k / parts), b = Math.floor(N * (k + 1) / parts), f = `${out}.${k}${end}`; files[k] = f; const { b: br, p } = await open(s, m);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', m.clear ? 'png' : 'mjpeg', '-i', '-', ...code, f], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok, no) => ff.on('close', c => c ? no(new Error('ffmpeg')) : ok()));
    for (let i = a; i < b; i++) { await p.evaluate(t => seek(t), from + i / fps); const pic = await p.screenshot(m.clear ? { type: 'png', omitBackground: true } : { type: 'jpeg', quality: small ? 80 : 94 }); if (!ff.stdin.write(pic)) await new Promise(ok => ff.stdin.once('drain', ok)); }
    ff.stdin.end(); await done; await br.close();
  }));
  s.close(); fs.writeFileSync(out + '.txt', files.map(f => `file '${path.resolve(f)}'`).join('\n'));
  const snd = ['mix.wav', 'voice.wav'].map(f => path.join(m.work, f)).find(f => fs.existsSync(f));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', out + '.txt', '-ss', String(from), '-t', String(N / fps), '-i', snd, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...(m.clear ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'aac', '-b:a', '192k']), '-movflags', '+faststart', out]); for (const f of [...files, out + '.txt']) fs.unlinkSync(f);
  console.log(out, N, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + ' s');
})();
