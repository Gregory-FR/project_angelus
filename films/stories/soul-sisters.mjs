// Our own story. Each line: [who speaks, what they say, what happens on the table meanwhile].
export default {
  title: 'Four goblins', file: 'soul-sisters',
  players: [
    { name: 'Ana', life: 11, field: ['Krenko, Mob Boss', 'Goblin Chieftain', 'Goblin Warchief', 'Skirk Prospector', 'Impact Tremors', 'Mountain', 'Mountain', 'Mountain'] },
    { name: 'Ben', life: 3, field: ['Soul Warden', "Soul's Attendant", 'Archangel of Thune', 'Plains', 'Plains', 'Plains'] },
    { name: 'Cal', life: 22, field: ['Llanowar Elves', 'Forest', 'Forest'] },
    { name: 'Dee', life: 17, field: ['Snapcaster Mage', 'Island', 'Island'] },
  ],
  lines: [
    ['me', "This is the worst beat I have ever taken, and I did it to myself."],
    ['me', "Four player Commander. Ben is on three life. Three! I have Krenko, Mob Boss, and three more goblins."],
    ['me', "And I have Impact Tremors. Every creature that enters under my control deals one damage to each opponent."],
    ['me', "So I do the math. I tap Krenko, I make four goblins, that is four damage. Ben is dead.", t => t.use('Krenko, Mob Boss')],
    ['me', "Ben smiles, and he points at Soul Warden. And then he points at Soul's Attendant."],
    ['me', "Four goblins enter the battlefield.", t => t.step('tokens')],
    ['me', "It is my turn, so my triggers go on the stack first. That means they resolve last. Ben gains his life before I deal any damage.", t => t.step('rest', 4)],
    ['me', "One, two, three, four. Five, six, seven, eight.", t => t.step('rest', 8)],
    ['me', "And every single time, Archangel of Thune puts a counter on everything he has.", t => t.step('rest', 4)],
    ['me', "Then my four damage finally lands. Ben goes from eleven to seven.", t => t.step('rest')],
    ['me', "I pass the turn. Ben untaps, and swings with Archangel of Thune. It is an eleven twelve now, with flying.", t => { t.endTurn(); t.attack({ 'Archangel of Thune': 'p0' }); }],
    ['me', "I look at my life total. I am on eleven.", t => t.step('all')],
    ['me', "I have never tapped Krenko without counting the soul sisters again."],
  ],
};
