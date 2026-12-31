// Our own story. Show and Tell, Pact of Negation, and a land.
export default {
  title: 'Five lands', file: 'pact',
  players: [
    { name: 'Ana', life: 20, field: Array(5).fill('Island'), hand: ['Show and Tell', 'Pact of Negation', 'Emrakul, the Aeons Torn'], library: Array(10).fill('Island') },
    { name: 'Ben', life: 20, field: ['Island', 'Island'], hand: ['Counterspell', 'Strip Mine'], library: Array(10).fill('Island') },
  ],
  lines: [
    ['me', "I had the biggest creature in the game, on turn five. I lost to a land."],
    ['me', "I cast Show and Tell. We may each put a card from our hand onto the battlefield, for free.", t => t.cast('Show and Tell')],
    ['me', "Ben says no. Counterspell.", t => { t.pass(); t.cast('Counterspell', 'Show and Tell'); }],
    ['me', "But I have Pact of Negation. It costs zero. You pay five mana on your next upkeep, or you lose the game.", t => { t.pass(); t.cast('Pact of Negation', 'Counterspell'); }, .25, ['Pact of Negation | pop right big for 3s', 'Pact of Negation | bar bottom left text "Pay 5 mana on your next upkeep, or lose the game" for 4.5s late 3.2s']],
    ['me', "I have five lands. I can count to five.", t => t.step('some', 1)],
    ['me', "So Show and Tell resolves. I already know my card. Emrakul. Fifteen power. Flying.", t => { while (t.q.kind === 'priority') t.pass(); t.say('Emrakul'); }],
    ['me', "But Ben may put in a card too. He thinks about it. Then we turn them over.", t => t.say('Strip Mine')],
    ['me', "His card is a land. A land! I laughed at him. Out loud."],
    ['me', "Then it is his turn. Strip Mine. Destroy target land.", t => { t.endTurn(); t.until('main1'); t.use('Strip Mine', 1, t.ids('Island')[0]); t.step('all'); }],
    ['me', "Now I have four lands. And I can also count to four."],
    ['me', "My turn. I untap. And the upkeep comes before I draw a card.", t => { while (t.g.s.turn < 3 || !t.g.s.zones.stack.length) t.quiet(); }],
    ['me', "Pay five, or lose the game.", t => t.step('all'), .8],
    ['me', "Emrakul never attacked. He just stood there, and watched."],
    ['me', "I looked at the top card of my library. It was an Island."],
  ],
};
