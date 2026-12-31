// What a face-down card is, for everybody who looks at it.
/** What a face-down object is: a 2/2 creature and nothing else; disguise and cloak add ward {2} (708.2, 702.168a, 701.58a). */
export const DOWN = { name: '', cost: '', colors: [], supertypes: [], types: ['creature'], subtypes: [], text: '', power: 2, toughness: 2, abilities: [], down: true };
const DOWN_WARD = { ...DOWN, text: 'Ward {2}', abilities: [{ kind: 'keyword', k: 'ward {2}', text: 'Ward {2}' }] };
export const NOTHING = { ...DOWN, types: [], power: undefined, toughness: undefined };
export const downDef = how => how === 'disguise' || how === 'cloak' ? DOWN_WARD : DOWN;
