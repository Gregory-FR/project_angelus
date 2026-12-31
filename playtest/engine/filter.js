// Reads phrases such as "another nontoken creature you control with flying" and tests cards against them.
// A phrase that isn't fully understood gives null, never a guess.

export const TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'instant', 'land', 'planeswalker', 'sorcery', 'kindred'];
const COLORS = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
export const COLOR_NAMES = COLORS;
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20 };
export const toNumber = s => { const t = String(s).toLowerCase(); return NUMBERS[t] ?? (/^\d+$/.test(t) ? +t : null); };
export const NUM = '(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|\\d+)';
const IRREGULAR = { elves: 'Elf', wolves: 'Wolf', werewolves: 'Werewolf', dwarves: 'Dwarf', thieves: 'Thief', mercenaries: 'Mercenary', allies: 'Ally', faeries: 'Faerie', harpies: 'Harpy', zombies: 'Zombie', pixies: 'Pixie', genies: 'Genie', fungi: 'Fungus', octopuses: 'Octopus', oxen: 'Ox', mice: 'Mouse', plains: 'Plains', foxes: 'Fox', sphinxes: 'Sphinx', cyclopes: 'Cyclops', locus: 'Locus', homunculi: 'Homunculus', pegasi: 'Pegasus', treasures: 'Treasure', servos: 'Servo', heroes: 'Hero', aurochs: 'Aurochs', phoenixes: 'Phoenix', vehicles: 'Vehicle', eldrazi: 'Eldrazi', merfolk: 'Merfolk', samurai: 'Samurai', kithkin: 'Kithkin', plants: 'Plant', curses: 'Curse', cephalids: 'Cephalid', leeches: 'Leech', walruses: 'Walrus', hippopotamuses: 'Hippopotamus', sagas: 'Saga', auras: 'Aura', urza: "Urza's", juggernauts: 'Juggernaut', plainses: 'Plains' };
export const singular = w => IRREGULAR[w.toLowerCase()] || (/ss$|us$|is$/.test(w) ? w : w.replace(/s$/, ''));

export const KEYWORDS = ['flying', 'reach', 'trample', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'vigilance', 'haste', 'menace', 'defender', 'hexproof', 'shroud', 'indestructible', 'flash', 'infect', 'wither', 'fear', 'intimidate', 'shadow', 'skulk', 'horsemanship', 'changeling', 'prowess', 'exalted', 'undying', 'persist', 'convoke', 'delve', 'storm', 'cascade', 'evolve', 'split second', 'partner', 'devoid', 'unblockable', 'phasing', 'banding', 'flanking', 'extort', 'myriad', 'melee', 'mentor', 'training', 'riot', 'decayed', 'improvise', 'affinity', 'sunburst', 'provoke', 'dethrone', 'ingest', 'exploit', 'living weapon', 'battle cry', 'soulbond', 'ascend', 'daybound', 'nightbound', 'enlist', 'read ahead', 'ravenous', 'islandwalk', 'swampwalk', 'forestwalk', 'mountainwalk', 'plainswalk', 'landwalk'];
const KW = KEYWORDS.slice().sort((a, b) => b.length - a.length).join('|');
export const KW_LIST = `(?:${KW}|protection from [a-z]+(?: and from [a-z]+)*|ward \\{\\d+\\}|toxic \\d+|bands with other [A-Za-z ]+|hexproof from [a-z]+)`;

/** Every subtype there is, so that an ordinary word with a capital is never taken for one. */
const SUBTYPES = new Set(`Adventure Advisor Aenar Aetherborn Alien Ally Andorian Android Angel Antelope Ape Arcane Archer Archon Armadillo Army Artificer Assassin Assembly-Worker
Astartes Atog Attraction Aura Aurochs Avatar Azra Background Badger Bajoran Balloon Barbarian Bard Basilisk Bat Bear Beast Beaver Beeble Beholder Berserker
Betazoid Bird Bison Blood Boar Bobblehead Bolian Book Borg Brikar Bringer Brushwagg C'tan Caitian Camarid Camel Capybara Cardassian Caribou Carrier Cartouche
Case Cat Cave Centaur Child Chimera Citizen Class Cleric Clown Clue Cockatrice Communicator Construct Coward Coyote Crab Crocodile Curse Custodes Cyberman
Cyclops Dalek Dauthi Demigod Demon Denobulan Desert Deserter Detective Devil Dinosaur Djinn Doctor Dog Dragon Drake Dreadnought Drix Drone Druid Dryad
Dwarf Echidna Edosian Efreet Egg El-Aurian Elder Eldrazi Elemental Elephant Elf Elk Employee Equipment Eternal Excalbian Eye Faerie Ferengi Ferret Fish
Flagbearer Food Forest Fortification Fox Fractal Frog Fungus Gamer Gamma Gargoyle Gate Germ Giant Giraffe Gith Glimmer Gnoll Gnome Goat Goblin God Gold
Golem Gorgon Gorn Graveborn Gremlin Griffin Guest Hag Halfling Hamster Harpy Hedgehog Hellion Hero Hippo Hippogriff Hirogen Homarid Homunculus Horror Horse
Human Hydra Hyena Illusion Illyrian Imp Incarnation Incubator Infinity Inhuman Inkling Inquisitor Insect Island Jackal Jellyfish Jem'Hadar Juggernaut Junk
Kangaroo Kavu Kelpien Kirin Kithkin Klingon Knight Kobold Kor Kraken Kree Kwejian Lair Lamia Lammasu Lander Lanthanite Leech Lemur Lesson Leviathan Lhurgoyf
Licid Lizard Lobster Locus Manticore Map Masticore Medusan Melkotian Mercenary Merfolk Metathran Mine Minion Minotaur Mite Mole Monger Mongoose Monk Monkey
Moogle Moonfolk Mount Mountain Mouse Mutagen Mutant Myr Mystic Na'kuhl Nautilus Necron Nephilim Nightmare Nightstalker Ninja Noble Noggle Nomad Nymph Ocampa
Octopus Officer Ogre Omen Ooze Orb Orc Orgg Orion Otter Ouphe Ox Oyster Pangolin Peasant Pegasus Pentavite Performer Pest Phelddagrif Phoenix Phyrexian
Pilot Pincher Pirate Plains Plan Planet Plant Platypus Porcupine Possum Power-Plant Powerstone Praetor Primarch Prism Processor Qu Rabbit Raccoon Ranger
Rat Rebel Reflection Rhino Rigger Robot Rogue Role Romulan Room Rune Sable Saga Salamander Samurai Sand Saproling Satyr Scarecrow Scientist Scion Scorpion
Scout Sculpture Seal Serpent Servo Shade Shaman Shapeshifter Shark Sheep Shi'ar Shrine Siege Siren Skeleton Skrull Skunk Slith Sliver Sloth Slug Snail
Snake Soldier Soltari Sorcerer Spacecraft Spawn Specter Spellshaper Sphere Sphinx Spider Spike Spirit Splinter Sponge Spy Squid Squirrel Starfish Stone
Surrakar Survivor Swamp Symbiote Synth Talaxian Talosian Tamarian Tellarite Tentacle Tetravite Thalakos Tholian Thopter Thrull Tiefling Time-Lord Token
Tosk Tower Town Toy Trap Treasure Treefolk Tribble Trill Trilobite Triskelavite Troll Turtle Tyranid Unicorn Urza's Utrom Vampire Varmint Vau-N'Akat Vedalken
Vehicle Villain Volver Vorta Vulcan Wall Walrus Warlock Warrior Weasel Weird Werewolf Whale Wizard Wolf Wolverine Wombat Worm Wraith Wurm Xindi Yeti Zombie
Zubera
Ajani Aminatou Angrath Arlinn Arzakon Ashiok Bahamut Basri Blinkmoth Bolas Calix Chandra Comet Dack Dakkon Daretti Davriel Dellian Dihada Domri Dovin Dyfed
Ellywick Elminster Elspeth Equipment Estrid Feroz Freyalise Garruk Gideon Greensleeves Grist Guff Huatli Jace Jared Jaya Jeska Kaito Karn Kasmina Kaya
Kiora Koth Liliana Lolth Lukka Minsc Mordenkainen Nahiri Narset Niko Nissa Nixilis Oko Quintorius Ral Rowan Saheeli Samut Sarkhan Serra Sifa Sivitri Sorin
Szat Tamiyo Tasha Teferi Teyo Tezzeret Thomil Tibalt Tyvar Ugin Urza Venser Vivien Vraska Vronos Windgrace Worzel Wrenn Xenagos Yanggu Yanling Zariel`.split(/\s+/));

const cmp = s => /greater|more/.test(s) ? '>=' : /less|fewer/.test(s) ? '<=' : '=';

/** Phrase -> filter, or null. A filter: {alts:[{types,subs}], ...conditions that all must hold} */
export function parseFilter(phrase) {
  let s = phrase.trim().replace(/^(?:the|all|each|every|any) /i, '').replace(/^(?:a|an) /i, '');
  const f = { alts: [] };
  let m;
  const take = (re, fn) => { if ((m = s.match(re))) { s = (s.slice(0, m.index) + s.slice(m.index + m[0].length)).trim(); fn(m); return true; } return false; };
  for (let changed = true; changed;) {
    changed = [
      take(/ (?:that )?you don't control$/i, () => { f.ctrl = 'notyou'; }),
      take(/ (?:that )?you (?:already )?control$/i, () => { f.ctrl = 'you'; }),
      take(/ under your control$/i, () => { f.ctrl = 'you'; }),
      take(/ (?:that )?(?:an opponent|your opponents|opponents) controls?$/i, () => { f.ctrl = 'opp'; }),
      take(/ under an opponent's control$/i, () => { f.ctrl = 'opp'; }),
      take(/ (?:that|defending) player controls$/i, m0 => { f.ctrl = /defending/i.test(m0[0]) ? 'defending' : 'that'; }),
      take(/ you own$/i, () => { f.owner = 'you'; }),
      take(/ on the battlefield$/i, () => {}),
      take(new RegExp(` with (${KW})(?: (?:or|and|and/or) (${KW}))?$`, 'i'), x => { (f.kw ||= []).push([x[1], x[2]].filter(Boolean).map(k => k.toLowerCase())); }),
      take(new RegExp(` without (${KW})$`, 'i'), x => { f.nokw = x[1].toLowerCase(); }),
      take(/ with (?:base )?(power|toughness|mana value) (\d+)(?: or (greater|less|more))?$/i, x => { f[{ power: 'pow', toughness: 'tou', 'mana value': 'mv' }[x[1].toLowerCase()]] = [x[3] ? cmp(x[3]) : '=', +x[2]]; }),
      take(/ with power (?:less than|greater than) (?:this creature|~)'s power$/i, x => { f.powVsSelf = /less/i.test(x[0]) ? '<' : '>'; }),
      take(/ with (?:a|one or more) (\+1\/\+1|-1\/-1|[a-z]+) counters? on (?:it|them)$/i, x => { f.counter = x[1].toLowerCase(); }),
      take(/ with (?:a counter|one or more counters|counters) on (?:it|them)$/i, () => { f.counter = '*'; }),
      take(/ that(?:'s| is| are)? (tapped|untapped|attacking|blocking|enchanted|equipped)$/i, x => { f[x[1].toLowerCase()] = true; }),
      take(/ named ([A-Z][^,]*)$/, x => { f.name = x[1]; }),
      take(/ with (?!no |a counter)(?:a )?(\+1\/\+1|-1\/-1|[a-z]+) counters? on (?:it|them)$/i, x => { f.counter = x[1].toLowerCase(); }),
      take(/ with counters on them$/i, () => { f.counter = '*'; }),
      take(/ with no counters on (?:it|them)$/i, () => { f.noCounters = true; }),
      take(/ without a (\+1\/\+1|-1\/-1|[a-z]+) counter on (?:it|them)$/i, x => { f.lacksCounter = x[1].toLowerCase(); }),
      take(/ with (power|toughness|mana value) (?:less than or equal to|equal to or less than) (?:~|this creature)'s (power|toughness)$/i, x => { f.vsSelf = [{ power: 'power', toughness: 'toughness', 'mana value': 'mv' }[x[1].toLowerCase()], '<=', x[2].toLowerCase()]; }),
      take(/ with (power|toughness|mana value) X or less$/i, x => { f.xStat = [{ power: 'power', toughness: 'toughness', 'mana value': 'mv' }[x[1].toLowerCase()], '<=']; }),
      take(/ with (power|toughness|mana value) X$/i, x => { f.xStat = [{ power: 'power', toughness: 'toughness', 'mana value': 'mv' }[x[1].toLowerCase()], '=']; }),
      take(/ with power or toughness (\d+) or less$/i, x => { f.powOrTou = +x[1]; }),
      take(/ that (?:is|are|'s)n't (enchanted|equipped|tapped|attacking|blocking|legendary)$|(?<= permanents?| creatures?) that aren't (legendary)$/i, x => { const w = (x[1] || x[2]).toLowerCase(); if (w === 'legendary') (f.notSupers ||= []).push('Legendary'); else (f.isnt ||= []).push(w); }),
      take(/ of the chosen type$/i, () => { f.chosenType = true; }),
      take(/ of the chosen color$/i, () => { f.chosenColor = true; }),
      take(/ that shares? a (?:creature type) with (?:it|~)$/i, () => { f.shares = true; }),
    ].some(Boolean);
  }
  for (let changed = true; changed;) {
    changed = [
      take(/^(?:another|other) /i, () => { f.other = true; }),
      take(/^(tapped|untapped|attacking|blocking|enchanted|equipped|modified) (?!or )/i, x => { f[x[1].toLowerCase()] = true; }),
      take(/^attacking or blocking /i, () => { f.inCombat = true; }),
      take(/^face-down /i, () => { f.facedown = true; }),
      take(/^nontoken /i, () => { f.token = false; }),
      take(/^(?:creature )?token(?= )/i, x => { f.token = true; if (/creature/i.test(x[0])) f.needType = ['creature']; }),
      take(/^(legendary|basic|snow) /i, x => { (f.supers ||= []).push(x[1][0].toUpperCase() + x[1].slice(1).toLowerCase()); }),
      take(/^non(legendary|basic|snow) /i, x => { (f.notSupers ||= []).push(x[1][0].toUpperCase() + x[1].slice(1).toLowerCase()); }),
      take(/^(white|blue|black|red|green)(?: (?:or|and\/or) (white|blue|black|red|green))? /i, x => { f.colors = [x[1], x[2]].filter(Boolean).map(c => COLORS[c.toLowerCase()]); }),
      take(/^non(white|blue|black|red|green),? /i, x => { (f.notColors ||= []).push(COLORS[x[1].toLowerCase()]); }),
      take(/^(colorless|multicolored|monocolored|historic|modified) /i, x => { f[x[1].toLowerCase()] = true; }),
      take(/^non-?(artifact|battle|creature|enchantment|instant|land|planeswalker|sorcery),? /i, x => { (f.notTypes ||= []).push(x[1].toLowerCase()); }),
      take(/^non-([A-Z][a-z']+),? /, x => { (f.notSubs ||= []).push(x[1]); }),
      take(/^commander(?= )/i, () => { f.commander = true; }),
      take(/^outlaw(?= )/i, () => { f.anySub = ['Assassin', 'Mercenary', 'Pirate', 'Rogue', 'Warlock']; }),
    ].some(Boolean);
  }
  if (/^commanders?$/i.test(s)) { f.commander = true; s = 'permanent'; }
  if (/^tokens?$/i.test(s)) { f.token = true; s = 'permanent'; }
  if (/ tokens?$/i.test(s)) { f.token = true; s = s.replace(/ tokens?$/i, ''); }
  if (/ spells?$/i.test(s) || /^spells?$/i.test(s)) { f.spell = true; s = s.replace(/ ?spells?$/i, ''); if (!s) return done(f, [{ types: [], subs: [] }]); }
  if (/ cards?$/i.test(s) || /^cards?$/i.test(s)) { f.card = true; s = s.replace(/ ?cards?$/i, ''); if (!s) return done(f, [{ types: [], subs: [] }]); }
  if (/ permanents?$/i.test(s)) s = s.replace(/ permanents?$/i, '');
  const alts = [];
  for (const part of s.split(/\s*,\s*(?:and\/or|or|and)?\s*|\s+(?:or|and\/or|and)\s+/i)) {
    if (!part) continue;
    const alt = { types: [], subs: [] };
    let word = part.trim().replace(/^(?:a|an|another|other) /i, '');
    let mm;
    if ((mm = word.match(/^non(artifact|creature|land|enchantment|planeswalker) /i))) { alt.notTypes = [mm[1].toLowerCase()]; word = word.slice(mm[0].length); }
    if ((mm = word.match(/^(legendary|basic|snow) /i))) { alt.supers = [mm[1][0].toUpperCase() + mm[1].slice(1).toLowerCase()]; word = word.slice(mm[0].length); }
    if (/^permanents?$/i.test(word)) { alts.push(alt); continue; }
    if (/^historic$/i.test(word)) { f.historic = true; alts.push(alt); continue; }
    let ok = true;
    for (const w of word.split(' ')) {
      const l = singular(w).toLowerCase();
      if (TYPES.includes(l)) alt.types.push(l);
      else if (l === 'permanent') continue;
      else if (/^[A-Z][A-Za-z'’-]+$/.test(w) && SUBTYPES.has(singular(w))) alt.subs.push(singular(w));
      else { ok = false; break; }
    }
    if (!ok || !(alt.types.length || alt.subs.length)) return null;
    alts.push(alt);
  }
  return alts.length ? done(f, alts) : null;
}
function done(f, alts) { f.alts = alts; return f; }

const compare = (a, [op, n]) => op === '>=' ? a >= n : op === '<=' ? a <= n : op === '<' ? a < n : op === '>' ? a > n : a === n;
export const hasSub = (ch, sub) => ch.subtypes.includes(sub) || (ch.types.includes('creature') || ch.types.includes('kindred')) && ch.allTypes && !NOT_CREATURE_SUBS.has(sub);
const NOT_CREATURE_SUBS = new Set(['Aura', 'Equipment', 'Vehicle', 'Saga', 'Food', 'Treasure', 'Clue', 'Blood', 'Gold', 'Map', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Gate', 'Desert', 'Cave', 'Curse', 'Shrine', 'Arcane', 'Trap', 'Adventure', 'Lesson', 'Class', 'Room', 'Case', 'Role', 'Rune', 'Cartouche', 'Fortification', 'Locus', 'Lair', 'Sphere', 'Powerstone', 'Junk', 'Incubator', 'Contraption', 'Attraction']);

/** ch: computed characteristics (or a last known snapshot). ctx: {you, self, that, defending, isOpp, chosenType, selfPower} */
export function matches(f, ch, ctx = {}) {
  if (!f) return false;
  if (!f.alts.some(a => a.types.every(t => ch.types.includes(t)) && a.subs.every(s => hasSub(ch, s))
    && !(a.notTypes || []).some(t => ch.types.includes(t)) && (a.supers || []).every(t => ch.supertypes.includes(t)))) return false;
  if (f.other && ch.id === ctx.self) return false;
  if (f.ctrl === 'you' && ch.controller !== ctx.you) return false;
  if (f.ctrl === 'notyou' && ch.controller === ctx.you) return false;
  if (f.ctrl === 'opp' && ch.controller === ctx.you) return false;
  if (f.ctrl === 'that' && ch.controller !== ctx.that) return false;
  if (f.ctrl === 'defending' && ch.controller !== ctx.defending) return false;
  if (f.owner === 'you' && ch.owner !== ctx.you) return false;
  if (f.kw && !f.kw.every(any => any.some(k => ch.keywords.has(k)))) return false;
  if (f.nokw && ch.keywords.has(f.nokw)) return false;
  if (f.pow && !compare(ch.power ?? 0, f.pow)) return false;
  if (f.tou && !compare(ch.toughness ?? 0, f.tou)) return false;
  if (f.mv && !compare(ch.mv ?? 0, f.mv)) return false;
  if (f.powVsSelf && !compare(ch.power ?? 0, [f.powVsSelf, ctx.selfPower ?? 0])) return false;
  if (f.commander && !ch.commander) return false;
  if (f.ringBearer && ch.ringBearer !== ch.controller) return false;
  if (f.noCounters && Object.values(ch.counters || {}).some(n => n > 0) || f.lacksCounter && ch.counters?.[f.lacksCounter] > 0) return false;
  if (f.isnt && f.isnt.some(k => ch[k])) return false;
  if (f.powOrTou !== undefined && !(ch.power <= f.powOrTou || ch.toughness <= f.powOrTou)) return false;
  if (f.xStat && !compare(ch[f.xStat[0]] ?? 0, [f.xStat[1], ctx.x ?? 0])) return false;
  if (f.vsSelf && !compare(ch[f.vsSelf[0]] ?? 0, [f.vsSelf[1], (f.vsSelf[2] === 'power' ? ctx.selfPower : ctx.selfToughness) ?? 0])) return false;
  if (f.counter && !(f.counter === '*' ? Object.values(ch.counters || {}).some(n => n > 0) : ch.counters?.[f.counter] > 0)) return false;
  if (f.tapped && !ch.tapped || f.untapped && ch.tapped) return false;
  if (f.attacking && !ch.attacking || f.blocking && !ch.blocking) return false;
  if (f.inCombat && !ch.attacking && !ch.blocking) return false;
  if (f.enchanted && !ch.enchanted || f.equipped && !ch.equipped) return false;
  if (f.modified && !(ch.enchanted || ch.equipped || Object.values(ch.counters || {}).some(n => n > 0))) return false;
  if (f.token !== undefined && !!ch.token !== f.token) return false;
  if (f.facedown && !ch.faceDown) return false;
  if (f.costs && !f.costs.includes(ch.cost)) return false;
  if (f.needType && !f.needType.every(t => ch.types.includes(t))) return false;
  if (f.supers && !f.supers.every(t => ch.supertypes.includes(t))) return false;
  if (f.notSupers && f.notSupers.some(t => ch.supertypes.includes(t))) return false;
  if (f.colors && !f.colors.some(c => ch.colors.includes(c))) return false;
  if (f.notColors && f.notColors.some(c => ch.colors.includes(c))) return false;
  if (f.colorless && ch.colors.length || f.multicolored && ch.colors.length < 2 || f.monocolored && ch.colors.length !== 1) return false;
  if (f.notTypes && f.notTypes.some(t => ch.types.includes(t))) return false;
  if (f.notSubs && f.notSubs.some(t => hasSub(ch, t))) return false;
  if (f.anySub && !f.anySub.some(t => hasSub(ch, t))) return false;
  if (f.name && ch.name !== f.name && !ch.names?.includes(f.name)) return false;
  if (f.historic && !(ch.types.includes('artifact') || ch.supertypes.includes('Legendary') || ch.subtypes.includes('Saga'))) return false;
  if (f.chosenType && !(ctx.chosenType && hasSub(ch, ctx.chosenType))) return false;
  if (f.chosenColor && !ch.colors.includes(ctx.chosenColor)) return false;
  if (f.shares && !ch.subtypes.some(s => ctx.itSubtypes?.includes(s))) return false;
  if (f.card && ch.token) return false;
  return true;
}
