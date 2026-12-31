// A whole game that can be saved, replayed, undone and shared: decks + seed + the list of answers.
import { Game } from './game.js';
import { autoAnswer } from './auto.js';
import { forecast } from './forecast.js';
export class Session {
  /** setup: {seed, format, first, mulligans, players:[{name, deck:[names], commanders:[names], life}]}; find: name -> card */
  constructor(setup, find, answers = []) { this.setup = setup; this.find = find; this.start(answers); }
  start(answers) {
    const s = this.setup;
    this.game = new Game({ ...s, players: s.players.map(p => ({ ...p, deck: (p.deck || []).map(this.find), commanders: (p.commanders || []).map(this.find) })) });
    for (const a of answers) this.game.answer(a);
  }
  answer(a) { return this.game.answer(a); }
  /** Back to before the last answer (or the last n). */
  undo(n = 1) { const r = this.game.record; this.start(r.slice(0, Math.max(0, r.length - n))); }
  /** What happens if nobody responds to what is on the stack. */
  ahead() { return forecast(() => new Session(this.setup, this.find, this.game.record).game); }
  /** What one player may know, without anything that is hidden from them (face-down cards, hands, libraries). */
  seen(player) { return this.game.seenBy(player); }
  /** A sensible quick answer, for players who play themselves. */
  auto(rand) { const a = autoAnswer(this.game, rand); return this.game.answer(a); }
  save() { return JSON.stringify({ angelus: 1, setup: this.setup, answers: this.game.record }); }
  static load(text, find) { const d = JSON.parse(text); if (d.angelus !== 1) throw new Error('That isn\'t a saved Angelus game.'); return new Session(d.setup, find, d.answers); }
}
