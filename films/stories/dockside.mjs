// Our own story. Fifteen Treasures, and a dragon that can count to twenty.
export default {
  title: 'Fifteen Treasures', file: 'dockside',
  players: [
    { name: 'Ana', life: 31, field: ['Mountain', 'Mountain'], hand: ['Dockside Extortionist'], library: Array(10).fill('Mountain') },
    { name: 'Ben', life: 9, field: ['Hellkite Tyrant', 'Sol Ring', 'Arcane Signet', 'Mind Stone', 'Great Furnace', 'Darksteel Citadel', 'Mountain'], library: Array(10).fill('Mountain') },
    { name: 'Cal', life: 22, field: ['Sol Ring', 'Fellwar Stone', 'Thought Vessel', 'Commander\'s Sphere', 'Seat of the Synod', 'Island'], library: Array(10).fill('Island') },
    { name: 'Dee', life: 27, field: ['Propaganda', 'Ghostly Prison', 'Sol Ring', 'Azorius Signet', 'Darksteel Citadel', 'Plains'], library: Array(10).fill('Plains') },
  ],
  lines: [
    ['me', "I made fifteen Treasures on turn two. I came last."],
    ['me', "My friends love artifacts. They have them everywhere. Little rings. Little stones. Fifteen things, on three boards."],
    ['me', "I have two lands, and one card. Dockside Extortionist.", t => { t.cast('Dockside Extortionist'); t.step('some', 1); }],
    ['me', "I get one Treasure for every artifact and enchantment they control. Fifteen.", t => t.step('all')],
    ['me', "I am rich. I have fifteen mana, and an empty hand. So I say, go. Next turn, you will see."],
    ['me', "Ben has a dragon. Hellkite Tyrant. Six damage, in the air. I am on thirty one, so I do not even look up.", t => { t.endTurn(); t.attack({ 'Hellkite Tyrant': 'p0' }); }],
    ['me', "Six damage. Fine.", t => { while (t.g.s.players[0].life === 31) t.quiet(); }],
    ['me', "Then Ben asks me to read the next line. When it hits a player, he takes all their artifacts.", null, .25, 'Hellkite Tyrant | bar top left text "Hits a player: takes all their artifacts" for 5s late 1.5s'],
    ['me', "All of them.", t => t.step('rest'), 1],
    ['me', "So I read one line further. If he starts his turn with twenty artifacts, he wins the game.", null, .25, 'Hellkite Tyrant | bar top left text "20 artifacts on your upkeep: you win the game" for 5s late 1s'],
    ['me', "He had five. I count my old Treasures. Fifteen."],
    ['me', "We get one turn each to stop him. Cal draws a land. Dee draws a land. I draw a land.", t => { t.endTurn(); t.endTurn(); t.endTurn(); }],
    ['me', "Good morning, says Ben. Twenty.", t => { t.endTurn(); while (!t.g.s.zones.stack.length) t.quiet(); t.step('all'); }],
    ['me', "I could have used up all my Treasures, before he took them. I thought of that in the car."],
  ],
};
