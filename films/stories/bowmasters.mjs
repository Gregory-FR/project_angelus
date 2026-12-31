// Our own story. Wheel of Fortune into Orcish Bowmasters.
let n = 0; // the first arrow is for entering; then 21 at once. The last one put on the stack is the first to land.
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
    ['me', "Ben says, before you do that. He taps two Swamps, and casts Orcish Bowmasters. It has flash.", t => { t.pass(); t.cast('Orcish Bowmasters'); }],
    ['me', "It comes in, it shoots me for one, and he gets a little Orc army.", t => t.step('some', 2)],
    ['me', "And now my Wheel of Fortune is still on the stack. I can not take it back."],
    ['me', "Everybody draws seven.", t => t.step('some', 1)],
    ['me', "Orcish Bowmasters triggers whenever an opponent draws a card. Three opponents. Seven cards each. That is twenty one arrows."],
    ['me', "He has to pick every target right now, before the first one lands. So he counts them out, very slowly."],
    ['me', "Five for Dee.", t => t.step('some', 5), 2.4],
    ['me', "Seven for Cal.", t => t.step('some', 7), 3.2],
    ['me', "And then he looks at me. I was on nine, and he already shot me once. Eight for me.", t => t.step('rest')],
    ['me', "Ben still had one left over. And a twenty one, twenty one Orc Army."],
    ['me', "If somebody has two black mana open, do not cast the Wheel."],
  ],
  target: (t, q) => q.what !== 'target' ? null : n++ === 0 ? 'p0' : n <= 10 ? 'p0' : n <= 17 ? 'p2' : 'p3',
};
