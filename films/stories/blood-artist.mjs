export default {
  title: 'My own board wipe', file: 'blood-artist',
  players: [
    { name: 'Ana', life: 7, field: ['Solemn Simulacrum', 'Plains', 'Plains', 'Plains', 'Plains'], hand: ['Wrath of God', 'Elspeth, Sun\'s Champion'] },
    { name: 'Ben', life: 9, field: ['Blood Artist', 'Zulaport Cutthroat', 'Bloodghast', 'Reassembling Skeleton', 'Gravecrawler', 'Swamp', 'Swamp'] },
    { name: 'Cal', life: 4, field: ['Mountain', 'Mountain'] },
  ],
  lines: [
    ['me', "Have you ever killed yourself with your own board wipe? I have."],
    ['me', "Ben has five creatures. I am on seven life, and next turn he kills me."],
    ['me', "But I have the answer in my hand. Wrath of God. Destroy all creatures. I tap four lands, and I slam it on the table.", t => t.cast('Wrath of God')],
    ['me', "Nobody responds. Everything dies. I actually say the words, good game.", t => t.step('wipe')],
    ['me', "Then Ben says, hold on. Blood Artist sees them all die together. Even itself."],
    ['me', "Six creatures died. That is six triggers, and all six point at me.", t => t.step('some', 7)],
    ['me', "And Zulaport Cutthroat was there too. Five of those creatures were his. That is five more, for everybody."],
    ['me', "I had seven life. The trigger count was eleven.", t => t.step('all')],
    ['me', "Cal was on four, by the way. Cal is still not talking to me."],
  ],
  target: 'p0',
};
