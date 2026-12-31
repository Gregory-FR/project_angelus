// Our own story. Eight attackers, and nobody home.
export default {
  title: 'Nobody home', file: 'hellrider',
  players: [
    { name: 'Ana', life: 2, field: ['Goblin Chieftain', 'Goblin Warchief', 'Mogg Fanatic', ...Array(5).fill('Mountain')], hand: ['Goblin Rally', 'Hellrider'], library: Array(10).fill('Mountain') },
    { name: 'Ben', life: 8, field: ['Serra Angel', 'Wall of Omens', 'Plains', 'Plains', 'Plains'], hand: ["Teferi's Protection"], library: Array(10).fill('Plains') },
    { name: 'Cal', life: 19, field: ['Grizzly Bears', 'Forest', 'Forest'], library: Array(10).fill('Forest') },
  ],
  before: t => { t.cast('Goblin Rally'); t.resolve(); t.endTurn(); t.endTurn(); t.endTurn(); t.until('main1'); },
  lines: [
    ['me', "I have never hit anybody so hard, who was not there."],
    ['me', "I am on two life. Two. But I have seven goblins, and Ben is on eight."],
    ['me', "And I just drew Hellrider. It has haste.", t => { t.cast('Hellrider'); t.step('all'); }],
    ['me', "Whenever one of my creatures attacks, Hellrider deals one damage. Eight attackers. Eight damage. Blocking does not even matter.", null, .25, 'Hellrider | bar bottom left text "1 damage to the player for every attacker" for 5s'],
    ['me', "Cal has one creature. Grizzly Bears. So I ignore Cal."],
    ['me', "I send everybody at Ben. Everybody.", t => t.attack(Object.fromEntries([...t.g.field().values()].filter(c => c.controller === 0 && c.types.includes('creature')).map(c => [c.id, 'p1'])))],
    ['me', "Eight triggers. Eight life. I am already putting out my hand."],
    ['me', "Ben taps three lands. Teferi's Protection.", t => { while (t.q.kind !== 'priority' || t.q.player !== 1) t.quiet(); t.cast("Teferi's Protection"); }],
    ['me', "And Ben leaves. His creatures leave. His lands leave. His life total can not change.", t => t.step('some', 1), .25, "Teferi's Protection | bar top left text \"Ben's things phase out. Ben can't be damaged\" for 5s"],
    ['me', "Hellrider still does his best. One. Two. Three. All eight of them, into an empty chair.", t => t.step('all'), .25, 'Hellrider | bar bottom left x8 over 8.8s text "0 damage. Nobody is there" for 10.5s late 1.3s'],
    ['me', "So. Ben is gone until his next turn. And all my creatures are tapped."],
    ['me', "Then I remember that there are three people in this game."],
    ['me', "Ben gets his turn. He comes back, he smiles, and he does nothing.", t => { t.endTurn(); t.until('main1'); }],
    ['me', "He does not need to. Cal has not said a word yet. Cal has Grizzly Bears.", t => { t.endTurn(); t.attack({ 'Grizzly Bears': 'p0' }); }],
    ['me', "Two damage.", t => t.step('all'), .6],
    ['me', "Killed by a bear. A plain one. It does not even have text."],
  ],
};
