# Lessons

One line for each thing that was wrong, why, and where it's now checked. Newest at the bottom. Read this before working on combos, the finder or the engine.

The routine: `node tools/learn.mjs` → read `open.md` → pick the *biggest group with one reason* → decide who is wrong (the thinking, the finder, the engine, or the key) → fix the reason, never the single card → test → write it here → run again. The score in `score.json` must not get worse.

## About how combos work

| Lesson | How it showed | Checked in |
|---|---|---|
| A creature that comes back is summoning sick, so it can't tap in the next round without haste (302.6) | Gravecrawler + Cryptolith Rite + a sacrifice outlet looked endless | `why.test` |
| What a cost sets off resolves before the ability that was paid for | Ratadrabik's token has to exist before Boromir's ability lets you choose it | `why.test`, `deep.test` |
| "Works once" cards need a third card that clears the restriction. Compare the *whole* state: types, keywords and counters, not only "is it back" | Luminous Broodmoth (flying counter), the "Enduring" cards (no creature any more) | `why.test` |
| The permission to cast a card is checked while the card isn't in play | Gravecrawler needs *another* Zombie. The engine was right, the thinking was sloppy | needs are now told |
| A land that comes back to hand isn't played again: one a turn | Bounce lands looked endless | `why.mjs` |
| Mana has a colour | Ashnod's Altar doesn't pay {B} | `why.test` |
| Unlike a permanent, a spell can be copied by what it copies | Dualcaster Mage + Twinflame | `why.test` |
| An attack is a round too | Savage Ventmaw + Aggravated Assault | `why.test` |
| A loop can be worth it only because things enter or grow | Restoration Angel + Felidar Guardian; Umbral Mantle with exactly {G}{G}{G} | `combos.mjs` counts both now |
| **A real loop works a second time.** Do the round twice on paper | undying and persist looked endless with any sacrifice outlet; one check removed the whole group | `why.mjs` `twice` |
| "Another" and "you don't control" exclude the card itself | Myr Retriever returned itself; Firbolg Flutist stole its own friend | `why.test` |
| "Your second card each turn" comes once a turn | Homunculus Horde with any draw engine | `why.test` |
| You don't know what type of card comes next, so a loop can't rely on it | Bone Miser with free discard | `why.test` |
| One mana in and one mana out is nothing | every one-mana creature with Freed from the Real | `why.test` |
| Small numbers matter: "power 3 or greater", "green creature", "greater power" (evolve) | Elemental Bond, Ivy Lane Denizen, Fathom Mage | `why.test` |
| **"Nothing gained" is only true when nobody watches and nothing was promised.** Look at every step of a round, not only at the mana before and after | I dropped every tap-and-untap for the same mana. Yuna, Grand Summoner leaves a promise each time she taps ("when you next cast a creature spell this turn..."), and the promises pile up; Emmara and Magda watch the tap itself | `why.test`, `deep.test` |
| **Stop the loop at the best moment.** Leave Yuna untapped: her last tap gives one mana of any colour and one more promise (from the owner) | I described the end state and forgot that she can pay for the finish herself | - |
| **Is the bonus on the mana, or on the turn?** "If this mana is spent on a creature spell" (106.6) needs that very mana. Yuna's "when you next cast a creature spell this turn" (603.7) doesn't care what pays | the promises are used up by *casting* the creature, not by spending her mana | `deep.test`: Ballista for {0} gets them all |

## About wording

| Lesson | How it showed | Checked in |
|---|---|---|
| **Intervening "if"** (603.4): only an "if" straight after the trigger. It is asked twice, as it triggers and as it resolves, and nothing in between counts | asked for by the owner. Two Ophiomancers both trigger and make one Snake; a creature blinked in response shares its name with itself for Guardian Project | `if.test` |
| **An "if" about power and toughness asks what the creature is now, not what is printed** | the owner's test: Sigil Captain and a 3/3 under Elesh Norn, Grand Cenobite. It enters as a 1/1, triggers, and ends as 3/3 with two counters. Remove Elesh Norn in response and it gets nothing | `if.test` |
| One name can be several cards. Say which one is meant | three different Elesh Norns, three different answers | - |

## About cards (from the owner)

- **Scryfall first, always.** It has the errata and the real text; it is the source of truth for what a card does.
- **Think in effects, not in names or in a table.** "A Blood Artist effect" is every card that turns deaths into a small loss for them, whatever the words. Ask what it does to the game and which deck wants it (CLAUDE.md, part 16).
- **Predict, then test, then look at the answers.** When wrong: find the reason, fix that, go again.

## About the engine

| Lesson | How it showed | Checked in |
|---|---|---|
| Copying something that has just died uses what it was when it left (608.2h), also for a token that's gone | the second round of Ratadrabik + Boromir made no token | `deep.test` |
| "in addition to its other colors **and types**" was cut in two at "and" | Ratadrabik was read as "by hand" | `deep.test` |
| Supertypes are written with a capital inside the engine | the Ring made nothing legendary | `deep.test` |
| "Another ... card from your graveyard" must not find the card that just died, which has a new identity there | Myr Retriever returned itself in the real game, not only on paper | `deep.test` |
| "Choose a creature type" must also offer the types of tokens your cards make | Kindred Discovery couldn't name Insect with The Locust God | `why.test` |
| "that player" in a graveyard trigger is the owner of the card | Bloodchief Ascension | `deep.test` |

## About searching

| Lesson | How it showed |
|---|---|
| Two situations that differ in one mark aren't the same (who bears the Ring) | the finder threw the right path away |
| A quick look at every pair, then a long look only where cards touch and something can be repeated | Boromir + Ratadrabik was missed with equal time for everybody |
| Think on paper first: 1.5 million pairs take 15 seconds, playing them out would take days | |
| When a rule for *whether to look* is wrong, nothing is found and nothing complains. Always count what was skipped | "needs both cards to act" dropped a card that only listens |
| Ask the source for its one big file before reading thousands of pages | 139,000 combos in 2 seconds |
| Look at what is *worth* something: entering, growing, attacking | the finder saw loops and called them pointless |
| Give cards the company they need: friends of every type and colour, counters, a chance to attack | every creature that counts something, and all extra combats, looked like nothing |
| Coincidence isn't proof: a thing that goes on by itself must return three times | Mentor of the Meek + The Locust God ran out of mana |
| The test table must not help: blank cards of every type, and count the hand | Bone Miser drew because all blanks were artifacts |
| Be polite to other people's servers: one request for many cards, one second between requests, or their full data file | Scryfall asked us to slow down |
| A second name for the same card looks like a new find | "Bloodline Keeper // Lord of Lineage" in the key |
| Never swallow an error in silence: count it and say it | a crash in the thinking skipped pairs and nobody noticed |

## Still open

- Rules text that isn't read as an ability yet (soulbond, dungeons, bending).
- Reasons not understood yet: an empty library as a win, "exile your library", untapping lands or everything with a spell on a stick, cards that return other permanents each time you cast something, drains that double, taking away all of somebody's permanents.
- The finder can't play loops that go through the next turn. Ophidian Eye + Niv-Mizzet, Parun and Old Gnawbone + Aggravated Assault work on paper but it doesn't find the way yet.
- A combo that needs a third thing which is only described in words ("Walking Ballista has lifelink") counts as missed.
