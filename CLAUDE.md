# Magic: The Gathering, learned properly

This file teaches the game. Read it top to bottom to learn to play, or jump to a part to settle a question.
It is written for two readers: a person who has never played, and a Claude session that is about to build or
check something that must follow the rules.

This is Project Angelus. What it will be is still being decided with its owner; a playtest simulator that enforces the rules is the
starting idea. Built so far:

- `playtest/`, a table that enforces the rules, for people in a browser and for Claude on the command line (see `playtest/README.md`).
- `rulebook/`, a chat page that answers rules questions (see `rulebook/README.md`). It reads parts 1 to 11 and 13 of this
  guide, so rebuild and republish it after changing them, and keep the `## number.` headings.

**Claude also acts as the owner's rulebook on hand.** For a rules question: give the answer first, then the reason step by step, then the rule numbers.
Quote the exact rule when there's an argument to settle. Say where the other player is half right. Finish with one sentence they can say at the table.

- **Parts 1 to 3** are enough to play a real game.
- **Parts 4 to 10** are how the rules work underneath.
- **Part 11** is a list of traps, most of them mistakes that are easy to make even when you know the rules.
- **Part 12** is what a program that enforces the rules has to do.
- **Part 13** is real table arguments, settled. They are good first tests.
- **Part 14** is where to look things up.
- **Part 15** is why cards are a combo, and how to find one yourself.
- **Part 16** is thinking in effects: hear one card and think of its whole family.

Numbers in brackets, like (601.2), point to the official Comprehensive Rules. This guide follows the edition
effective **6 November 2026**. Rule numbers move between editions, so check the edition before trusting a number.

**How to use this when answering a rules question (Claude, this is for you):**

1. **Scryfall first, always**, before any reasoning about a card. It has the current Oracle text (with errata) and the rulings, and it is the source of truth for what a card
   does. Never answer from memory or from the printed picture. `node playtest/tools/look.mjs "Card|Card"` does it, politely: all cards in one request, no more than one a second.
2. Find the rule and read it. This guide is a map; the Comprehensive Rules are the authority.
3. If a card contradicts a rule, the card wins (101.1). If one effect says "can" and another says "can't",
   "can't" wins (101.2).
4. Say when you are unsure. A confident wrong ruling is worse than "let me check".

---

## 1. The game in five minutes

Each player is a wizard with a **library** (their deck), a **hand** of cards and **20 life** (40 in Commander).
You play **lands**, tap them for **mana**, and spend mana to cast **spells**. Creatures stay on the table and attack.

**You lose when** (104.3):

- your life is 0 or less;
- you had to draw from an empty library;
- you have 10 or more poison counters;
- a card says so, or you concede;
- in Commander, one single commander has dealt you 21 or more combat damage over the game.

The last player left wins. If you would win and lose at the same moment, you lose (104.3f).

### Colours and mana

| Symbol | Colour | Basic land | Usually about |
|---|---|---|---|
| {W} | White | Plains | Small armies, life, order, removal with conditions |
| {U} | Blue | Island | Drawing cards, countering spells, flying |
| {B} | Black | Swamp | Killing creatures, discard, power at a price |
| {R} | Red | Mountain | Direct damage, speed, chaos |
| {G} | Green | Forest | Big creatures, extra mana |

- A cost like **{2}{G}** means one green mana plus two mana of any type. The number is *generic* mana.
- **{C}** in a cost needs *colourless* mana specifically. That is different from generic (107.4).
- **{X}** is a number you choose as you cast. **{W/U}** can be paid either way. **{W/P}** is one white mana or 2 life.
- **{T}** means "tap this". A card turned sideways is tapped and can't be tapped again until it untaps.
- **Mana value** is the total of the mana cost: {2}{G} is 3. X counts as 0 everywhere except on the stack.
- Unspent mana disappears at the end of every step and phase (500.5).

### Setting up

1. Decide who goes first. Shuffle. Draw seven cards.
2. **Mulligan:** if you dislike your hand, shuffle it back, draw seven again, then put one card on the bottom for
   each mulligan you have taken (103.5). In multiplayer games the first one is free (103.5c). Players announce in turn
   order, then all mulligans happen together.
3. In a two-player game, whoever goes first **skips their first draw** (103.8a). In multiplayer nobody does.

### Deck rules

| | Constructed | Limited (draft, sealed) | Commander |
|---|---|---|---|
| Deck size | 60 or more | 40 or more | exactly 100, commander included |
| Copies of a card | up to 4 | as many as you opened | 1 |
| Basic lands | any number | any number | any number |
| Starting life | 20 | 20 | 40 |

A rough start: 17 lands in 40 cards, 24 in 60, 36 to 38 in a 100-card Commander deck. That is advice, not a rule.

---

## 2. The cards

**Permanents** stay on the battlefield. Instants and sorceries do their thing and go to the graveyard.

| Type | When you may play it | What it does |
|---|---|---|
| **Land** | Your main phase, stack empty, one a turn | Makes mana. It is *played*, not cast; nobody can respond to it (305) |
| **Creature** | Your main phase, stack empty | Attacks and blocks. Has power/toughness, such as 4/3 (302) |
| **Artifact** | Same | An object. *Equipment* attaches to creatures; *Vehicles* become creatures when crewed (301) |
| **Enchantment** | Same | A lasting effect. An *Aura* is attached to something; a *Saga* tells a story in chapters (303) |
| **Planeswalker** | Same | Has loyalty and loyalty abilities: one a turn, on your turn, at sorcery speed (306, 606) |
| **Battle** | Same | Has defense counters. A *Siege* is protected by an opponent, and you attack it (310) |
| **Sorcery** | Same | One effect (307) |
| **Instant** | Any time you have priority | One effect, at any time (304) |
| **Kindred** | With its other type | Lets a noncreature card have creature types (308) |

**Flash** lets a card be played whenever you could cast an instant. "At **sorcery speed**" means: your main phase, the stack is
empty, you have priority (307.5).

**Supertypes.** *Legendary*: if you control two with the same name, you keep one and the other goes to the graveyard
(704.5j). *Basic*: a basic land. A land can have the type Forest without being basic.

**Reading a card's text.** Four kinds of ability, and the punctuation tells you which:

- **Spell ability**: the instructions on an instant or sorcery.
- **Activated**: has a colon. `cost: effect`. You choose to use it, whenever you have priority unless it says otherwise.
- **Triggered**: starts with *when*, *whenever* or *at*. It happens by itself.
- **Static**: a plain statement, always true while it applies. "Other Elves you control get +1/+1."

**Summoning sickness** (302.6). A creature can't attack, or use abilities with {T} or {Q} in the cost, unless you have controlled
it without a break since your most recent turn *began*. Haste ignores this. It only affects creatures, and it can block right away.
Abilities without a tap symbol work immediately.

**The zones** (400): library, hand, battlefield, graveyard, stack, exile, command. A card that changes zones becomes a **new
object** with no memory of what it was (400.7). Counters, damage, Auras and "until end of turn" effects are all gone.
Cards always go to their **owner's** hand, library or graveyard, whoever controlled them (400.3).

---

## 3. A turn

| Phase | Step | What happens |
|---|---|---|
| **Beginning** | Untap (502) | Phasing, day/night, then untap everything. **Nobody gets priority** |
| | Upkeep (503) | "At the beginning of your upkeep" abilities |
| | Draw (504) | Draw a card, then priority |
| **First main** | (505) | Lands, creatures, sorceries and so on. Sagas get their lore counter first |
| **Combat** | Beginning (507) | Last chance to tap attackers down before they attack |
| | Declare attackers (508) | Attackers chosen and tapped |
| | Declare blockers (509) | Blocks chosen |
| | Combat damage (510) | Damage dealt all at once. There are two of these steps if first or double strike is involved |
| | End of combat (511) | "At end of combat" abilities |
| **Second main** | (505) | Same as the first |
| **Ending** | End step (513) | "At the beginning of the end step" abilities |
| | Cleanup (514) | Discard down to seven, then damage wears off and "until end of turn" ends together. Normally no priority |

A step ends only when everybody passes in a row **with the stack empty** (500.2).

### Combat, step by step

1. **Attack.** Choose untapped creatures that aren't summoning sick. Each one attacks a player, a planeswalker or a battle.
   They tap, unless they have vigilance. Tapping isn't a cost.
2. **Block.** The defending player assigns untapped creatures. One creature blocks one attacker. Several may gang up on
   the same attacker.
3. **Damage.** An unblocked attacker hits what it attacked. A blocked one and its blockers hit each other. All at once.
4. A creature with damage equal to or above its toughness is destroyed.

Things people get wrong:

- **Once blocked, always blocked.** If the blocker disappears, the attacker still deals no damage to the player, unless it has
  trample (510.1c, 702.19d).
- **There is no damage order any more.** With several blockers, the attacker's controller splits the damage as they
  like (510.1c). Older guides say you must line the blockers up. That rule is gone.
- Tapping or killing the *source* after blocks doesn't undo the block. A tapped blocker still deals damage (506.4b).
- A creature forced to attack "if able" doesn't have to attack if attacking has a cost, even a cost of {0} (508.1d).
- Something put onto the battlefield *attacking* was never *declared* as an attacker, so "whenever this attacks" doesn't
  trigger (508.3a).

### The words you'll see all the time

| Keyword | Meaning |
|---|---|
| **Flying** / **Reach** | Only flying or reach can block flying. Flyers can block anything (702.9, 702.17) |
| **Trample** | Assign lethal damage to the blockers, the rest may go through (702.19) |
| **First strike** / **Double strike** | Hits in an earlier damage step / hits in both (702.7, 702.4) |
| **Deathtouch** | Any damage to a creature destroys it. 1 damage counts as lethal, so it's superb with trample (702.2) |
| **Lifelink** | Damage it deals also gains you that much life. It isn't a trigger (702.15) |
| **Vigilance** | Attacking doesn't tap it (702.20) |
| **Haste** | No summoning sickness (702.10) |
| **Menace** | Needs two or more blockers (702.111) |
| **Defender** | Can't attack (702.3) |
| **Hexproof** | Opponents can't target it. You still can (702.11) |
| **Shroud** | Nobody can target it (702.18) |
| **Ward** | When an opponent targets it, their spell is countered unless they pay (702.21) |
| **Indestructible** | "Destroy" and lethal damage do nothing. Sacrifice, exile and toughness 0 still work (702.12) |
| **Protection from X** | **DEBT**: X can't **D**amage, **E**nchant or **E**quip, **B**lock or **T**arget it (702.16) |
| **Prowess** | +1/+1 until end of turn whenever you cast a noncreature spell (702.108) |
| **Infect** / **Toxic** | Infect: damage gives players poison counters and creatures -1/-1 counters. Toxic N: combat damage to a player also gives N poison counters (702.90, 702.164) |
| **Wither** | Damages creatures with -1/-1 counters (702.80) |

And the verbs (701):

| Verb | Meaning |
|---|---|
| **Destroy** | To the graveyard. Indestructible and regeneration stop it |
| **Sacrifice** | You put your own permanent in the graveyard. It isn't destroying, so nothing saves it |
| **Exile** | To the exile zone |
| **Counter** | A spell or ability on the stack is stopped; no effect |
| **Mill** | Top cards of a library go to the graveyard. It isn't drawing |
| **Scry N** | Look at the top N; any to the bottom, the rest back on top |
| **Surveil N** | Look at the top N; any to the graveyard, the rest back on top |
| **Fight** | Two creatures deal damage equal to their power to each other. It isn't combat damage |
| **Discard** | From hand to graveyard |
| **Proliferate** | Choose any players and permanents with counters; add one more of each kind they have |

---

## 4. Priority and the stack: the heart of the game

**The stack** is a pile. Spells and abilities go on top. The top one resolves first: last in, first out (405).

**Priority** is permission to act (117). The player whose turn it is gets it first. With priority you either do something or pass.
When **all** players pass in a row, the top of the stack resolves, or, if the stack is empty, the step ends. After each resolution
the active player gets priority again (117.3b). After you cast something, *you* get priority again first (117.3c).

**Worked example.** Ana has a 2/2 creature and casts a spell giving it +3/+3. Ben responds with a spell dealing 2 damage to it.

1. Stack: boost at the bottom, damage on top.
2. Both pass. The damage resolves first: the 2/2 has 2 damage and dies.
3. The boost has no legal target left, so it doesn't resolve.

Had Ana waited for Ben's damage spell and answered with the boost, the creature would have been 5/5 when the damage came. **Respond last
when you can.**

**What does not use the stack**, so nobody can respond: playing a land and other special actions (116), mana abilities (605),
turn-based actions such as drawing for the turn, state-based actions (704), and static abilities (405.6).

**Before anyone gets priority**, this happens every time (117.5):

1. Check state-based actions. If any happened, check again, until none do.
2. Put waiting triggered abilities on the stack.
3. Repeat both until nothing happens. Then the player gets priority.

### Casting a spell, in order (601.2)

1. Put the card on the stack.
2. Choose modes, X, and alternative or additional costs such as kicker. Only one alternative cost; any number of additional ones.
3. Choose targets.
4. Decide how to divide damage or counters. The division is **locked in here**.
5. Check it's legal.
6. Work out the total cost: mana cost or alternative cost, plus increases, minus reductions. Then it is **locked in**.
7. Activate mana abilities.
8. Pay.
9. Now it is *cast*. "Whenever you cast" abilities trigger.

Because the cost is fixed in step 6 and paid in step 8, you can sacrifice the very creature that made the spell cheaper.
Because legality is checked in step 5, the thing that allowed you to cast it may leave in step 7.
Activating an ability follows the same steps (602.2).

### Targets (115)

- It's a target only if the text says **target**, or it's an Aura spell or a keyword that says so (equip, for example).
- Targets are chosen on casting and checked again on resolution. If **all** are illegal, the spell doesn't resolve and nothing on it
  happens, card draw included. If **some** are illegal, the rest still happens (608.2b).
- "Choose a creature" without *target* is chosen on resolution, and hexproof doesn't stop it.
- An Aura that is *put* onto the battlefield, rather than cast, doesn't target. It can land on a hexproof creature (303.4f).

### Resolving (608.2)

Follow the instructions in the order written. Nobody gets priority halfway. Numbers such as "for each creature" are counted
once, on resolution (608.2h). If something is gone, use its **last known information**: how it was when it left.

### Mana abilities (605.1a)

An activated ability is a mana ability if it has no target, could add mana, isn't a loyalty ability, and neither its cost nor its effect moves
a card to or from a library. Mana abilities resolve at once, and may be used in the middle of casting or whenever a payment is asked for.

---

## 5. Triggered abilities (603)

- They trigger by themselves, then **wait**. They go on the stack the next time a player would get priority. So a trigger in the middle of
  a resolving spell waits until that spell is completely finished.
- Several at once: the active player puts theirs on in any order they like, then each other player in turn order (603.3b).
  The last player's resolve first. This turn order rule is called **APNAP**: active player, non-active player.
- Killing the source doesn't stop an ability already on the stack (113.7a).
- "You may pay" is decided on resolution, not when it triggers.
- **Intervening if** (603.4). "When X, **if** Y, do Z": the "if" comes straight after the trigger. Y is checked **twice**: as X happens, and again on resolution (608.2a).
  - *False at X:* it never triggers. Nothing goes on the stack, and making Y true in response is impossible, because there is nothing to respond to. At 39 life as your upkeep begins, *Felidar Sovereign* does nothing, even if you gain life in that upkeep.
  - *True at X, false on resolution:* it does nothing. So the others have one window: answer the trigger by making Y false.
  - *Only those two moments count.* False in between and true again is fine.
  - *Several of the same:* two *Ophiomancers* ("if you control no Snakes") both trigger, but the first Snake stops the second.
  - *A fact about the past can't be undone:* "if it had counters on it", "if you gained life this turn", persist. Responding doesn't help there. But it must be true **before** the step begins: gaining life during the end step is too late.
  - *Not one of these:* an "if" anywhere else, checked only on resolution (*Thassa's Oracle*: it always triggers); "you may pay. **If you do**"; "unless" (603.5); and part of the trigger itself, like "with power 2 or less enters" (*Mentor of the Meek*), checked only once.
  - *Test:* is the "if" between the trigger and the effect, right after the comma? Then twice. Otherwise once, at the end.
- A trigger with a target needs one chosen when it goes on the stack. No legal target, no ability.

**What the ability sees** (603.10). Most triggers look at the game just **after** the event. So if a permanent arrives that removes all abilities, the
abilities are already gone when the game asks what triggered.

Some **look back** to just **before** it: leaves-the-battlefield, dies, sacrifice, leaves a graveyard, countered, loses the game. So:

- Two creatures that die together both see each other die.
- "Whenever a creature without flying dies" checks whether it had flying just before it died.
- A discard trigger does *not* look back.

**Enters versus "as enters".** "**When** this enters" is a trigger and uses the stack. "This enters **with**", "**as** this enters" and "enters tapped" are
replacement effects. They don't use the stack and nobody can respond.

---

## 6. State-based actions (704)

The game's housekeeping. Checked every time a player would get priority, all applied together, and never on the stack:

- player at 0 life, 10 poison, or drew from an empty library: loses;
- creature with toughness 0 or less: to the graveyard. **Not destroyed**, so indestructible doesn't help;
- creature with lethal damage, or any damage from deathtouch: destroyed;
- planeswalker with loyalty 0, battle with defense 0: to the graveyard;
- legend rule;
- Aura on nothing or on something illegal: to the graveyard. Equipment just falls off and stays;
- +1/+1 and -1/-1 counters on the same permanent cancel in pairs;
- a token outside the battlefield stops existing. It did die first, so "dies" triggers happen;
- a Saga that has finished its last chapter is sacrificed;
- in Commander: 21 commander damage, and moving a commander from graveyard or exile to the command zone if you wish.

They are **not** checked in the middle of a resolving spell. A creature can go to 0 toughness and back within one resolution
and live.

---

## 7. Damage and life (119, 120)

- Damage to a **player** is loss of life. To a **creature**, it's marked until cleanup. To a **planeswalker**, it removes loyalty. To a **battle**,
  defense. If something is both a creature and a planeswalker, both happen.
- Toughness doesn't go down from damage. A 4/4 with 3 damage is still a 4/4. That's why a -1/-1 kills it.
- "Lose life" and "pay life" aren't damage. Preventing damage doesn't stop them.
- 0 damage isn't damage at all; nothing triggers (614.7a).
- **Excess damage** is worked out *before* effects that double or prevent damage (120.4).
- Power below 0 counts as 0 for damage, and for something like "+X/+X where X is its power" (107.1b).

---

## 8. Continuous effects and the layers (611, 613)

When several effects change the same card, don't apply them in the order they feel right. Start with the printed card and go through the layers:

| Layer | What |
|---|---|
| 1 | Copy effects, then face-down |
| 2 | Who controls it |
| 3 | Text changes |
| 4 | Types |
| 5 | Colours |
| 6 | Abilities gained and lost |
| 7a | Power/toughness defined by the card itself (such as */*) |
| 7b | Power/toughness **set** to a value ("becomes 1/1", "base power") |
| 7c | Power/toughness **changed** (+2/+2, counters) |
| 7d | Power and toughness switched |

Within a layer: the card's own defining abilities first, then by **timestamp**, oldest first (613.7), unless there's a **dependency**.

**Example.** A 5/5 has a +1/+1 counter. Something makes it "a 1/1 with no abilities". Setting is 7b and the counter is 7c, so
it's a **2/2**. It doesn't matter which came first.

**An effect that has started keeps going** (613.6). If an effect applies in layer 4 or 5, it still applies in its later layers to the same objects, even if
layer 6 takes away the ability it came from. So a creature saying "everything is also blue" still makes everything blue after
it loses all abilities: colour is layer 5, losing abilities is layer 6.

**Dependency** (613.8). Effect A depends on B if applying B *right now* would change whether A exists, what it applies to, or what it
does. A then waits for B. Judge it **one step at a time against the current state**; don't chain ahead ("B would lead to C which would lead to A").
After each effect, look again.

**Who is affected?**

- From a **resolved spell or ability**: the set of creatures is fixed when it resolves. Creatures arriving later get nothing (611.2c). X is
  fixed too.
- From a **static ability**: always whoever fits at this moment.

**Lands.** Making a land "a Mountain" removes its old land types and its printed abilities, and gives it {T}: Add {R} (305.7). "In addition to its other
types" removes nothing.

---

## 9. Replacement and prevention (614, 615, 616)

Look for **instead**, **skip**, **enters with**, **as enters** and **prevent**. They change an event *before* it happens. The original event never
happened, so nothing triggers on it. They must exist before the event (614.4).

Several at once (616.1): the **affected player**, or the controller of the affected object, chooses the order, but in these groups:

1. self-replacement (a spell changing its own effect);
2. effects changing who controls the thing entering;
3. effects making it enter as a copy;
4. effects making it enter with its back face up;
5. all others, in any order.

After each one, look again at what still applies. **Each effect gets one go per event** (614.5).

**Order matters.** Two counters are being placed. One effect says "plus one", another says "twice as many".
Plus one first: (2 + 1) x 2 = 6. Doubling first: 2 x 2 + 1 = 5. The controller of the permanent picks 6.

**Entering the battlefield** (614.12). To see which effects apply, imagine the permanent **as it would be on the battlefield**. If creatures there have lost
all abilities, a creature's own "enters with counters" does nothing. A permanent's general effect ("creatures you control enter
with...") doesn't apply to itself.

**Things entering together** don't see each other in time to change how they enter. The state just before counts. So a card in the graveyard
that helps from there still helps the others when it comes back alongside them.

### A worked example: Giada and her angels

*Giada, Font of Hope* (2/2 Angel) says each other Angel you control enters with an additional +1/+1 counter for each Angel you already control.

| You already control | Angels counted | Your new 4/3 Angel enters with |
|---|---|---|
| Giada | 1 | 1 counter: **5/4** |
| Giada and one other Angel | 2 | 2 counters: **6/5** |
| No Giada yet | nothing applies | no counters: **4/3**. Giada arriving later doesn't add any |

It's a replacement effect: no trigger, no stack, no chance to respond. Giada herself gets none ("other"). If two Angels enter at the same time, each
counts only those already there.

---

## 10. Copies, tokens, and special cards

**Copying** (707). A copy takes what is *printed*, plus other copy effects and "except" clauses. It doesn't take counters, damage, Auras, "until end of turn"
changes or whether it was tapped. "Except it has haste and is exiled at end of turn" *is* copied by a copy of the copy.
A copy of a **spell** isn't cast, so "whenever you cast" doesn't trigger (707.10).

**Tokens** (111) are permanents but **not cards**. A token named after its types is called, for example, "Goblin Token".
Treasure: {T}, sacrifice: one mana of any colour. Clue: {2}, sacrifice: draw. Food: {2}, {T}, sacrifice: gain 3 life.

**Things worth knowing by kind:**

| Kind | The key point | Rule |
|---|---|---|
| Equipment | If the creature changes sides, the Equipment stays attached and stays under its own controller | 301.5 |
| Saga | A lore counter on entering and in each of your first main phases; each counter triggers a chapter | 715 |
| Double-faced | *Transforming* cards enter front up. *Modal* ones: choose a face when casting. Anywhere but the battlefield and the stack, only the front counts | 712 |
| Adventure | Cast the small spell first; it goes to exile, then cast the creature from there | 716 |
| Split | Cast one half. Everywhere but the stack it has both halves' characteristics combined | 709 |
| Morph, manifest, disguise | A face-down 2/2 with no name or abilities. Turning it up is a special action | 708 |
| Flashback | Cast it from the graveyard for another cost, then it's exiled | 702.34 |
| Cycling | Pay and discard to draw. It's an ability, not a spell | 702.29 |
| Storm | Copies for each spell cast **before it** this turn | 702.40 |
| Phasing | Treated as if it doesn't exist. It doesn't leave or enter; attachments go with it | 702.26 |
| Mutate | Merges with a non-Human creature. When it dies, all its cards go together | 702.140, 731 |
| Exert | Doesn't untap in **your** next untap step | 701.43 |

### Commander (903)

- A legendary creature (or a legendary Vehicle, or a Spacecraft with power and toughness) leads the deck. A few other cards say they can. It starts in the **command zone**.
- Every card must fit the commander's **colour identity**: all mana symbols in its cost *and* rules text, on both faces. Reminder text doesn't count.
- Casting it from there costs {2} more for each time you've already done so.
- When it goes to the graveyard or exile, you may move it to the command zone afterwards. It really did die, so "dies"
  triggers happen. When it would go to hand or library, it can go to the command zone instead.
- Commander damage is **combat** damage, counted separately for each commander.
- Usually three or four players. Attack whom you like; you may split your attackers.

**When a player leaves** (800.4a): everything they *own* leaves. Effects giving them control end. Whatever they still control is exiled. Triggers they would
control never go on the stack.

---

## 11. Traps

Where people, and I, go wrong. The ones marked ★ I got wrong myself while practising.

**Timing**

- Casting a card *during the resolution* of another spell isn't "sorcery timing". A restriction to sorcery speed stops it.
- "After this main phase, there is an additional combat phase" does nothing if it isn't a main phase.
- Flash doesn't let you play a land on someone else's turn. Nothing does (305.3).
- Opening-hand actions go once around the table, starting player first. No second chance (103.6).
- A creature that comes back during your untap step can't attack: you didn't control it when the turn *began*.

**Reading**

- "Creature card" means a card, so tokens don't count. "Creature" includes them.
- "Another target creature" that several creatures hit is **one** creature.
- A trigger referring to "that creature" means the one just mentioned, often the *blocker*.
- A creature that's a copy, or face down, is judged by what it is **now**.
- ★ **Restrictions on "creature cards in graveyards"** look at the card *in the graveyard*. A land that will enter as a copy of a creature isn't
  a creature card there, so it gets through.

**Numbers**

- ★ **Counters cancel before you count them.** After any damage from wither or infect, pair off +1/+1 and -1/-1 counters before counting "for each counter on it".
- ★ **Producing no mana isn't producing mana.** If a land would make zero, "tapped for mana" triggers *and* replacements do nothing (106.12a, 106.12b).
- "Could produce" asks what the ability would make if it resolved at this moment (106.7).
- Something with no power has power 0 when a number is needed (107.2).

**Combining effects**

- ★ **Dependency isn't a chain.** See part 8. If applying B right now changes nothing for A, they're independent and the older goes first.
- ★ **Two "as though" permissions both apply, and neither beats a restriction in the other.** "Spend any mana as though it were any colour" together with "you may spend it
  *only* as though it were colourless" still leaves a coloured cost unpayable (609.4).
- ★ **A face-down card in exile has no characteristics** (406.3a), so its own abilities don't work from there. Counters it had are still visible
  until it moves, which tells its owner which one it was.
- ★ **Exert and similar "doesn't untap" effects** quietly break later steps of a plan. Check that each permanent can really be untapped when you need it.
- If a creature says "that can't get counters while I'm on the battlefield", and it's sacrificed *as* something else enters, the ban still counts for everything
  entering at that moment. What was true just before is what matters (614.17a).

**Two open points.** Here I couldn't settle the answer, so check the current rulings:

- A face-down exiled card with "if this would be put into a graveyard, instead...". Practice answer: no effect, as it has no abilities. But 400.6 tells the
  owner to look at the card for abilities that affect the move, which reads the other way.
- Turning a manifested God card face up when it wouldn't be a creature. 701.40b asks whether the *card* is a creature card, which suggests yes.

---

## 12. What a rules engine has to do

Not a design, just what the rules demand. Get these right first; almost every card sits on top of them.

**Players: any number, from the start**

The owner's decision: one engine for all games. The rules are the same for two players or more; a two-player game is just the smallest case. So never
write "the opponent". Keep a list of players in turn order, and ask *which* opponent. What changes with more than two:

| | Two players | More than two |
|---|---|---|
| First player's first draw | skipped (103.8a) | not skipped (103.8c) |
| First mulligan | costs a card | free (103.5c) |
| Attacking | one defending player | each attacker can go at a different opponent (802) |
| Blocking | the defender | each defender blocks only what attacks them, their planeswalkers or battles they protect (802.4) |
| Priority and triggers | back and forth | round the table in turn order; *all* must pass (117.4, 101.4) |
| A player loses | game over | the game goes on without them and their cards (800.4a) |

Commander is a set of extra rules on top (part 10), for any number of players.

**Objects**

- Give each object a new identity on every zone change (400.7), with a link back for the exceptions.
- Keep *owner* and *controller* apart, and *card*, *token*, *copy* and *permanent* apart.
- Store the printed values. **Calculate** current values through the layers every time; never overwrite the original.
- Keep last known information when something leaves.

**The loop**

```
until the game ends:
    begin step: turn-based actions, then collect "at the beginning of" triggers
    repeat:
        repeat until nothing happens:
            repeat state-based actions, all at once, until none apply
            put waiting triggers on the stack, active player first, then in turn order
        offer priority: to the active player first, or to whoever just acted
        that player acts          -> they get priority again
        that player passes        -> the next player in turn order gets it
        all pass, stack has items -> resolve the top one; active player gets priority
        all pass, stack is empty  -> end the step; empty mana pools
```

The untap step has no priority. Cleanup has it only if state-based actions or triggers happened there, and then another cleanup follows (514.3a).

**Events**

- Make everything that happens an event: draw, damage, enter, die, add mana. Order: *can't* effects, then replacement and prevention, then do it,
  then triggers.
- Remember which replacement effects have already been used on an event, including the events it turned into.
- Events happening together must be *one* event with several parts. Otherwise "die at the same time" goes wrong.
- Take a snapshot before each event for triggers that look back.

**Choices**

- Every choice belongs to one player: targets, modes, order of triggers, order of replacements, damage split, "may". Ask; never pick silently.
- Casting must be reversible until it is paid for; an illegal cast is rolled back (601.2e, 734).
- Hidden information stays hidden. A player who searches a hidden zone for a *kind* of card may fail to find it (701.23b).
- Keep a log and a fixed random seed so that a game can be replayed and a bug shown again.

**Testing**

- Turn each example in this guide into a test, and use the examples in the Comprehensive Rules, which come with the right answer.
- Write a test for each trap in part 11 and each argument in part 13.
- Start with a small set: basic lands, plain creatures, the common keywords, a few instants, one counterspell. Add layers and
  replacements next, then card by card.
- A card the engine can't handle yet should say so clearly rather than do something almost right.

---

## 13. Table arguments, settled

Each of these came up at a real table. Each has one right answer, so each should become a test.

**1. A big blocker against a band.** *Guardian of the Gateless* (3/3, blocks any number, +1/+1 for each creature it's blocking) blocks a band of legendary creatures with
"bands with other legendary creatures" and some creatures outside the band.
- Blocking one member blocks the whole band (702.22h), and each member counts for the bonus.
- The **attacker** divides the Guardian's damage, freely, among *everything* it's blocking, inside the band or not (702.22k).
- This needs, when damage is assigned, a legendary creature with the ability and another legendary creature, both blocked by it. With plain banding, one creature is enough.

**2. Oko on Magus of the Moon.** *Oko* turns *Magus of the Moon* ("Nonbasic lands are Mountains") into a 3/3 Elk with no abilities.
- Nonbasic lands **stay Mountains**. Types are layer 4, losing abilities is layer 6, and an effect that has started keeps going (613.6).
- It ends only when the Magus leaves the battlefield.

**3. Reconnaissance after damage.** "{0}: Remove target attacking creature you control from combat and untap it."
- Legal **after** damage is dealt. Players get priority then (510.3) and again in the end of combat step (511.1), and the creatures are still attacking
  until combat ends (508.1k, 511.3). The damage stays dealt and they untap, ready to block.
- "Damage doesn't use the stack" is true (510.2) and beside the point: this happens after damage, not between assigning and dealing it.

**4. Commander removed on the way to combat.** A player says "moving to combat" and an opponent kills their commander.
- Killed in the **main phase**: the phase hasn't ended, because not everyone passed in a row on an empty stack (500.2). The player gets priority again (117.3b) and may
  recast it.
- Killed in **beginning of combat**: no recast until the second main phase, unless it can be cast at instant speed.
- If nobody said which: in tournaments a shortcut assumes beginning of combat (Tournament Rules 4.2, seen in search results, not read in full).
  At a casual table, ask before it resolves.

**5. When to kill Isshin.** *Isshin, Two Heavens as One* makes attack triggers happen an additional time.
- In the **beginning of combat** step. In the main phase he can be recast. After attackers are declared, the abilities have already triggered twice.

**6. "There's no priority before attackers."** There is. The beginning of combat step comes first (506.1), the active player gets priority in it (507.2), passing gives it to the next
player (117.3d), and the step can't end until all pass (500.2). Half right: once the *declare attackers* step begins, attackers are declared before
anyone gets priority (508.1, 508.2).

---

## 14. Where to look things up

| Question | Rules |
|---|---|
| Starting, winning, losing | 100 to 104 |
| Colours, mana, symbols | 105 to 107 |
| Objects, permanents, tokens, abilities, targets | 109 to 115 |
| Special actions, priority, costs | 116 to 118 |
| Life, damage, drawing, counters | 119 to 122 |
| Card types | 300 to 315 |
| Zones | 400 to 408 |
| Turn and combat | 500 to 514 |
| Casting, abilities, resolving | 601 to 608 |
| Continuous effects and layers | 611 to 613 |
| Replacement and prevention | 614 to 616 |
| Verbs | 701 |
| Keywords | 702 |
| State-based actions | 704 |
| Copying | 707 |
| Face-down, split, double-faced and other layouts | 708 to 724 |
| Multiplayer | 800 to 811 |
| Commander | 903 |

- **Comprehensive Rules**: the official text, free from Wizards of the Coast at <https://magic.wizards.com/en/rules>.
- **Card texts and rulings**: Scryfall, <https://scryfall.com>. Its API has the current Oracle text and each card's rulings.
- **Practice**: RulesGuru, <https://rulesguru.org>, by Isaac King. Answer first, then look. When wrong, read the rule before moving on.
  Its questions are free for non-commercial use with credit. They may not be used to train machine learning models without permission. Don't copy them
  into this project.

### How this guide was tested

Its author, Claude, read the main chapters of the rules (not every special card layout or casual variant), then answered 113 RulesGuru
questions in three rounds, writing down each answer before opening the site's.

| Round | Difficulty | Right |
|---|---|---|
| 1 | Easy to hard | 58 of 60 |
| 2 | Harder | 33 of 39 |
| 3 | Medium and hard, all new, after studying the misses | 14 of 14 |

Eight were missed, and each is in part 11. So trust this for everyday play, and still look up anything strange.

Magic: The Gathering is a trademark of Wizards of the Coast. This is an unofficial fan guide in its own words.

---

## 15. Why cards are a combo

Don't learn lists of combos. Learn to do the sum. **A combo is a round of play that ends where it began, with something left over.**
Everything you spent is back, so you can do it again. What's left over each round is what wins.

### The sum

Read each card for three things:

| | Ask | Examples |
|---|---|---|
| **Costs** | What do I lose by using it? | a tap, mana, a creature, a counter, a card, life |
| **Gives** | What comes back or is made? | an untap, mana, a token, a counter, a card returned |
| **Hears** | What sets it off? | something dies, enters, is tapped; life gained or lost; a card drawn |

Then play one round on paper. Start with something you can do, and follow everything that hears it. At the end check, in this order:

1. **Is every cost paid back?** Same cards in the same zones, untapped, with the same counters, and no less mana.
2. **Does the restriction clear?** Most cards that give something back have a condition so that they work only once. The last piece of a combo is usually the card that
   makes the condition true again.
3. **What is left over?** Mana, life, damage, a token, a death, a cast. If nothing is, it's a trick and not a combo.
4. **Is each card needed?** Take one away and do the sum again. If it still closes, that card was only the *payoff*.

### Two parts: the engine and the payoff

The **engine** is what repeats. The **payoff** turns what's left over into a win. They are separate, so swap them freely. If the engine makes creatures die, every
"whenever a creature dies, each opponent loses 1 life" wins with it. If it makes creatures enter, any "whenever a creature enters" does.

*Ratadrabik of Urborg* and *Boromir, Warden of the Tower*:

- **Cost:** Boromir is sacrificed. **Gives back:** Ratadrabik hears a *legendary* creature die and makes a token copy of Boromir.
- **Restriction:** the copy isn't legendary, so Ratadrabik wouldn't hear it die. It should stop here.
- **What clears it:** Boromir's own ability resolves *after* the trigger, because a trigger from paying a cost goes on the stack above the ability. By then the token is there.
  The Ring tempts you, you choose the token, and your Ring-bearer is legendary (701.54c).
- **Left over:** one death each round. *Zulaport Cutthroat* is the payoff.

### The kinds of reasons

Nearly every combo is one of these. The question is what to ask when you see one half.

**1. Two cards that answer each other.** A hears what B does, B hears what A does. *Exquisite Blood* (they lose life, you gain it) and *Sanguine Bond* (you gain life,
they lose it). It only needs a first push. Ask: *what does this card do, and which card hears exactly that?*

**2. Die and come back.** A free way to sacrifice, and a creature that returns. The restriction is nearly always there: persist works only without a -1/-1 counter (702.79a), undying only without a
+1/+1 counter (702.93a), *Luminous Broodmoth* only for a creature without flying. So the third card takes the restriction away: *Kitchen Finks*, *Viscera Seer* and *Vizier of Remedies*, which stops the counter.
The two kinds of counter also cancel each other (122.3), so something that adds a +1/+1 counter resets persist. Ask: *why does it only work once, and who undoes that?*

**3. An untap that costs less than the tap makes.** *Umbral Mantle* untaps for {3}. A creature that taps for three breaks even and grows, and for four or more makes endless mana. Ask: *how much does it make, and what
does untapping cost?* Then: does the untapped thing itself pay for it, in the right colour?

**4. A copy that resets the copier.** *Kiki-Jiki* taps to copy a creature; the copy of *Zealous Conscripts* untaps Kiki-Jiki as it enters. Ask: *does what enters untap, blink or copy the thing that made it?*

**5. Two that blink each other.** *Restoration Angel* returns *Felidar Guardian*, which returns the Angel. A returned card is a new object (400.7), so its "enters" ability works again. Ask: *can each one target the other?*

**6. A spell that copies its own maker.** Cast *Twinflame*, and with it on the stack *Dualcaster Mage*. The Mage copies Twinflame, and the copy makes another Mage. Ask: *what if the thing that copies a spell
is what the spell copies?*

**7. An attack that pays for the next attack.** *Aggravated Assault* costs five mana; *Savage Ventmaw* makes six by attacking, and it lasts all turn. Ask: *does attacking or dealing damage give what the extra combat costs?*

**8. A cost that has been taken away.** One card has a drawback to keep it fair, another removes the drawback. Vizier of Remedies again: *Devoted Druid* untaps by getting a -1/-1 counter, and now it gets none.
Ask of every drawback: *who says "instead", "can't" or "minus one" about that?*

**9. Cast it again.** A creature that can be cast from the graveyard or keeps coming back to hand, and something that pays as it dies. *Gravecrawler* costs {B}, *Phyrexian Altar* gives one mana for it. It needs **another** Zombie, because the one that's
dead can't allow its own casting. Ask: *what must be true at the moment I cast it?*

**10. Not a loop: a win condition made true at once.** *Demonic Consultation* exiles your library, *Thassa's Oracle* wins with an empty one. Ask: *which card wins or locks when a number is zero or huge, and what makes that number so in one go?*

### What breaks the sum

These look right and aren't. Check them last, every time:

- **Summoning sickness.** A creature that came back is new, so it can't use {T} without haste (302.6). *Gravecrawler* tapping for mana in the middle of its own loop fails.
- **"Once each turn"**, "only once", "during your turn", and lands: one a turn.
- **"Another"** and **"nonlegendary"**. Can the card see or target itself, or its copy?
- **Colour.** {C}{C} from *Ashnod's Altar* never pays {B}.
- **What it is when it comes back.** Not a creature any more, tapped, or with an extra counter is not where you began.
- **The order on the stack.** What you pay sets off triggers that resolve *before* the ability you paid for.
- **You must be able to stop.** A loop of only mandatory actions that nobody can end is a draw (104.4b, 733.4). With "you may" or an activation in it, you choose how often (733.2a), and say a number.
- **The other way round: a round that seems to give nothing.** Tapping and untapping for the same mana looks useless, but look at what each step *leaves behind*. Something may watch the tap (*Emmara*, *Magda* with a Dwarf), or the ability may
  make a promise. *Yuna, Grand Summoner* taps for one mana **and** makes the next creature spell this turn enter with two more counters. With *Freed from the Real* the mana comes out even, but the promises pile up: they are separate delayed
  triggers (603.7), and all of them meet the same next creature spell. *Walking Ballista* for X = 0 finishes it.
  Stop with Yuna untapped: one last tap gives a mana of any colour for the creature, and one more promise. Her mana isn't required, though: *casting* the creature uses the promises up, whatever pays for it.
- **A sum that only shrinks towards zero** isn't endless, only long: each round costs a little more, or needs a card from your library.

### Swapping parts: how new combos are found

Once you know *why* it works, the names don't matter. In a combo, replace a card by its **job**: "sacrifice a creature for free", "untap a creature when one enters", "a creature that makes a token when it enters". Any card with that job
fits, if it passes the last checks. That's how to answer "do I have a combo in this deck?": list the jobs, not the cards.

`playtest/tools/why.mjs` does this sum. It holds no list of combos: it reads what each card costs, gives and hears, explains the round in words, and takes each card away to see whether it's needed.
`playtest/tools/combos.mjs` then plays it with the real rules. When they disagree, one of them is wrong: find out which. That is the best test there is.

### Getting better, not just getting it right once

`node playtest/tools/learn.mjs` is one round of practice. It thinks combos up, lets the engine play them, swaps in cards with the same job, predicts each swap **before** testing, and only then opens the answer key
(Commander Spellbook, the source EDHREC uses; it stays out of this project). It writes the score to `playtest/learned/score.json` and the mistakes to `open.md`. Then: find the *reason* the biggest group shares, fix that, add a test, write
the lesson in `playtest/learned/lessons.md`, and go again. **Read `lessons.md` before working on combos.** A correction by the owner is a lesson too: write it down the same day.

---

## 16. Thinking in effects

Players don't think card by card. They say "a Blood Artist effect", and everybody sees a dozen cards. Do the same. The wording may differ; what counts is **what it does to the game, and which deck is glad to have it**.

**When you hear a card, ask four things:**

1. **What does it really do to the game?** Not the words: the result. *Blood Artist* turns every death into a small drain. So creatures dying stops being a loss, and a pile of tokens becomes damage nobody can block.
2. **Who else does that?** Same result, whatever the wording, type or colour.
3. **How does each one differ, and when does that decide the game?** This is where you need the exact text.
4. **Which deck wants it, and what does it want next to it?** That tells you what else is probably in the deck in front of you.

### Worked example: "a Blood Artist effect"

The result: *something dies, they lose a little*. The family, and what sets each apart:

| Card | Whose deaths | Who loses | You gain | What to remember |
|---|---|---|---|---|
| *Blood Artist* | anybody's | one **target** player | 1 | Counts their creatures too. Targets, so hexproof on a player stops it |
| *Falkenrath Noble* | anybody's | one target player | 1 | The same on a flying Vampire for four |
| *Zulaport Cutthroat* | yours | **each** opponent | 1 | Better with more opponents; no target |
| *Cruel Celebrant* | yours, planeswalkers too | each opponent | 1 | Vampire, white and black |
| *Vindictive Vampire* | yours, not its own | each opponent, as **damage** | 1 | Damage can be prevented; loss of life can't |
| *Bastion of Remembrance* | yours | each opponent | 1 | An enchantment: survives a creature wipe, and brings a body |
| *Marionette Apprentice* | yours, **artifacts too**, not its own | each opponent | no | Treasures and Clues count as you use them |
| *Marionette Master* | your **artifacts** only | one target opponent, by its power | no | Three counters make each Treasure hit for 4 |
| *Mirkwood Bats* | tokens you create **or** sacrifice | each opponent | no | A Treasure counts twice |
| *Nadier's Nightblade* | your tokens **leaving** in any way | each opponent | 1 | Bounce and exile count |
| *Elas il-Kor* | yours, not its own | each opponent | as creatures **enter** | Two families in one card |
| *Syr Konrad* | anybody's, and creature cards moving in graveyards | each opponent, as damage | no | Mill and graveyard hate become damage |

**The deck:** *aristocrats*. It wants three jobs filled: **fodder** (*Bitterblossom*, *Ophiomancer*, *Reassembling Skeleton*, *Bloodghast*), **a free way to sacrifice** (*Viscera Seer*, *Carrion Feeder*, the altars), and **the payoff**, these cards.
*Grave Pact* belongs beside them: same trigger, other result. So when you see two of the jobs on a table, expect the third, and know what to remove: usually the free sacrifice, as it also dodges your exile spells.

**What it tells you in play:** a board wipe against this deck may kill *you*. Count the creatures times the number of such cards first. In a loop (part 15) any of these is the win, but check the row: *Marionette Master* doesn't care about
creatures dying, and *Nadier's Nightblade* only cares about tokens.

### Other families to hear in one word

The word people use, the result, and the difference that matters:

| "A ... effect" | What it does to the game | Family | The difference that decides |
|---|---|---|---|
| **Impact Tremors** | Making creatures is damage | *Purphoros* | The mirror image of Blood Artist: it pays as they arrive. Purphoros is indestructible and hits for 2 |
| **Soul Warden** | Every arrival is life | *Essence Warden*, *Soul's Attendant* | They see **everybody's** creatures. With "you may" you can stop a loop |
| **Rhystic Study** | Others pay a tax or you draw | *Mystic Remora*, *Esper Sentinel*, *Smothering Tithe* | What sets it off: any spell, noncreature, the first one, a draw. Remora gets dearer every turn |
| **Grave Pact** | Your losses are everyone's losses | *Dictate of Erebos*, *Butcher of Malakir* | Not targeted, so it gets hexproof and indestructible creatures. Dictate has flash |
| **Panharmonicon** | Arrivals trigger twice | *Yarok* | Artifacts and creatures only, or any permanent (lands!) |
| **Doubling Season** | Twice the tokens | *Parallel Lives*, *Anointed Procession* | Only the Season doubles counters as well |
| **Mana dork** | One turn ahead, at a creature's risk | *Llanowar Elves*, *Birds of Paradise* | Colour, and it dies to every wipe |
| **Wrath** | Everything goes, start again | *Damnation*, *Blasphemous Act* | "Destroy" or damage: indestructible creatures survive both. Blasphemous Act is cheapest when you need it most |
| **Swords** | One mana, any creature is gone | *Path to Exile* | Exile, so no death triggers. One gives life, the other a land |
| **Blink** | Use an arrival again, or save a creature | *Cloudshift*, *Ephemerate* | "Under your control" keeps a stolen creature; "its owner's" gives it back |
| **Overrun** | A wide board becomes a win this turn | *Craterhoof Behemoth*, *Triumph of the Hordes* | Craterhoof grows with the board and is a creature you can fetch. Triumph needs 10 poison, whatever their life |
| **Ghostly Prison** | Attacking you costs more than attacking others | *Propaganda* | Sends the attack to someone else, but doesn't stop one big creature for long |
| **Landfall** | Every land does something more | *Lotus Cobra*, *Tatyova*, *Avenger of Zendikar*, *Bloodghast* | Mana, cards or bodies: ask which one you are short of |
| **Spellslinger payoff** | Every instant and sorcery leaves something behind | *Guttersnipe*, *Talrand*, *Young Pyromancer* | "Cast", so copies don't count |
| **Tutor** | The best card in the deck, now | *Demonic Tutor*, *Vampiric Tutor* | To hand, or on top at instant speed |

**Don't memorise the table: practise the four questions.** With a new card, put its result in one plain sentence, look on Scryfall for others with that result in *other words*, and write down what sets this one apart. Words that are easy to miss and
often decide it: *another*, *you control*, *target*, *each*, *nontoken*, *once each turn*, *cast* or *enters*, *dies* or *leaves*, *damage* or *loses life*.
