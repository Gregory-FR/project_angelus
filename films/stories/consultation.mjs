// Our own story. Thassa's Oracle, and one blue mana.
export default {
  title: 'One blue mana', file: 'consultation',
  players: [
    { name: 'Ana', life: 31, field: ['Island', 'Island', 'Swamp', 'Swamp'], hand: ["Thassa's Oracle", 'Demonic Consultation'], library: Array(30).fill('Island') },
    { name: 'Ben', life: 28, field: ['Grizzly Bears', 'Forest', 'Forest'], library: Array(20).fill('Forest') },
    { name: 'Cal', life: 6, field: ['Island'], hand: ['Stifle'], library: Array(20).fill('Island') },
  ],
  lines: [
    ['me', "This is how you lose a game that you have already won."],
    ['me', "I have two cards in hand. Thassa's Oracle, and Demonic Consultation. If you know, you know."],
    ['me', "I play Thassa's Oracle. When it enters, I win the game if my library is small enough.", t => { t.cast("Thassa's Oracle"); t.step('some', 1); }],
    ['me', "The trigger is on the stack. So I cast Demonic Consultation, and I name a card that is not in my deck.", t => t.cast('Demonic Consultation')],
    ['me', "It exiles my whole library. Every single card. Now nothing can stop me.", t => t.step('some', 1)],
    ['me', "Cal has not said a word all game. He has one Island. One."],
    ['me', "He taps it. Stifle. Counter target activated or triggered ability.", t => { while (t.g.decision.player !== 2) t.pass(); t.cast('Stifle', 2); }],
    ['me', "I check my hand. It is empty. I check my library. That is empty too.", t => t.step('rest')],
    ['me', "I pass the turn. They both take their time. Nobody even attacks me.", t => { t.endTurn(); t.endTurn(); t.endTurn(); }],
    ['me', "And then it is my draw step, and there is nothing to draw.", t => t.draw?.()],
    ['me', "Thirty one life. Dead. To one blue mana."],
  ],
};
