// Ready-made decks. Every line is "number name".
export const DECKS = {
  'Soul Sisters': { colors: 'W', note: 'Life gain sets off more life gain. Many triggers.', list: `4 Soul Warden
4 Soul's Attendant
4 Ajani's Pridemate
4 Archangel of Thune
4 Healer's Hawk
4 Serra Ascendant
2 Felidar Sovereign
3 Heliod's Pilgrim
4 Lunarch Veteran
3 Swords to Plowshares
2 Day of Judgment
22 Plains` },
  'Goblins': { colors: 'R', note: 'Tokens by the handful, and something happens for each one.', list: `4 Impact Tremors
4 Dragon Fodder
4 Krenko's Command
4 Hordeling Outburst
4 Goblin Bushwhacker
4 Siege-Gang Commander
2 Krenko, Mob Boss
4 Goblin Guide
4 Lightning Bolt
4 Shock
22 Mountain` },
  'Aristocrats': { colors: 'B', note: 'Creatures die, everyone else pays for it.', list: `4 Blood Artist
4 Zulaport Cutthroat
4 Viscera Seer
4 Doomed Traveler
4 Young Wolf
4 Bloodghast
3 Grave Pact
4 Village Rites
3 Bitterblossom
2 Damnation
1 Kitchen Finks
23 Swamp` },
  'Elves and Wurms': { colors: 'G', note: 'Mana elves, land searches and Panglacial Wurm.', list: `4 Llanowar Elves
4 Elvish Mystic
4 Elvish Visionary
4 Elvish Archdruid
4 Panglacial Wurm
4 Rampant Growth
4 Evolving Wilds
3 Craterhoof Behemoth
4 Giant Growth
3 Beast Within
22 Forest` },
  'Blue Tempo': { colors: 'U', note: 'Counterspells and flyers. Good for practising responses.', list: `4 Counterspell
4 Cancel
4 Unsummon
4 Opt
4 Divination
4 Cloudkin Seer
4 Mulldrifter
4 Air Elemental
4 Man-o'-War
2 Clone
22 Island` },
  'Giada Commander': { colors: 'W', note: 'Commander. 100 cards, Giada in the command zone.', commander: 'Giada, Font of Hope', list: `1 Serra Angel
1 Baneslayer Angel
1 Lyra Dawnbringer
1 Archangel of Thune
1 Angel of Vitality
1 Resplendent Angel
1 Angelic Page
1 Aven Mindcensor
1 Emancipation Angel
1 Restoration Angel
1 Angel of Finality
1 Angel of Sanctions
1 Exquisite Archangel
1 Sunblast Angel
1 Angel of Condemnation
1 Seraph of the Sword
1 Seraph of Dawn
1 Sublime Archangel
1 Angel of Jubilation
1 Linvala, Keeper of Silence
1 Avacyn, Angel of Hope
1 Angelic Curator
1 Battle Angels of Tyr
1 Inspiring Overseer
1 Youthful Valkyrie
1 Righteous Valkyrie
1 Bishop of Wings
1 Soul Warden
1 Soul's Attendant
1 Ajani's Pridemate
1 Herald of War
1 Cathars' Crusade
1 Glorious Anthem
1 Honor of the Pure
1 Swords to Plowshares
1 Path to Exile
1 Day of Judgment
1 Wrath of God
1 Sol Ring
1 Arcane Signet
1 Mind Stone
1 Marble Diamond
1 Swiftfoot Boots
1 Lightning Greaves
1 Command Tower
1 Evolving Wilds
1 Terramorphic Expanse
52 Plains` },
};
/** "4 Lightning Bolt", "4x Lightning Bolt (M11) 149", "Commander" headings -> {main:[names], commanders:[names], bad:[lines]} */
export function readDeck(text, has = () => true) {
  const out = { main: [], commanders: [], bad: [] }; let part = 'main';
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim().replace(/^\/\/\s*|^#\s*/, ''); if (!l) { if (part === 'commanders') part = 'main'; continue; }
    if (/^(?:commander|commanders|general)s?:?$/i.test(l)) { part = 'commanders'; continue; } if (/^(?:deck|main|mainboard|maindeck|creatures?|spells?|lands?)(?: \(\d+\))?:?$/i.test(l)) { part = 'main'; continue; } if (/^(?:sideboard|maybeboard|considering|tokens?)/i.test(l)) { part = null; continue; }
    if (!part) continue;
    const m = l.match(/^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+\([A-Z0-9]{2,6}\).*|\s+\[.*|\s+\*.*)?$/i), n = +(m[1] || 1), name = m[2].replace(/\s*\/\/?\s*/, ' // ');
    const real = has(name) || has(name.split(' // ')[0]); if (!real) { out.bad.push(l); continue; }
    for (let i = 0; i < Math.min(n, 250); i++) out[part].push(real === true ? name : real);
  }
  return out;
}
