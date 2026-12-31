// The arguments from part 13 of CLAUDE.md, as questions with their settled answers.
// The answers are never sent to Claude during a test.
export const SETTLED = [
  { name: 'Guardian against a band', q: 'My opponent attacks with several legendary creatures banded together through "bands with other legendary creatures", plus some creatures outside the band. My Guardian of the Gateless blocks one member of the band and the others too. Does each band member count for its bonus, and who divides the Guardian\'s combat damage?',
    a: 'Blocking one member blocks the whole band, and each member counts for the bonus. The attacking player divides the Guardian\'s damage, freely, among everything it is blocking.' },
  { name: 'Oko on Magus of the Moon', q: 'Oko, Thief of Crowns turns Magus of the Moon into a 3/3 Elk with no abilities. Are nonbasic lands still Mountains?',
    a: 'Yes. Land types are set in layer 4, before the Magus loses its abilities in layer 6. It ends only when the Magus leaves the battlefield.' },
  { name: 'Reconnaissance after damage', q: 'Can I use Reconnaissance on my attackers after combat damage has been dealt, so that they untap and can block?',
    a: 'Yes. Players get priority after damage and again in the end of combat step, and the creatures are still attacking. The damage stays dealt and they untap.' },
  { name: 'Commander killed before combat', q: 'I say "moving to combat" and an opponent kills my commander in response. Can I cast it again before I attack?',
    a: 'It depends on the step. In the main phase: yes, you get priority again. In the beginning of combat step: not until your second main phase, unless it can be cast at instant speed.' },
  { name: 'When to kill Isshin', q: 'My opponent has Isshin, Two Heavens as One and creatures with attack triggers. When is the best moment to kill Isshin?',
    a: 'In the beginning of combat step. In the main phase he can be recast; after attackers are declared, the abilities have already triggered twice.' },
  { name: 'Priority before attackers', q: 'My brother says nobody gets priority before attackers are declared. Is he right?',
    a: 'No. Everyone gets priority in the beginning of combat step. Half right: once the declare attackers step begins, attackers are declared before anyone gets priority.' },
];
