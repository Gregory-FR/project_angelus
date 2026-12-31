# What to work on next

Written by `node tools/learn.mjs`. Look for the *reason* behind each group, fix that in `tools/why.mjs`, the engine or the finder, add a test, and write the lesson in `lessons.md`.

## Thought it works, and it doesn't (2)

The sum misses a restriction.

- Freed from the Real + Gwenna, Eyes of Gaea: use Gwenna, Eyes of Gaea: tap it; Gwenna, Eyes of Gaea: 2 mana; use Freed from the Real: pay {U}; Freed from the Real: untap Gwenna, Eyes of Gaea
- Evolution Witness + Glittering Stockpile: use Glittering Stockpile: tap it, sacrifice it; Glittering Stockpile: a lot of mana; use Evolution Witness: pay {1}{G}; Evolution Witness: a +1/+1 counter on Evolution Witness; Evolution Witness: Glittering Stockpile goes back to hand; cast Glittering Stockpile again for {2}{R}

## The engine says no, the answer key says yes (3)

The finder gave up, a condition is missing, or the engine is wrong.

- Niv-Mizzet, Parun + Ophidian Eye: Niv-Mizzet, Parun: 1 damage to them; Ophidian Eye: draw 1; Niv-Mizzet, Parun: 1 damage to them; Ophidian Eye: draw 1
- Niv-Mizzet, Parun + Niv-Mizzet, Visionary: Niv-Mizzet, Parun: 1 damage to them; Niv-Mizzet, Visionary: draw 1; Niv-Mizzet, Parun: 1 damage to them; Niv-Mizzet, Visionary: draw 1
- Aggravated Assault + Old Gnawbone: use Aggravated Assault: pay {3}{R}{R}; Aggravated Assault: another combat, everybody attacks; Old Gnawbone: 5 Treasure

## Known, and not thought of (85)

Most played first. A kind of reason that isn't understood yet.

- Demonic Consultation + Thassa's Oracle
- Tainted Pact + Thassa's Oracle
- Dramatic Reversal + Isochron Scepter
- Hullbreaker Horror + Mox Amber
- Bloodchief Ascension + Mindcrank
- The Gitrog Monster + Dakmor Salvage
- Rings of Brighthearth + Basalt Monolith
- The Reaver Cleaver + Aggravated Assault
- Sword of Feast and Famine + Aggravated Assault
- Snap + Dualcaster Mage
- Aurelia, the Warleader + Helm of the Host
- Ancient Copper Dragon + Aggravated Assault
- Dragon Tempest + Ancient Gold Dragon
- Basalt Monolith + Forensic Gadgeteer
- Mycosynth Lattice + Vandalblast
- Old Gnawbone + Hellkite Charger
- Cybermen Squadron + Blightsteel Colossus
- Narset's Reversal + Reverberate
- Aggravated Assault + Bear Umbra
- Glint-Horn Buccaneer + Curiosity
- Kiki-Jiki, Mirror Breaker + Helm of the Host
- Demonic Consultation + Laboratory Maniac
- Archangel of Thune + Walking Ballista
- Hullbreaker Horror + Intruder Alarm
- Brago, King Eternal + Strionic Resonator
- Walking Ballista + Mikaeus, the Unhallowed
- Mycosynth Lattice + Hellkite Tyrant
- Magda, Brazen Outlaw + Aggravated Assault
- Phyrexian Metamorph + Felidar Guardian
- The One Ring + Master Transmuter
- Cleric Class + Walking Ballista
- Tainted Pact + Laboratory Maniac
- Wound Reflection + Unstoppable Slasher
- Bootleggers' Stash + Revel in Riches
- Old Gnawbone + Revel in Riches
- Ad Nauseam + Teferi's Protection
- Basking Broodscale + Mazirek, Kraul Death Priest
- Kitsa, Otterball Elite + Dramatic Reversal
- Mikaeus, the Unhallowed + Devoted Druid
- Glint-Horn Buccaneer + Ophidian Eye

## Swapped a card for one with the same job

1840 swaps. Said yes and right: 33. Said yes, not in the key, and the engine agrees: 0. Said yes and wrong: 0. Said no and right: 1443. Said no, but it is a combo: 6. Couldn't be read: 357, of which 0 are combos.

### Said yes and wrong



### Said no, but it is a combo

- Walking Ballista + Cleric Class (Heliod, Sun-Crowned -> Cleric Class)
- Walking Ballista + Light of Promise (Heliod, Sun-Crowned -> Light of Promise)
- Intruder Alarm + Imperious Perfect (Krenko, Mob Boss -> Imperious Perfect)
- Intruder Alarm + Rhys the Redeemed (Krenko, Mob Boss -> Rhys the Redeemed)
- Walking Ballista + Archangel of Thune (Heliod, Sun-Crowned -> Archangel of Thune)
- Intruder Alarm + Shorikai, Genesis Engine (Krenko, Mob Boss -> Shorikai, Genesis Engine)

### Couldn't be read, but is a combo



### Own finds by swapping



## Works, and isn't in the answer key by itself (4)

Own finds, or an engine mistake: check each one by hand.

- Bloom Tender + Aggravated Assault: use Bloom Tender: tap it; Bloom Tender: a lot of mana; use Aggravated Assault: pay {3}{R}{R}; Aggravated Assault: untap Bloom Tender; Aggravated Assault: another combat, everybody attacks -> WIN   use Bloom Tender, attack, concede : You wins the game.
- Bloom Tender + Umbral Mantle: use Bloom Tender: tap it; Bloom Tender: a lot of mana; use Bloom Tender: pay {3}, untap it; Bloom Tender gets +2 -> LOOP  first use Umbral Mantle; then use Umbral Mantle (in response: use Bloom Tender) (in response: use Bloom Tender), over and over; each round: {of any kind} ×2
- Faeburrow Elder + Aggravated Assault: use Faeburrow Elder: tap it; Faeburrow Elder: a lot of mana; use Aggravated Assault: pay {3}{R}{R}; Aggravated Assault: untap Faeburrow Elder; Aggravated Assault: another combat, everybody attacks -> WIN   use Faeburrow Elder, attack, concede : You wins the game. (part of a known one with Kiki-Jiki, Mirror Breaker)
- Faeburrow Elder + Umbral Mantle: use Faeburrow Elder: tap it; Faeburrow Elder: a lot of mana; use Faeburrow Elder: pay {3}, untap it; Faeburrow Elder gets +2 -> LOOP  first use Umbral Mantle; then use Umbral Mantle (in response: use Faeburrow Elder) (in response: use Faeburrow Elder), over and over; each round: {of any kind} ×2
