// Face-down cards on the page: whoever isn't allowed to look finds the name nowhere in it.
//   python3 tools/build.py && node tools/shoot.cjs tests/facedown.scene.cjs /tmp/shots
const assert = require('assert/strict');
module.exports = async (p, shot) => {
  await p.evaluate(async () => {
    const deck = ['Exalted Angel', 'Wear // Tear', 'Unholy Annex // Ritual Chamber', ...Array(20).fill('Plains')]; await angelus.begin(['Ana', 'Ben'].map(name => ({ name, deck, commanders: [] })), { seed: 3, first: 0, shuffle: false }); while (angelus.session.game.decision.what === 'mulligan') angelus.send({ pick: ['keep'] });
    window.G = () => angelus.session.game; const by = m => angelus.send({ manual: { quiet: true, ...m } }); let n = 0; while (G().s.step !== 'main1' && n++ < 30) angelus.send({ do: 'pass' });
    const mine = n => Object.values(G().s.objs).find(o => o.defs?.[0].name === n && o.owner === 0 && o.zone !== 'battlefield').id; window.mine = mine; for (let i = 0; i < 8; i++) by({ op: 'move', id: mine('Plains'), to: 'battlefield', controller: 0 }); for (const c of ['Exalted Angel', 'Wear', 'Unholy Annex']) if (G().obj(mine(c)).zone !== 'hand') by({ op: 'move', id: mine(c), to: 'hand' });
  });
  const seen = () => p.evaluate(() => document.querySelector('main').outerHTML + document.querySelector('#stack').outerHTML + document.querySelector('#side').outerHTML + document.querySelector('#bar').outerHTML + document.querySelector('#preview').outerHTML), hover = async k => { const b = await p.locator(`#table [data-id="${k}"], #stack [data-id="${k}"]`).first().boundingBox(); await p.mouse.move(2, 2); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 }); await p.waitForTimeout(150); };
  const until = async i => { let n = 0; do { await p.evaluate(() => { const q = G().decision; angelus.send(q.kind === 'priority' ? { do: 'pass' } : q.kind === 'attack' ? { attacks: {} } : q.kind === 'block' ? { blocks: {} } : { pick: q.options.slice(0, q.min).map(o => o.key) }); }); } while (await p.evaluate(() => G().decision.player) !== i && n++ < 60); await p.waitForTimeout(300); };
  const step = async (name, f) => { try { await f(); console.log('ok   ' + name); } catch (e) { await shot('failed ' + name.slice(0, 30)); console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 4).join(' ')); process.exitCode = 1; } };
  if (await p.locator('#side').isHidden()) await p.click('#b-log'); await p.waitForTimeout(300);
  await step('split cards in hand carry both names', async () => { assert.match(await seen(), /Wear \/\/ Tear/); });
  await step('cast face down: the caster sees it, the other player doesn\'t, on the stack', async () => {
    await p.evaluate(() => { const id = mine('Exalted Angel'); window.ANGEL = id; angelus.send({ do: `cast:${id}:0:facedown` }); }); await p.waitForTimeout(300);
    await p.evaluate(() => { angelus.send({ do: 'pass' }); }); await p.waitForTimeout(300); const who = await p.evaluate(() => G().decision.player); assert.equal(who, 1); const k = await p.evaluate(() => G().s.zones.stack[0]); await hover(k); await p.evaluate(() => { const h = document.querySelector('#hand'); for (const c of [...h.children]) if (/Exalted/.test(c.outerHTML)) c.remove(); }); assert.doesNotMatch(await seen(), /Exalted/); await shot('stack for the other player');
  });
  await step('and on the table, with its 2/2, also when hovered', async () => {
    await p.evaluate(() => { angelus.send({ do: 'pass' }); }); await until(1); const k = await p.evaluate(() => G().permanents().find(c => c.faceDown).id); await hover(k); await p.evaluate(() => { for (const c of [...document.querySelector('#hand').children]) if (/Exalted/.test(c.outerHTML)) c.remove(); }); const h = await seen(); assert.doesNotMatch(h, /Exalted/); assert.match(h, /Face down/); assert.match(await p.locator(`#table [data-id="${k}"] .pt`).innerText(), /2\/2/); await shot('table for the other player');
  });
  await step('its controller does see what it is', async () => { await until(0); const k = await p.evaluate(() => G().permanents().find(c => c.faceDown).id); assert.match(await p.locator(`#table [data-id="${k}"]`).innerText(), /Face down: Exalted Angel/); await shot('table for its controller'); });
};
