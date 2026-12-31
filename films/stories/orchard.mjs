// Our own story. Repercussion, Blasphemous Act, and a present.
export default {
  title: 'A free ghost', file: 'orchard',
  players: [
    { name: 'Ana', life: 13, field: ['Repercussion', 'Mountain', 'Mountain', 'Mountain', 'Mountain'], hand: ['Blasphemous Act'] },
    { name: 'Ben', life: 38, field: ['Serra Angel', 'Savannah Lions', 'Wall of Omens', 'Plains', 'Plains'] },
    { name: 'Cal', life: 4, field: ['Forbidden Orchard'] },
    { name: 'Dee', life: 25, field: ['Llanowar Elves', 'Grizzly Bears', 'Forest', 'Forest'] },
  ],
  lines: [
    ['me', "Never accept a present in a game of Commander."],
    ['me', "I have Repercussion. When a creature is dealt damage, its controller takes the same damage.", null, .25, ['Repercussion | pop right big for 3s', 'Repercussion | bar bottom left text "Damage to your creature is damage to you" for 4s late 3.2s']],
    ['me', "And I have Blasphemous Act. Thirteen damage to each creature. You see where this is going."],
    ['me', "Ben has three creatures. That is thirty nine damage. He is on thirty eight. Dee has two. Twenty six. Dee is on twenty five."],
    ['me', "I have no creatures. So I take nothing. It is perfect. I cast it.", t => t.cast('Blasphemous Act')],
    ['me', "Cal has no creatures either. Cal has one land. I will deal with Cal later."],
    ['me', "Then Cal taps his one land. Forbidden Orchard. He does not even need the mana.", t => { while (t.q.player !== 2) t.quiet(); t.use('Forbidden Orchard', 0); if (t.q.what === 'target') t.say('p0'); }],
    ['me', "When he taps it, an opponent gets a one one ghost. For free. He says, here. This one is for you.", t => t.step('some', 1)],
    ['me', "Aw. That is so sweet, I say. And then I stop saying things."],
    ['me', "Thirteen damage to each creature. Each creature.", t => t.step('some', 1)],
    ['me', "All the triggers are mine, so I choose the order. Ben goes first. Thirty nine.", t => t.step('some', 3)],
    ['me', "Then Dee. Twenty six.", t => t.step('some', 2), 1.3],
    ['me', "And then there is one trigger left. It has my ghost on it. I am on thirteen."],
    ['me', "Boo.", t => t.step('all'), 1.2],
    ['me', "Cal won a four player game with one land. He did not even untap it."],
  ],
};
