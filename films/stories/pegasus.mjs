// Our own story. Storm Herd into Rakdos Charm: always exactly enough.
export default {
  title: 'Exactly enough', file: 'pegasus',
  players: [
    { name: 'Ana', life: 23, field: Array(10).fill('Plains'), hand: ['Storm Herd'] },
    { name: 'Ben', life: 20, field: ['Swamp', 'Mountain'], hand: ['Rakdos Charm'] },
  ],
  lines: [
    ['me', "I once lost to my own horses."],
    ['me', "I have ten lands. That took all evening. And I have one card in hand. Storm Herd."],
    ['me', "It costs ten mana, and it makes one flying Pegasus for every life I have. I am on twenty three.", t => t.cast('Storm Herd')],
    ['me', "So I make twenty three flying horses.", t => t.step('tokens'), 1.2],
    ['me', "Ben is on twenty. He has two lands, and no creatures. Next turn I attack, and it is over."],
    ['me', "I tell him to count them. Take your time, I say."],
    ['me', "So Ben counts my horses. Then he looks at my life total. Then he counts them again."],
    ['me', "He taps both lands. Rakdos Charm.", t => { t.pass(); t.cast('Rakdos Charm', 'Each creature'); }],
    ['me', "It is a small card with three choices. I have never seen anybody pick the third one."],
    ['me', "Each creature deals one damage to its controller.", null, .25, 'Rakdos Charm | bar top left text "Each creature deals 1 damage to its controller" for 4.5s'],
    ['me', "Twenty three horses turn around, and look at me.", t => t.step('all'), 1.4],
    ['me', "One each. Twenty three damage. Twenty three life."],
    ['me', "People say, you should have had one more life. I did the math. That is just one more horse."],
  ],
};
