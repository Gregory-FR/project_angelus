// Our own story. Phage the Untouchable meets a very small bird.
export default {
  title: 'Welcome back', file: 'phage',
  players: [
    { name: 'Ana', life: 34, field: Array(7).fill('Swamp'), hand: ['Phage the Untouchable'] },
    { name: 'Ben', life: 12, field: ['Plains', 'Plains', 'Plains'], hand: ['Flickerwisp'] },
    { name: 'Cal', life: 15, field: ['Grizzly Bears', 'Forest', 'Forest'] },
  ],
  lines: [
    ['me', "This is my favorite card. It has killed exactly one player."],
    ['me', "Phage the Untouchable. If she hits you, you lose the game. Not some life. The game.", null],
    ['me', "There is one catch. If you did not cast her from your hand, you lose the game.", null, .25, 'Phage the Untouchable | bar bottom left text "Not cast from your hand? You lose the game" for 5s'],
    ['me', "Fine. I have seven Swamps. I cast her from my hand. Like an adult.", t => t.cast('Phage the Untouchable')],
    ['me', "She enters. I do not lose the game. I say that out loud.", t => t.step('all')],
    ['me', "Next turn, somebody dies. Ben and Cal both know it."],
    ['me', "Ben untaps, and plays Flickerwisp. A three one, with wings.", t => { t.endTurn(); t.until('main1'); t.cast('Flickerwisp'); t.step('some', 1); }],
    ['me', "It exiles Phage. Okay. That hurts, but I am on thirty four life. I will live.", t => t.step('some', 1)],
    ['me', "Then Ben says, do not worry. She comes back at the end of the turn."],
    ['me', "I say, thank you, Ben. That is really nice of you."],
    ['me', "And Cal, very quietly, says. From where?", null, .9],
    ['me', "Phage comes back.", t => { while (!t.stack().includes('Phage the Untouchable')) t.quiet(); }, .8],
    ['me', "Not from my hand.", t => t.step('all'), .8],
    ['me', "Thirty four life. Nobody even attacked me."],
    ['me', "She has now killed exactly two players. Both of them were me."],
  ],
  target: (t, q) => q.what === 'target' ? t.id('Phage the Untouchable') : null,
};
