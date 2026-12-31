export default {
  title: 'The worm in the library', file: 'panglacial',
  players: [
    { name: 'Ana', life: 8, field: ['Loxodon Smiter', 'Forest', 'Plains', 'Forest', 'Plains'] },
    { name: 'Dee', life: 4, field: ['Evolving Wilds', 'Forest', 'Forest', 'Forest', 'Island', 'Island', 'Island', 'Forest'], library: ['Island', 'Panglacial Wurm', 'Forest', 'Island'] },
  ],
  lines: [
    ['me', "I want to tell you about the time I lost to a card that was still in the library."],
    ['me', "Dee is on four life. No creatures. No cards in hand. I have Loxodon Smiter, a four four."],
    ['me', "I attack. Four damage, four life. It is over.", t => t.attack({ 'Loxodon Smiter': 'p1' })],
    ['me', "Dee says, before blocks, I will crack my Evolving Wilds. Sure. Whatever. Thin your deck.", t => { t.pass(); t.use('Evolving Wilds'); }],
    ['me', "Dee picks up the library, starts searching, and stops. In the middle of the search, Dee casts Panglacial Wurm.", t => { t.pass(2); t.say('cast:' + t.id('Panglacial Wurm')); }],
    ['me', "From the library. While searching. You can really do that. It says so on the card.", t => t.say('Forest')],
    ['me', "Now there is a nine five in front of me, and it blocks.", t => { t.step('rest'); t.block({ 'Panglacial Wurm': 'Loxodon Smiter' }); t.step('all'); }],
    ['me', "My Smiter is dead. Dee is still on four. And I am staring at an empty hand."],
    ['me', "Next turn, Panglacial Wurm attacks me. Nine damage. I have eight life.", t => { t.endTurn(); t.attack({ 'Panglacial Wurm': 'p0' }); t.step('all'); }],
    ['me', "I still ask about it, every single game."],
  ],
};
