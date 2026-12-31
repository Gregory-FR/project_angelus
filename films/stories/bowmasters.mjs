// Our own story. Wheel of Fortune into Orcish Bowmasters.
const alive = (t, order) => order.find(p => { const q = t.g.s.players[+p.slice(1)]; return !q.lost && q.life > 0; });
export default {
  title: 'Twenty-two arrows', file: 'bowmasters',
  players: [
    { name: 'Ana', life: 9, field: ['Goblin Guide', 'Mountain', 'Mountain', 'Mountain'], hand: ['Wheel of Fortune'], library: Array(20).fill('Mountain') },
    { name: 'Ben', life: 12, field: ['Swamp', 'Swamp', 'Swamp'], hand: ['Orcish Bowmasters', 'Swamp'], library: Array(20).fill('Swamp') },
    { name: 'Cal', life: 7, field: ['Llanowar Elves', 'Forest', 'Forest'], hand: ['Forest'], library: Array(20).fill('Forest') },
    { name: 'Dee', life: 5, field: ['Snapcaster Mage', 'Island', 'Island'], hand: ['Island'], library: Array(20).fill('Island') },
  ],
  lines: [
    ['me', "I killed three people with one card. I was one of them."],
    ['me', "My hand is empty. Well, almost empty. I have one card left, and it is Wheel of Fortune."],
    ['me', "Everybody discards their hand and draws seven cards. I tap three Mountains. What could go wrong?", t => t.cast('Wheel of Fortune')],
    ['me', "Ben says, before you do that. He taps two Swamps, and casts Orcish Bowmasters. It has flash.", t => { t.pass(); t.cast('Orcish Bowmasters', 1); }],
    ['me', "It comes in, it shoots me for one, and he gets a little Orc army.", t => t.step('some', 2)],
    ['me', "And now my Wheel of Fortune is still on the stack. I can not take it back."],
    ['me', "Everybody draws seven.", t => t.step('some', 1)],
    ['me', "Orcish Bowmasters triggers whenever an opponent draws a card. Three opponents. Seven cards each. That is twenty one arrows."],
    ['me', "Dee goes first. Five arrows.", t => t.step('some', 5)],
    ['me', "Then Cal. Seven arrows.", t => t.step('some', 7)],
    ['me', "And then he looks at me. I was on nine. He already shot me once. Eight arrows, please.", t => t.step('rest')],
    ['me', "Ben still had one left over. And an Orc army the size of a house."],
    ['me', "If somebody has two black mana open, do not cast the Wheel."],
  ],
  target: (t, q) => alive(t, t.g.s.log.some(l => /^Wheel of Fortune resolves/.test(l.text)) ? ['p3', 'p2', 'p0'] : ['p0']),
};
